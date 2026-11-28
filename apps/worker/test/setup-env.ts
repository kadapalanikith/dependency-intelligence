import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

// Integration tests run against a real PostgreSQL test database and a separate Redis DB.
config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
const testDb = process.env.TEST_DATABASE_URL;
if (!testDb) throw new Error('TEST_DATABASE_URL must be set for integration tests');
if (!/_test\b/.test(testDb)) throw new Error('Refusing to run integration tests against a non-test database');
process.env.DATABASE_URL = testDb;
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';
process.env.REDIS_URL = (process.env.REDIS_URL ?? 'redis://localhost:6379').replace(/\/\d*$/, '') + '/15';
