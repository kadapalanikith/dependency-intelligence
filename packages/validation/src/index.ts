import { z } from 'zod';
import {
  ECOSYSTEMS,
  ENVIRONMENTS,
  HTTP_CHECK_METHODS,
  NOTIFICATION_EVENTS,
  ROLES,
  SERVICE_CATEGORIES,
} from '@di/shared-types';

export { z };

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const emailSchema = z.email().trim().toLowerCase().max(254);

/** NIST 800-63B: length over composition rules. */
export const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(256, 'Password must be at most 256 characters');

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');

export const idSchema = z.string().min(1).max(64);

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const registerSchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
  name: trimmed(1, 100),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(256),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.strictObject({
  /** Native clients send the refresh token in the body; web uses the HttpOnly cookie. */
  refreshToken: z.string().min(32).max(512).optional(),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(256),
  newPassword: passwordSchema,
});

export const forgotPasswordSchema = z.strictObject({ email: emailSchema });

const emailTokenSchema = z.string().min(32).max(128);
export const resetPasswordSchema = z.strictObject({ token: emailTokenSchema, password: passwordSchema });
export const verifyEmailSchema = z.strictObject({ token: emailTokenSchema });

export const updateProfileSchema = z.strictObject({ name: trimmed(1, 100) });

// ---------------------------------------------------------------------------
// Organizations
// ---------------------------------------------------------------------------

export const createOrganizationSchema = z.strictObject({
  name: trimmed(2, 80),
  slug: slugSchema.optional(),
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const updateOrganizationSchema = z.strictObject({ name: trimmed(2, 80) });

export const roleSchema = z.enum(ROLES);

export const createInvitationSchema = z.strictObject({
  email: emailSchema,
  role: roleSchema.exclude(['OWNER']).default('MEMBER'),
});
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const acceptInvitationSchema = z.strictObject({ token: z.string().min(32).max(256) });

export const updateMemberSchema = z.strictObject({ role: roleSchema });

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export const createProjectSchema = z.strictObject({
  name: trimmed(2, 80),
  slug: slugSchema.optional(),
  description: z.string().trim().max(500).optional(),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z.strictObject({
  name: trimmed(2, 80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
});

// ---------------------------------------------------------------------------
// Dependencies
// ---------------------------------------------------------------------------

export const ecosystemSchema = z.enum(ECOSYSTEMS);

/** npm and PyPI package-name rules (lenient superset; normalised server-side). */
const packageNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(214)
  .regex(/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[A-Za-z0-9][A-Za-z0-9._~-]*$/, 'Invalid package name');

export const createManualDependencySchema = z.strictObject({
  projectId: idSchema,
  ecosystem: ecosystemSchema,
  name: packageNameSchema,
  installedVersion: z.string().trim().min(1).max(64).optional(),
  declaredConstraint: z.string().trim().max(128).optional(),
});
export type CreateManualDependencyInput = z.infer<typeof createManualDependencySchema>;

export const updateManualDependencySchema = z.strictObject({
  installedVersion: z.string().trim().min(1).max(64).nullable().optional(),
  declaredConstraint: z.string().trim().max(128).nullable().optional(),
});

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  q: z.string().trim().max(200).optional(),
  sort: z.string().max(40).optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
});

export const dependencyListQuerySchema = listQuerySchema.extend({
  projectId: idSchema.optional(),
  ecosystem: ecosystemSchema.optional(),
  vulnerable: z.enum(['true', 'false']).optional(),
  direct: z.enum(['true', 'false']).optional(),
  source: z.enum(['SCAN', 'MANUAL']).optional(),
});
export type DependencyListQuery = z.infer<typeof dependencyListQuerySchema>;

// ---------------------------------------------------------------------------
// Services & monitoring
// ---------------------------------------------------------------------------

/**
 * Syntactic URL check only. The authoritative SSRF check (DNS + IP policy) runs on the
 * server at write time and again in the worker before every request.
 */
export const endpointSchema = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .refine((u) => {
    const parsed = new URL(u);
    return !parsed.username && !parsed.password;
  }, 'Credentials in URLs are not allowed');

const serviceBase = {
  name: trimmed(1, 100),
  category: z.enum(SERVICE_CATEGORIES),
  environment: z.enum(ENVIRONMENTS).default('PRODUCTION'),
  endpoint: endpointSchema.optional(),
  documentationUrl: z.url({ protocol: /^https?$/ }).max(2048).optional(),
  providerSlug: z.string().trim().max(64).optional(),
  monitoringEnabled: z.boolean().default(false),
  checkMethod: z.enum(HTTP_CHECK_METHODS).default('GET'),
  intervalSeconds: z.number().int().min(60).max(3600).default(300),
  timeoutMs: z.number().int().min(1000).max(30000).default(10000),
  expectedStatusMin: z.number().int().min(100).max(599).default(200),
  expectedStatusMax: z.number().int().min(100).max(599).default(399),
  degradedLatencyMs: z.number().int().min(50).max(30000).default(2000),
};

export const createServiceSchema = z
  .strictObject({ projectId: idSchema, ...serviceBase })
  .refine((s) => s.expectedStatusMin <= s.expectedStatusMax, {
    message: 'expectedStatusMin must be ≤ expectedStatusMax',
    path: ['expectedStatusMin'],
  })
  .refine((s) => !s.monitoringEnabled || !!s.endpoint, {
    message: 'An endpoint is required to enable monitoring',
    path: ['endpoint'],
  });
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = z.strictObject({
  name: serviceBase.name.optional(),
  category: serviceBase.category.optional(),
  environment: z.enum(ENVIRONMENTS).optional(),
  endpoint: endpointSchema.nullable().optional(),
  documentationUrl: z.url({ protocol: /^https?$/ }).max(2048).nullable().optional(),
  providerSlug: z.string().trim().max(64).nullable().optional(),
  monitoringEnabled: z.boolean().optional(),
  checkMethod: z.enum(HTTP_CHECK_METHODS).optional(),
  intervalSeconds: z.number().int().min(60).max(3600).optional(),
  timeoutMs: z.number().int().min(1000).max(30000).optional(),
  expectedStatusMin: z.number().int().min(100).max(599).optional(),
  expectedStatusMax: z.number().int().min(100).max(599).optional(),
  degradedLatencyMs: z.number().int().min(50).max(30000).optional(),
});
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const metricsQuerySchema = z.object({
  hours: z.coerce.number().int().min(1).max(24 * 30).default(24),
});

// ---------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------

export const linkRepositorySchema = z.strictObject({ projectId: idSchema.nullable() });

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export const updateNotificationPreferencesSchema = z.strictObject({
  preferences: z
    .array(
      z.strictObject({
        event: z.enum(NOTIFICATION_EVENTS),
        email: z.boolean(),
        push: z.boolean(),
        inApp: z.boolean(),
      }),
    )
    .max(NOTIFICATION_EVENTS.length),
});

export const registerPushTokenSchema = z.strictObject({
  token: z
    .string()
    .max(256)
    .regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/, 'Expected an Expo push token'),
  platform: z.enum(['ios', 'android', 'web']),
});

export const incidentListQuerySchema = listQuerySchema.extend({
  status: z.enum(['OPEN', 'MONITORING', 'RESOLVED']).optional(),
  kind: z.enum(['OUTAGE', 'DEGRADATION', 'VULNERABILITY', 'PROVIDER', 'DEPRECATION']).optional(),
});

export const vulnerabilityListQuerySchema = listQuerySchema.extend({
  projectId: idSchema.optional(),
  severity: z.enum(['CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'UNRATED']).optional(),
  malicious: z.enum(['true', 'false']).optional(),
});

/** Flatten a ZodError into `{ path, message }[]` for problem+json responses. */
export function formatZodIssues(error: z.ZodError): { path: string; message: string }[] {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}
