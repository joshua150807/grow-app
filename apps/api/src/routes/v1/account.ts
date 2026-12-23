import type { FastifyPluginAsync } from 'fastify';
import {
  createDefaultAccountDeletionService,
  type AccountDeletionService,
} from '../../modules/account/accountDeletionService.js';

export type AccountRoutesOptions = { accountDeletionService?: AccountDeletionService };

export const accountRoutes: FastifyPluginAsync<AccountRoutesOptions> = async (app, options) => {
  let runtimeService: AccountDeletionService | null = null;
  const service = () => options.accountDeletionService ?? (runtimeService ??= createDefaultAccountDeletionService(app.log));

  // Deletes the signed-in user's account and data for good. Body: { "confirmation": "DELETE" }.
  app.delete('/account', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'account.delete', max: 5, windowMs: 60 * 60 * 1000 })],
  }, async (request) => service().deleteAccount(request.auth.user!, request.body ?? {}));
};
