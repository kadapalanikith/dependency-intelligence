import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const csv = z
  .string()
  .transform((s) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  );

/** Base64-encoded 32-byte key for AES-256-GCM. */
const encryptionKey = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'ENCRYPTION_KEY must be 32 bytes, base64');

const pem = z
  .string()
  .min(1)
  .transform((v) => v.replace(/\\n/g, '\n'));

const shared = {
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  ENCRYPTION_KEY: encryptionKey,
  APP_URL: z.string().url().default('http://localhost:3000'),

  // GitHub App (optional: features report "not configured" when absent)
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_SLUG: z.string().optional(),
  GITHUB_APP_PRIVATE_KEY: pem.optional(),
  GITHUB_WEBHOOK_SECRET: z.string().min(16).optional(),
  /** OAuth credentials of the GitHub App, used to verify the installing user owns the installation. */
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  /** Optional token for GitHub Security Advisory API (higher rate limits). */
  GITHUB_ADVISORY_TOKEN: z.string().optional(),

  // SSRF policy
  MONITOR_ALLOWED_PORTS: csv.default([]),
  /** Test-only escape hatch; refused in production. */
  MONITOR_ALLOW_PRIVATE_NETWORKS: bool.default(false),
};

export const apiEnvSchema = z
  .object({
    ...shared,
    PORT: z.coerce.number().int().default(4000),
    CORS_ORIGINS: csv.default(['http://localhost:3000']),
    JWT_PRIVATE_KEY: pem,
    JWT_PUBLIC_KEY: pem,
    JWT_ISSUER: z.string().default('dependency-intelligence'),
    JWT_AUDIENCE: z.string().default('dependency-intelligence-api'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    COOKIE_SECURE: bool.optional(),
    TRUST_PROXY: bool.default(false),
    SWAGGER_ENABLED: bool.default(true),
  })
  .superRefine(productionGuards);
export type ApiEnv = z.infer<typeof apiEnvSchema>;

export const workerEnvSchema = z
  .object({
    ...shared,
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(10),
    WORKER_HEALTH_PORT: z.coerce.number().int().default(4100),
    SCHEDULERS_ENABLED: bool.default(true),
    // Email (SMTP). If unset, email delivery is reported as not configured.
    SMTP_URL: z.string().url().optional(),
    EMAIL_FROM: z.string().default('Dependency Intelligence <alerts@localhost>'),
    // Expo push. Access token is optional (only needed with enhanced push security).
    EXPO_ACCESS_TOKEN: z.string().optional(),
    VULN_SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(5).default(60),
    PROVIDER_STATUS_INTERVAL_MINUTES: z.coerce.number().int().min(1).default(5),
    PACKAGE_METADATA_INTERVAL_HOURS: z.coerce.number().int().min(1).default(12),
  })
  .superRefine(productionGuards);
export type WorkerEnv = z.infer<typeof workerEnvSchema>;

function productionGuards(env: { NODE_ENV: string; MONITOR_ALLOW_PRIVATE_NETWORKS: boolean }, ctx: z.RefinementCtx) {
  if (env.NODE_ENV === 'production' && env.MONITOR_ALLOW_PRIVATE_NETWORKS) {
    ctx.addIssue({
      code: 'custom',
      path: ['MONITOR_ALLOW_PRIVATE_NETWORKS'],
      message: 'Private network monitoring cannot be enabled in production',
    });
  }
}

export class EnvValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration:\n  - ${issues.join('\n  - ')}`);
  }
}

/** Parse and validate environment variables, throwing a readable error listing every problem. */
export function loadEnv<S extends z.ZodType>(schema: S, source: Record<string, string | undefined> = process.env): z.infer<S> {
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(source)) if (v !== undefined && v !== '') cleaned[k] = v;
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  return result.data;
}

export const isGitHubConfigured = (env: Pick<ApiEnv, 'GITHUB_APP_ID' | 'GITHUB_APP_PRIVATE_KEY' | 'GITHUB_APP_SLUG'>) =>
  !!env.GITHUB_APP_ID && !!env.GITHUB_APP_PRIVATE_KEY && !!env.GITHUB_APP_SLUG;
