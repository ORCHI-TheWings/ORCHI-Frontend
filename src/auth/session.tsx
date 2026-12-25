import * as SplashScreen from 'expo-splash-screen';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  api,
  assertApiConfigured,
  clearTokens,
  getAccessToken,
  logout,
  refreshAccessToken,
  setTokens,
  setUnauthorizedHandler,
  type Schemas,
} from '@/api/client';
import {unwrap} from '@/api/errors';
import {DEMO_USER, isDemoSession, setDemoSession} from '@/auth/demo';
import {getUserIdFromAccessToken} from '@/auth/jwt';
import {
  loadPendingPersonalGroup,
  savePendingPersonalGroup,
} from '@/auth/token-storage';
import {USE_MOCKS} from '@/config';
import {createGroup, listMyMemberships} from '@/data/groups';

export type User = Schemas['User'];

type SessionState =
  | {status: 'loading'}
  | {status: 'signedOut'; notice?: string}
  | {status: 'signedIn'; user: User};

type SessionContextValue = {
  state: SessionState;
  /** Last signed-in user. Kept during sign-out so guarded screens can unmount cleanly. */
  lastUser: User | null;
  signIn: (email: string, password: string) => Promise<void>;
  /** Mock mode only: signs in as DEMO_USER without a server. */
  signInDemo: () => void;
  signUp: (input: {
    displayName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
};

/** Thrown when sign-up succeeded but the automatic login after it failed. */
export class SignedUpButLoginFailed extends Error {
  constructor(readonly cause: unknown) {
    super('signed up but login failed');
    this.name = 'SignedUpButLoginFailed';
  }
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * Team decision #26 (plan.md 5.0): a user with no membership gets a personal group named
 * "{displayName}의 연습실", so they can upload and practice alone. A failure only logs:
 * sign-up has already succeeded.
 */
const PERSONAL_GROUP_ATTEMPTS = 3;

/**
 * Creates the personal group of a new account (team decision #26). A few quick retries; if
 * it still fails, the account is remembered on this device and the next sign-in or app launch
 * tries again (see finishPendingPersonalGroup).
 */
async function ensurePersonalGroup(user: User): Promise<void> {
  for (let attempt = 1; attempt <= PERSONAL_GROUP_ATTEMPTS; attempt++) {
    try {
      const memberships = await listMyMemberships(user.userId);
      if (memberships.length === 0) {
        // PERSONAL keeps the room to one person on the server (api-spec §5.2 E-22).
        await createGroup(`${user.displayName}의 연습실`, 'PERSONAL');
      }
      await savePendingPersonalGroup(null);
      return;
    } catch (error) {
      if (attempt === PERSONAL_GROUP_ATTEMPTS) {
        console.warn('Could not create the personal group', error);
        await savePendingPersonalGroup(user.userId).catch(() => {});
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 500 * attempt));
    }
  }
}

/**
 * The pending mark when sign-up worked but the sign-in right after it failed: the user id is
 * not known yet then, so the account is remembered by its email.
 */
const pendingByEmail = (email: string) => `email:${email.trim().toLowerCase()}`;

/**
 * Retries a personal group that sign-up could not create, only for that same account: marked
 * by user id (group creation failed) or by email (sign-in after sign-up failed).
 */
async function finishPendingPersonalGroup(user: User): Promise<void> {
  const pending = await loadPendingPersonalGroup().catch(() => null);
  if (!pending) return;
  if (
    pending === user.userId ||
    (user.email !== null && pending === pendingByEmail(user.email))
  ) {
    await ensurePersonalGroup(user);
  }
}

async function loadCurrentUser(): Promise<User> {
  const token = getAccessToken();
  if (!token) throw new Error('No access token');
  const userId = getUserIdFromAccessToken(token);
  // For the requester's own id the server returns the full User (api-spec §5.1).
  return (await unwrap(
    api.GET('/users/{userId}', {params: {path: {userId}}}),
  )) as User;
}

export function SessionProvider({children}: {children: ReactNode}) {
  const [state, setStateRaw] = useState<SessionState>({status: 'loading'});
  const [lastUser, setLastUser] = useState<User | null>(null);
  const setState = useCallback((next: SessionState) => {
    if (next.status === 'signedIn') setLastUser(next.user);
    setStateRaw(next);
  }, []);

  // Restore the session from the stored refresh token on launch.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const refreshed = await refreshAccessToken();
        if (!refreshed) {
          if (!cancelled) setState({status: 'signedOut'});
          return;
        }
        const user = await loadCurrentUser();
        await finishPendingPersonalGroup(user);
        if (!cancelled) setState({status: 'signedIn', user});
      } catch {
        // Network or config error: keep the stored token so the next launch can retry.
        if (!cancelled) setState({status: 'signedOut'});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setState]);

  useEffect(() => {
    if (state.status !== 'loading') SplashScreen.hideAsync();
  }, [state.status]);

  // A refresh failure or a withdrawn account anywhere in the app ends the session.
  useEffect(() => {
    setUnauthorizedHandler(reason => {
      clearTokens();
      setState({
        status: 'signedOut',
        notice:
          reason === 'withdrawn'
            ? '탈퇴한 계정이에요.'
            : '로그인이 만료됐어요. 다시 로그인해 주세요.',
      });
    });
    return () => setUnauthorizedHandler(null);
  }, [setState]);

  /** Logs in and loads the user without changing the session state yet. */
  const authenticate = useCallback(
    async (email: string, password: string): Promise<User> => {
      assertApiConfigured();
      await clearTokens();
      const tokens = await unwrap(
        api.POST('/auth/login', {body: {email, password}}),
      );
      await setTokens(tokens);
      try {
        return await loadCurrentUser();
      } catch (error) {
        await clearTokens();
        throw error;
      }
    },
    [],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const user = await authenticate(email, password);
      await finishPendingPersonalGroup(user);
      setState({status: 'signedIn', user});
    },
    [authenticate, setState],
  );

  const signInDemo = useCallback(() => {
    if (!USE_MOCKS) return;
    setDemoSession(true);
    setState({status: 'signedIn', user: DEMO_USER});
  }, [setState]);

  const signUp = useCallback(
    async (input: {displayName: string; email: string; password: string}) => {
      assertApiConfigured();
      // timezone is omitted: the server defaults to Asia/Seoul (api-spec §5.1).
      await unwrap(api.POST('/users', {body: input}));
      let user: User;
      try {
        user = await authenticate(input.email, input.password);
      } catch (error) {
        // The account exists but has no group yet: the next sign-in with this email makes it.
        await savePendingPersonalGroup(pendingByEmail(input.email)).catch(
          () => {},
        );
        throw new SignedUpButLoginFailed(error);
      }
      // Team decision #26: the app creates the personal group. It runs before the state
      // changes so the home screen already sees the new membership.
      await ensurePersonalGroup(user);
      setState({status: 'signedIn', user});
    },
    [authenticate, setState],
  );

  const signOut = useCallback(async () => {
    if (isDemoSession()) {
      setDemoSession(false);
      setState({status: 'signedOut'});
      return;
    }
    try {
      await logout();
    } catch {
      // Logging out locally still has to succeed.
    } finally {
      await clearTokens();
      setState({status: 'signedOut'});
    }
  }, [setState]);

  const value = useMemo(
    () => ({state, lastUser, signIn, signInDemo, signUp, signOut}),
    [state, lastUser, signIn, signInDemo, signUp, signOut],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

/** The signed-in user. Only call inside the (app) group, which the root layout guards. */
export function useCurrentUser(): User {
  const {state, lastUser} = useSession();
  const user = state.status === 'signedIn' ? state.user : lastUser;
  if (!user) throw new Error('useCurrentUser called without a signed-in user');
  return user;
}
