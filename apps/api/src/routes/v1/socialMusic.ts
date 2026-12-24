import type { FastifyPluginAsync } from 'fastify';
import { createMusicService, type MusicService } from '../../modules/music/musicService.js';

export type SocialMusicRoutesOptions = {
  musicService?: MusicService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** S17c: the music library for stories and posts, and its admin list. */
export const socialMusicRoutes: FastifyPluginAsync<SocialMusicRoutesOptions> = async (app, options) => {
  let runtimeService: MusicService | null = null;
  const getService = () => options.musicService ?? (runtimeService ??= createMusicService({
    warn: (context, message) => app.log.warn(context, message),
  }));

  const base = [app.requireSocial, app.requireMusic, app.requireAuth];
  const reads = [...base, app.rateLimit({ name: 'social.music.read', max: 240, windowMs: MINUTE })];

  app.get('/social/music', { preHandler: reads }, async (request) => getService().list(request.auth.user!, request.query));

  app.get('/social/music/genres', { preHandler: reads }, async (request) => getService().genres(request.auth.user!));

  // Admin: no music gate, so tracks can be checked and switched off while music is off.
  app.get('/admin/music', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'admin.music.list', max: 120, windowMs: MINUTE })],
  }, async (request) => getService().adminList(request.auth.user!, request.query));

  app.patch('/admin/music/:id', {
    preHandler: [app.requireAuth, app.rateLimit({ name: 'admin.music.update', max: 300, windowMs: HOUR })],
  }, async (request) => getService().adminUpdate(request.auth.user!, request.params, request.body));
};

declare module 'fastify' {
  interface FastifyInstance {
    /** Runtime state of the MUSIC_ENABLED kill switch. */
    isMusicEnabled: () => boolean;
    /** MUSIC_ENABLED kill switch, checked after requireSocial. */
    requireMusic: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>;
  }
}
