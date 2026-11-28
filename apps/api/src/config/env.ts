import { apiEnvSchema, loadEnv, type ApiEnv } from '@di/config';

export const API_ENV = Symbol('API_ENV');
export type { ApiEnv };

/** Validates process.env once at boot; the process exits with a readable error if invalid. */
export function loadApiEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  return loadEnv(apiEnvSchema, source);
}
