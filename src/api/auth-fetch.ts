import {readProblemCode} from '@/api/errors';

export type UnauthorizedReason = 'expired' | 'withdrawn';

export type AuthFetchDeps = {
  fetchImpl: (request: Request) => Promise<Response>;
  getAccessToken: () => string | null;
  /** Resolves true when a new access token is available. Must be single-flight. */
  refreshAccessToken: () => Promise<boolean>;
  onUnauthorized: (reason: UnauthorizedReason) => void;
};

/**
 * fetch wrapper for openapi-fetch: adds the Bearer token, and on 401 refreshes once and
 * retries the request once. `401 ACCOUNT_WITHDRAWN` is not retried (api-spec §1.4).
 */
export function createAuthFetch(deps: AuthFetchDeps) {
  const send = (request: Request) => {
    const token = deps.getAccessToken();
    if (token) request.headers.set('Authorization', `Bearer ${token}`);
    return deps.fetchImpl(request);
  };

  return async (request: Request): Promise<Response> => {
    const retry = request.clone();
    const hadToken = deps.getAccessToken() !== null;
    const response = await send(request);
    if (response.status !== 401 || !hadToken) return response;

    const code = await readProblemCode(response);
    if (code === 'ACCOUNT_WITHDRAWN') {
      deps.onUnauthorized('withdrawn');
      return response;
    }

    const refreshed = await deps.refreshAccessToken();
    if (!refreshed) {
      deps.onUnauthorized('expired');
      return response;
    }
    return send(retry);
  };
}

/** Wraps an async function so concurrent callers share one in-flight call. */
export function singleFlight<T>(fn: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return () => {
    if (!inFlight) {
      inFlight = fn().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
}
