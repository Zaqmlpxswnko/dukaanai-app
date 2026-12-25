import { getEnv } from './config/env.js';
import { closePool } from './db/pool.js';
import { buildApp } from './app.js';

const env = getEnv();
const app = await buildApp();

async function shutdown(signal: string) {
  app.log.info(`Received ${signal}, closing DukaanAI API...`);
  await app.close();
  await closePool();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`DukaanAI API listening at http://${env.HOST}:${env.PORT}`);
} catch (err) {
  app.log.error(err);
  await closePool();
  process.exit(1);
}
