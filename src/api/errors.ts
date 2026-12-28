import type {components} from '@/api/schema';

export type ProblemDetail = components['schemas']['ProblemDetail'];

/** Error thrown for non-2xx responses. Carries the RFC 9457 `status` and domain `code`. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly detail: string | undefined;
  /** The whole Problem Details body, for extra members such as `publishedAt`. */
  readonly problem: Partial<ProblemDetail> | undefined;

  constructor(status: number, problem: Partial<ProblemDetail> | undefined) {
    super(problem?.detail ?? problem?.title ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = problem?.code;
    this.detail = problem?.detail;
    this.problem = problem;
  }
}

function isProblem(value: unknown): value is Partial<ProblemDetail> {
  return typeof value === 'object' && value !== null;
}

/** Returns `data` of an openapi-fetch call, or throws ApiError. */
export async function unwrap<
  R extends {data?: unknown; error?: unknown; response: Response},
>(call: Promise<R>): Promise<NonNullable<R['data']>> {
  const result = await call;
  if (result.error !== undefined || !result.response.ok) {
    throw new ApiError(
      result.response.status,
      isProblem(result.error) ? result.error : undefined,
    );
  }
  return result.data as NonNullable<R['data']>;
}

/** Reads the `code` of a Problem Details response without consuming the original body. */
export async function readProblemCode(
  response: Response,
): Promise<string | undefined> {
  try {
    const body: unknown = await response.clone().json();
    if (isProblem(body) && typeof body.code === 'string') return body.code;
  } catch {
    // Not JSON: no code.
  }
  return undefined;
}

/** User-facing message for any error. Pass messages per status or code to override. */
export function errorMessage(
  error: unknown,
  overrides: {
    byStatus?: Record<number, string>;
    byCode?: Record<string, string>;
  } = {},
): string {
  if (error instanceof ApiError) {
    if (error.code && overrides.byCode?.[error.code]) {
      return overrides.byCode[error.code];
    }
    if (overrides.byStatus?.[error.status]) {
      return overrides.byStatus[error.status];
    }
    if (error.status === 401) return '로그인이 필요해요. 다시 로그인해 주세요.';
    if (error.status === 403) return '이 작업을 할 권한이 없어요.';
    if (error.status === 404) return '대상을 찾을 수 없어요.';
    if (error.status === 400 && error.detail) return error.detail;
    return error.detail ?? `요청을 처리하지 못했어요. (${error.status})`;
  }
  if (error instanceof ConfigError) return error.message;
  return '서버에 연결할 수 없어요. 네트워크와 서버 주소를 확인해 주세요.';
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}
