import {createAuthFetch, singleFlight} from '@/api/auth-fetch';

function problem(status: number, code?: string): Response {
  return new Response(
    JSON.stringify({type: 'about:blank', title: 't', status, code}),
    {
      status,
      headers: {'Content-Type': 'application/problem+json'},
    },
  );
}

function setup(options: {
  responses: Response[];
  refreshResult?: boolean;
  initialToken?: string | null;
}) {
  let token: string | null =
    options.initialToken === undefined ? 'old-token' : options.initialToken;
  const sentAuthHeaders: (string | null)[] = [];
  const queue = [...options.responses];
  const fetchImpl = jest.fn(async (request: Request) => {
    sentAuthHeaders.push(request.headers.get('Authorization'));
    const next = queue.shift();
    if (!next) throw new Error('No more responses');
    return next;
  });
  const refreshAccessToken = jest.fn(async () => {
    if (options.refreshResult ?? true) token = 'new-token';
    return options.refreshResult ?? true;
  });
  const onUnauthorized = jest.fn();
  const authFetch = createAuthFetch({
    fetchImpl,
    getAccessToken: () => token,
    refreshAccessToken,
    onUnauthorized,
  });
  return {
    authFetch,
    fetchImpl,
    refreshAccessToken,
    onUnauthorized,
    sentAuthHeaders,
  };
}

const request = () =>
  new Request('https://api.example.test/api/v1/users/u1', {method: 'GET'});

describe('createAuthFetch', () => {
  it('adds the bearer token', async () => {
    const t = setup({responses: [new Response('{}', {status: 200})]});
    const response = await t.authFetch(request());
    expect(response.status).toBe(200);
    expect(t.sentAuthHeaders).toEqual(['Bearer old-token']);
    expect(t.refreshAccessToken).not.toHaveBeenCalled();
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    const t = setup({
      responses: [problem(401), new Response('{}', {status: 200})],
    });
    const response = await t.authFetch(request());
    expect(response.status).toBe(200);
    expect(t.refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(t.sentAuthHeaders).toEqual(['Bearer old-token', 'Bearer new-token']);
    expect(t.onUnauthorized).not.toHaveBeenCalled();
  });

  it('retries a request body after refreshing', async () => {
    const t = setup({
      responses: [problem(401), new Response('{}', {status: 201})],
    });
    const body = JSON.stringify({name: 'Flute'});
    await t.authFetch(
      new Request('https://api.example.test/api/v1/part-groups', {
        method: 'POST',
        body,
        headers: {'Content-Type': 'application/json'},
      }),
    );
    const retried = t.fetchImpl.mock.calls[1][0];
    await expect(retried.text()).resolves.toBe(body);
  });

  it('does not refresh for ACCOUNT_WITHDRAWN and reports it', async () => {
    const t = setup({responses: [problem(401, 'ACCOUNT_WITHDRAWN')]});
    const response = await t.authFetch(request());
    expect(response.status).toBe(401);
    expect(t.refreshAccessToken).not.toHaveBeenCalled();
    expect(t.onUnauthorized).toHaveBeenCalledWith('withdrawn');
  });

  it('reports expiry when the refresh fails and does not retry', async () => {
    const t = setup({responses: [problem(401)], refreshResult: false});
    const response = await t.authFetch(request());
    expect(response.status).toBe(401);
    expect(t.fetchImpl).toHaveBeenCalledTimes(1);
    expect(t.onUnauthorized).toHaveBeenCalledWith('expired');
  });

  it('passes through 401 for anonymous requests (e.g. wrong password on login)', async () => {
    const t = setup({
      responses: [problem(401, 'INVALID_CREDENTIALS')],
      initialToken: null,
    });
    const response = await t.authFetch(request());
    expect(response.status).toBe(401);
    expect(t.sentAuthHeaders).toEqual([null]);
    expect(t.refreshAccessToken).not.toHaveBeenCalled();
    expect(t.onUnauthorized).not.toHaveBeenCalled();
  });

  it('does not retry twice when the retried request also returns 401', async () => {
    const t = setup({responses: [problem(401), problem(401)]});
    const response = await t.authFetch(request());
    expect(response.status).toBe(401);
    expect(t.fetchImpl).toHaveBeenCalledTimes(2);
    expect(t.refreshAccessToken).toHaveBeenCalledTimes(1);
  });
});

describe('singleFlight', () => {
  it('shares one in-flight call between concurrent callers', async () => {
    let resolve: (value: boolean) => void = () => {};
    const fn = jest.fn(
      () =>
        new Promise<boolean>(r => {
          resolve = r;
        }),
    );
    const shared = singleFlight(fn);
    const a = shared();
    const b = shared();
    resolve(true);
    await expect(Promise.all([a, b])).resolves.toEqual([true, true]);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('starts a new call after the previous one settles', async () => {
    const fn = jest.fn(async () => true);
    const shared = singleFlight(fn);
    await shared();
    await shared();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('two concurrent 401s trigger a single refresh', async () => {
    let token = 'old-token';
    const refresh = jest.fn(async (): Promise<boolean> => {
      await new Promise(r => setTimeout(r, 5));
      token = 'new-token';
      return true;
    });
    const sharedRefresh = singleFlight(refresh);
    const fetchImpl = jest.fn(async (req: Request) =>
      req.headers.get('Authorization') === 'Bearer new-token'
        ? new Response('{}', {status: 200})
        : problem(401),
    );
    const authFetch = createAuthFetch({
      fetchImpl,
      getAccessToken: () => token,
      refreshAccessToken: sharedRefresh,
      onUnauthorized: jest.fn(),
    });
    const [a, b] = await Promise.all([
      authFetch(request()),
      authFetch(request()),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
