import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';

export interface CreateClientOptions {
  databaseUrl: string;
  /** Pool size per process. */
  maxConnections?: number;
  log?: ('query' | 'info' | 'warn' | 'error')[];
}

/** Prisma 7 requires a driver adapter; we use node-postgres. */
export function createPrismaClient(opts: CreateClientOptions): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: opts.databaseUrl,
    max: opts.maxConnections ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  return new PrismaClient({ adapter, log: opts.log ?? ['warn', 'error'] });
}

/** True when a Prisma error is a unique-constraint violation. */
export const isUniqueViolation = (e: unknown): boolean =>
  typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';

/** True when a Prisma error is "record not found" for update/delete. */
export const isNotFound = (e: unknown): boolean =>
  typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2025';
