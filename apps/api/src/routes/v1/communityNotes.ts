import type { FastifyPluginAsync } from 'fastify';
import { createNoteService, type NoteService } from '../../modules/community/noteService.js';

export type CommunityNoteRoutesOptions = {
  noteService?: NoteService;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** B7: notes above the avatar in the chats tab (friends only, 24 hours). */
export const communityNoteRoutes: FastifyPluginAsync<CommunityNoteRoutesOptions> = async (app, options) => {
  let runtimeService: NoteService | null = null;
  const getService = () => options.noteService ?? (runtimeService ??= createNoteService());

  const base = [app.requireCommunity, app.requireAuth];
  const limited = (name: string, max: number, windowMs: number) => [...base, app.rateLimit({ name, max, windowMs })];

  app.get('/community/notes', { preHandler: limited('community.notes.list', 60, MINUTE) }, async (request) => (
    getService().list(request.auth.user!)
  ));

  app.put('/community/notes/me', { preHandler: limited('community.notes.set', 20, HOUR) }, async (request) => (
    getService().setMine(request.auth.user!, request.body)
  ));

  app.delete('/community/notes/me', { preHandler: limited('community.notes.delete', 30, HOUR) }, async (request) => (
    getService().deleteMine(request.auth.user!)
  ));

  app.put('/community/notes/:id/like', { preHandler: limited('community.notes.like', 60, MINUTE) }, async (request) => {
    const result = await getService().like(request.auth.user!, request.params, request.body);
    // One push per person and note: taking a like back and liking again does not push again.
    if (result.liked && result.first_like) void app.communityNotifier.notifyNoteLike(request.auth.user!.id, result.note_user_id);
    return { liked: result.liked };
  });

  app.post('/community/notes/:id/reply', { preHandler: limited('community.notes.reply', 30, MINUTE) }, async (request, reply) => {
    const result = await getService().reply(request.auth.user!, request.params, request.body);
    if (result.inserted) void app.communityNotifier.notifyNewMessage(result.message_id);
    return reply.code(result.inserted ? 201 : 200).send(result);
  });
};
