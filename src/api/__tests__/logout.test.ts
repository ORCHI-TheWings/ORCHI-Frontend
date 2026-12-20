import {logout, setTokens} from '@/api/client';

jest.mock('@/config', () => ({
  API_BASE_URL: 'http://api.test',
  API_PREFIX: '/api/v1',
  USE_MOCKS: false,
}));

jest.mock('@/auth/token-storage', () => {
  let refresh: string | null = null;
  return {
    loadRefreshToken: async () => refresh,
    saveRefreshToken: async (token: string) => {
      refresh = token;
    },
    clearRefreshToken: async () => {
      refresh = null;
    },
  };
});

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: {'Content-Type': 'application/json'},
  });

describe('logout', () => {
  it('sends the rotated refresh token after an expired access token', async () => {
    await setTokens({
      accessToken: 'access-1',
      accessTokenExpiresAt: '2026-12-20T00:00:00Z',
      refreshToken: 'refresh-1',
    });
    const logoutCalls: {token: string; auth: string | null}[] = [];
    globalThis.fetch = jest.fn(async (request: Request) => {
      const body = (await request.json()) as {refreshToken: string};
      if (request.url.endsWith('/auth/refresh')) {
        return json(200, {
          accessToken: 'access-2',
          accessTokenExpiresAt: '2026-12-21T00:00:00Z',
          refreshToken: 'refresh-2',
        });
      }
      logoutCalls.push({
        token: body.refreshToken,
        auth: request.headers.get('Authorization'),
      });
      return logoutCalls.length === 1
        ? json(401)
        : new Response(null, {status: 204});
    }) as unknown as typeof fetch;

    await logout();

    expect(logoutCalls).toEqual([
      {token: 'refresh-1', auth: 'Bearer access-1'},
      {token: 'refresh-2', auth: 'Bearer access-2'},
    ]);
  });
});
