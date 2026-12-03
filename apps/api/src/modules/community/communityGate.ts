import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../../errors/appError.js';

/**
 * Server-side kill switch for every community route. When disabled the routes answer
 * like unknown routes (404 NOT_FOUND) so old and new clients degrade gracefully.
 */
export function createCommunityGate(isEnabled: () => boolean) {
  return async function requireCommunityEnabled(_request: FastifyRequest, _reply: FastifyReply) {
    if (!isEnabled()) {
      throw new AppError(404, 'NOT_FOUND', 'Route not found.');
    }
  };
}

declare module 'fastify' {
  interface FastifyInstance {
    requireCommunity: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
