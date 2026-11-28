import { EnvValidationError } from '@di/config';
import { createApp } from './bootstrap.js';
import { loadApiEnv } from './config/env.js';

async function main() {
  let env;
  try {
    env = loadApiEnv();
  } catch (e) {
    if (e instanceof EnvValidationError) {
      console.error(e.message);
      process.exit(1);
    }
    throw e;
  }
  const app = await createApp(env);
  await app.listen(env.PORT, '0.0.0.0');
  console.warn(`API listening on :${env.PORT}${env.SWAGGER_ENABLED ? ` (docs: /api/docs)` : ''}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
