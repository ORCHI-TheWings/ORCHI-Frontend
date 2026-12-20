/** Backend origin without the /api/v1 prefix. Empty when not configured. */
export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL ?? ''
).replace(/\/+$/, '');

/** API prefix from openapi.yaml `servers`. */
export const API_PREFIX = '/api/v1';

/**
 * Demo switch. When true, score, practice, editor, and home data come from src/mocks/.
 * Auth and groups always use the real API.
 */
export const USE_MOCKS = process.env.EXPO_PUBLIC_USE_MOCKS === 'true';
