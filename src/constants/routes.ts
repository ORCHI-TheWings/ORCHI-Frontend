import type {Href} from 'expo-router';

/** Every route the app navigates to. Screens use only these, never string literals. */
export const Routes = {
  login: '/login',
  signup: '/signup',
  loginAfterSignUp: {pathname: '/login', params: {signedUp: '1'}} as Href,
  home: '/',
  scores: '/scores',
  practice: '/practice',
  history: '/history',
  groups: '/groups',
  settings: '/settings',
  practiceSetup: (params: {
    scoreId?: string;
    start?: string;
    end?: string;
  }): Href => ({pathname: '/practice', params}),
  practiceRun: (sessionId: string): Href => ({
    pathname: '/practice/run',
    params: {sessionId},
  }),
  practiceResult: (sessionId: string): Href => ({
    pathname: '/history/[sessionId]',
    params: {sessionId},
  }),
  problemMeasures: (sessionId: string): Href => ({
    pathname: '/history/[sessionId]/problems',
    params: {sessionId},
  }),
  scoreEditor: (scoreId: string): Href => ({
    pathname: '/scores/[scoreId]/edit',
    params: {scoreId},
  }),
  groupManage: (groupId: string): Href => ({
    pathname: '/groups/[groupId]',
    params: {groupId},
  }),
} as const;

export type NavItemKey =
  'home' | 'scores' | 'practice' | 'history' | 'groups' | 'settings';

/** Sidebar/bottom bar items in mockup order. `settings` sits at the bottom of the sidebar. */
export const NAV_ITEMS: {key: NavItemKey; label: string; href: Href}[] = [
  {key: 'home', label: '홈', href: Routes.home},
  {key: 'scores', label: '악보', href: Routes.scores},
  {key: 'practice', label: '연습', href: Routes.practice},
  {key: 'history', label: '기록', href: Routes.history},
  {key: 'groups', label: '그룹', href: Routes.groups},
  {key: 'settings', label: '설정', href: Routes.settings},
];

/** Which nav item a pathname belongs to. */
export function navKeyForPath(pathname: string): NavItemKey {
  const first = pathname.split('/').filter(Boolean)[0];
  switch (first) {
    case 'scores':
      return 'scores';
    case 'practice':
      return 'practice';
    case 'history':
      return 'history';
    case 'groups':
      return 'groups';
    case 'settings':
      return 'settings';
    default:
      return 'home';
  }
}
