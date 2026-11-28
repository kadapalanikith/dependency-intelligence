import { EnvValidationError, loadEnv, workerEnvSchema } from '@di/config';
import { startWorker } from './worker.js';

try {
  await startWorker(loadEnv(workerEnvSchema));
} catch (e) {
  console.error(e instanceof EnvValidationError ? e.message : e);
  process.exit(1);
}
