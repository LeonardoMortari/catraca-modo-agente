import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../../config/env.js';

export async function requirePartnerApiKey(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  const rawHeader = request.headers['x-api-key'];
  const provided = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

  if (typeof provided !== 'string' || provided.length === 0) {
    reply.status(401).send({ error: 'unauthorized' });
    return false;
  }

  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(env.partnerApiKey, 'utf8');

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    reply.status(401).send({ error: 'unauthorized' });
    return false;
  }

  return true;
}
