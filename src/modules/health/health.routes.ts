import type { FastifyInstance } from 'fastify';
import type pg from 'pg';

export async function registerHealthRoutes(app: FastifyInstance, db: pg.Pool): Promise<void> {
  app.get('/health', async (_request, reply) => {
    await db.query('SELECT 1');
    return reply.status(200).send({ status: 'ok', service: 'catraca' });
  });
}
