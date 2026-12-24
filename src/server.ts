import { buildApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { startGatewayWorker } from './modules/purchases/gateway.worker.js';

async function start(): Promise<void> {
  const app = await buildApp();
  const stopWorker = startGatewayWorker(pool, 250);

  const shutdown = async () => {
    app.log.info('Shutting down Catraca server...');
    stopWorker();
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: env.port, host: '0.0.0.0' });
}

start().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  process.exit(1);
});
