import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import type pg from 'pg';
import { env } from './config/env.js';
import { pool } from './db/pool.js';
import { attachSessionUser } from './modules/auth/auth.guards.js';
import { registerAuthRoutes } from './modules/auth/auth.routes.js';
import { registerCancellationRoutes } from './modules/cancellation/cancellation.routes.js';
import { registerCheckinRoutes } from './modules/checkin/checkin.routes.js';
import { registerDashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { registerEventsRoutes } from './modules/events/events.routes.js';
import { registerHealthRoutes } from './modules/health/health.routes.js';
import { registerPartnerRoutes } from './modules/partner/partner.routes.js';
import { registerPurchasesRoutes } from './modules/purchases/purchases.routes.js';

export interface BuildAppOptions {
  db?: pg.Pool;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const db = options.db ?? pool;
  const app = Fastify({
    logger: options.logger ?? env.nodeEnv !== 'test',
  });

  await app.register(cookie, {
    secret: env.sessionSecret,
  });

  app.decorateRequest('user', null);
  app.addHook('onRequest', async (request) => {
    await attachSessionUser(request, db);
  });

  await registerHealthRoutes(app, db);
  await registerAuthRoutes(app, db);
  await registerEventsRoutes(app, db);
  await registerPurchasesRoutes(app, db);
  await registerPartnerRoutes(app, db);
  await registerCheckinRoutes(app, db);
  await registerDashboardRoutes(app, db);
  await registerCancellationRoutes(app, db);

  const webDistDir = path.resolve(process.cwd(), 'dist/web');
  if (fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.status(404).send({ error: 'not_found' });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}
