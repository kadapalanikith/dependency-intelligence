import { describe, expect, it } from 'vitest';
import { apiEnvSchema, loadEnv, workerEnvSchema } from './index.js';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  JWT_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----',
  JWT_PUBLIC_KEY: '-----BEGIN PUBLIC KEY-----\\nabc\\n-----END PUBLIC KEY-----',
};
const api = (over: Record<string, string> = {}) => apiEnvSchema.safeParse({ ...base, ...over });

describe('environment schemas', () => {
  it('applies safe defaults', () => {
    const e = apiEnvSchema.parse(base);
    expect(e.MONITOR_ALLOW_PRIVATE_NETWORKS).toBe(false);
    expect(e.MONITOR_ALLOWED_PORTS).toEqual([]);
    expect(e.TRUST_PROXY).toBe(false);
  });

  it('restores newlines in single-line PEMs', () => {
    expect(apiEnvSchema.parse(base).JWT_PRIVATE_KEY.split('\n')).toHaveLength(3);
  });

  it('requires a 32-byte encryption key', () => {
    expect(api({ ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') }).success).toBe(false);
    expect(api({ ENCRYPTION_KEY: '' }).success).toBe(false);
  });

  it('refuses to disable SSRF protection in production, in both processes', () => {
    const over = { NODE_ENV: 'production', MONITOR_ALLOW_PRIVATE_NETWORKS: 'true' };
    expect(api(over).success).toBe(false);
    expect(workerEnvSchema.safeParse({ ...base, ...over }).success).toBe(false);
    expect(api({ ...over, NODE_ENV: 'test' }).success).toBe(true);
  });

  it('does not read "false" as true', () => {
    expect(apiEnvSchema.parse({ ...base, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
    expect(api({ COOKIE_SECURE: 'yes' }).success).toBe(false);
  });

  it('parses comma-separated origins and bounds token lifetimes', () => {
    expect(apiEnvSchema.parse({ ...base, CORS_ORIGINS: 'https://a.test, https://b.test,' }).CORS_ORIGINS).toEqual(['https://a.test', 'https://b.test']);
    expect(api({ ACCESS_TOKEN_TTL_SECONDS: '86400' }).success).toBe(false);
  });

  it('never prints secret values when the environment is invalid', () => {
    let message = '';
    try {
      loadEnv(apiEnvSchema, { ...base, DATABASE_URL: 'sup3r-secret-value' });
    } catch (e) {
      message = String(e);
    }
    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain('sup3r-secret-value');
  });
});
