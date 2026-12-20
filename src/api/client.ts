import createClient from 'openapi-fetch';

import {
  createAuthFetch,
  singleFlight,
  type UnauthorizedReason,
} from '@/api/auth-fetch';
import {ConfigError} from '@/api/errors';
import type {components, paths} from '@/api/schema';
import {
  clearRefreshToken,
  loadRefreshToken,
  saveRefreshToken,
} from '@/auth/token-storage';
import {API_BASE_URL, API_PREFIX} from '@/config';

export type Schemas = components['schemas'];
type TokenResponse = Schemas['TokenResponse'];

// Access token lives only in memory; the refresh token is in secure storage.
let accessToken: string | null = null;
let unauthorizedHandler: ((reason: UnauthorizedReason) => void) | null = null;

/** Throws a ConfigError with a user-facing message when the server URL is not set. */
export function assertApiConfigured(): void {
  if (!API_BASE_URL) {
    throw new ConfigError(
      '서버 주소가 설정되지 않았어요. .env의 EXPO_PUBLIC_API_BASE_URL을 확인해 주세요.',
    );
  }
  // A value like "EXPO_PUBLIC_API_BASE_URL=http://..." would be fetched as a relative path
  // (on web, against the dev server, which answers 404).
  if (!/^https?:\/\/[^/=\s]+/.test(API_BASE_URL)) {
    throw new ConfigError(
      `서버 주소 형식이 올바르지 않아요: "${API_BASE_URL}". .env의 EXPO_PUBLIC_API_BASE_URL을 http://로 시작하는 주소로 적어 주세요.`,
    );
  }
}

const rawFetch = (request: Request) => globalThis.fetch(request);

/** Client without the auth wrapper, for /auth/refresh itself. */
const anonymousClient = createClient<paths>({
  baseUrl: API_BASE_URL ? `${API_BASE_URL}${API_PREFIX}` : undefined,
  fetch: rawFetch,
});

export async function setTokens(tokens: TokenResponse): Promise<void> {
  accessToken = tokens.accessToken;
  await saveRefreshToken(tokens.refreshToken);
}

export async function clearTokens(): Promise<void> {
  accessToken = null;
  await clearRefreshToken();
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function hasStoredRefreshToken(): Promise<boolean> {
  return loadRefreshToken().then(token => token !== null);
}

export function getStoredRefreshToken(): Promise<string | null> {
  return loadRefreshToken();
}

/**
 * Exchanges the stored refresh token for a new pair. Refresh tokens rotate on every use
 * (api-spec §5.0), so concurrent callers must share one request.
 * Resolves false when the token is missing, revoked, or expired. Throws on network errors.
 */
export const refreshAccessToken = singleFlight(async (): Promise<boolean> => {
  const refreshToken = await loadRefreshToken();
  if (!refreshToken) return false;
  assertApiConfigured();
  const {data, response} = await anonymousClient.POST('/auth/refresh', {
    body: {refreshToken},
  });
  if (!response.ok || !data) {
    if (response.status === 401 || response.status === 400) {
      await clearTokens();
      return false;
    }
    throw new Error(`Token refresh failed: HTTP ${response.status}`);
  }
  await setTokens(data);
  return true;
});

export function setUnauthorizedHandler(
  handler: ((reason: UnauthorizedReason) => void) | null,
): void {
  unauthorizedHandler = handler;
}

export const api = createClient<paths>({
  baseUrl: API_BASE_URL ? `${API_BASE_URL}${API_PREFIX}` : undefined,
  fetch: createAuthFetch({
    fetchImpl: rawFetch,
    getAccessToken,
    refreshAccessToken,
    onUnauthorized: reason => unauthorizedHandler?.(reason),
  }),
});
