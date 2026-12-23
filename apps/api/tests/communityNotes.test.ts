import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { AuthTokenVerifier } from '../src/auth/types.js';
import type { CommunityNotifier } from '../src/modules/community/communityNotifier.js';
import type { NoteRepository, NoteRow } from '../src/modules/community/noteRepository.js';
import { assertNoteTextAllowed, createNoteService, setNoteSchema } from '../src/modules/community/noteService.js';

const me = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const friend = '22222222-2222-4222-8222-222222222222';
const noteId = '33333333-3333-4333-8333-333333333333';
const otherNoteId = '44444444-4444-4444-8444-444444444444';
const verify: AuthTokenVerifier = async (token) => token === 'me' ? me : null;
const headers = { authorization: 'Bearer me' };

function row(overrides: Partial<NoteRow> = {}): NoteRow {
  return {
    id: noteId, user_id: me.id, username: 'alpha', avatar_path: 'a.jpg', body: 'Abendrunde?',
    created_at: '2026-12-12T10:00:00Z', expires_at: '2026-12-13T10:00:00Z', like_count: 2, liked_by_me: false,
    ...overrides,
  };
}

function repository(overrides: Partial<NoteRepository> = {}): NoteRepository {
  return {
    listVisible: vi.fn(async () => [row(), row({ id: otherNoteId, user_id: friend, username: 'bravo', avatar_path: null, body: 'Lauf?', liked_by_me: true, like_count: 5 })]),
    listLikers: vi.fn(async () => [{ user_id: friend, username: 'bravo', avatar_path: 'b.jpg', liked_at: '2026-12-12T11:00:00Z' }]),
    getVisible: vi.fn(async () => row()),
    setNote: vi.fn(async () => noteId),
    deleteNote: vi.fn(async () => true),
    setLike: vi.fn(async () => ({ note_user_id: friend, changed: true, first_like: true })),
    reply: vi.fn(async () => ({ conversation_id: '55555555-5555-4555-8555-555555555555', message_id: '66666666-6666-4666-8666-666666666666', inserted: true })),
    remove: vi.fn(async () => true),
    getForReport: vi.fn(async () => null),
    ...overrides,
  };
}

const signAvatars = async (paths: Array<string | null | undefined>) => new Map(
  paths.filter((path): path is string => Boolean(path)).map((path): [string, string] => [path, `https://signed/${path}`]),
);

function notifier(): CommunityNotifier & Record<string, ReturnType<typeof vi.fn>> {
  return {
    notifyNewMessage: vi.fn(async () => undefined),
    notifyReaction: vi.fn(async () => undefined),
    notifyFriendRequestReceived: vi.fn(async () => undefined),
    notifyFriendRequestAccepted: vi.fn(async () => undefined),
    notifyNewReport: vi.fn(async () => undefined),
    notifyModerationQueued: vi.fn(async () => undefined),
    notifySocialActivity: vi.fn(async () => undefined),
    notifyNoteLike: vi.fn(async () => undefined),
    notifyChallengeInvite: vi.fn(async () => undefined),
    notifyChallengeGoal: vi.fn(async () => undefined),
    notifyChallengeReminder: vi.fn(async () => undefined),
    notifyChallengeResult: vi.fn(async () => undefined),
    notifyChallengeCancelled: vi.fn(async () => undefined),
    notifyCreator: vi.fn(async () => undefined),
  };
}

function app(repo: NoteRepository, push = notifier(), extra: Record<string, unknown> = {}) {
  return buildApp({
    authTokenVerifier: verify,
    communityEnabled: true,
    rateLimit: { disabled: true },
    noteService: createNoteService(repo, signAvatars),
    communityNotifier: push,
    ...extra,
  });
}

describe('B7 note text rules', () => {
  it('folds whitespace and limits notes to 60 characters', () => {
    expect(setNoteSchema.parse({ text: '  Abend\n\nrunde   ? ' })).toEqual({ text: 'Abend runde ?' });
    expect(setNoteSchema.safeParse({ text: 'x'.repeat(60) }).success).toBe(true);
    expect(setNoteSchema.safeParse({ text: 'x'.repeat(61) }).success).toBe(false);
    expect(setNoteSchema.safeParse({ text: ' \n ' }).success).toBe(false);
    expect(setNoteSchema.safeParse({ text: 'ok', extra: 1 }).success).toBe(false);
  });

  it('refuses links and blocked words', () => {
    for (const text of ['https://x.y', 'www.beispiel', 'komm auf grow.de', 'Mein Shop.SHOP']) {
      expect(() => assertNoteTextAllowed(text)).toThrow(expect.objectContaining({ code: 'NOTE_NOT_ALLOWED' }));
    }
    expect(() => assertNoteTextAllowed('Abendrunde? 18 Uhr 🏃')).not.toThrow();
    expect(() => assertNoteTextAllowed('3.5 km heute')).not.toThrow();
  });
});

describe('B7 note routes', () => {
  it('lists the own note with likers and friends\' notes without like counts', async () => {
    const repo = repository();
    const server = app(repo);
    const response = await server.inject({ method: 'GET', url: '/v1/community/notes', headers });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.mine).toMatchObject({
      id: noteId, text: 'Abendrunde?', like_count: 2, user: { id: me.id, avatar_url: 'https://signed/a.jpg' },
      likers: [{ id: friend, username: 'bravo', avatar_url: 'https://signed/b.jpg' }],
    });
    expect(body.notes).toEqual([{
      id: otherNoteId, user: { id: friend, username: 'bravo', avatar_url: null }, text: 'Lauf?',
      created_at: '2026-12-12T10:00:00Z', expires_at: '2026-12-13T10:00:00Z', liked_by_me: true,
    }]);
    expect(repo.listLikers).toHaveBeenCalledWith(noteId, me.id, 50);
    expect((await server.inject({ method: 'GET', url: '/v1/community/notes' })).statusCode).toBe(401);
    await server.close();
  });

  it('sets and deletes the own note with validation', async () => {
    const repo = repository();
    const server = app(repo);
    const set = await server.inject({ method: 'PUT', url: '/v1/community/notes/me', headers, payload: { text: ' Abendrunde? ' } });
    expect(set.statusCode).toBe(200);
    expect(repo.setNote).toHaveBeenCalledWith(me.id, 'Abendrunde?');
    expect(set.json().note).toMatchObject({ id: noteId, like_count: 2 });

    const link = await server.inject({ method: 'PUT', url: '/v1/community/notes/me', headers, payload: { text: 'www.x.de' } });
    expect(link.statusCode).toBe(422);
    expect(link.json().error.code).toBe('NOTE_NOT_ALLOWED');
    expect((await server.inject({ method: 'PUT', url: '/v1/community/notes/me', headers, payload: { text: 'x'.repeat(61) } })).statusCode).toBe(400);
    expect(repo.setNote).toHaveBeenCalledTimes(1);

    const removed = await server.inject({ method: 'DELETE', url: '/v1/community/notes/me', headers });
    expect(removed.json()).toEqual({ deleted: true });
    await server.close();
  });

  it('maps the note rate limit and missing notes', async () => {
    const limited = repository({ setNote: vi.fn(async () => { throw Object.assign(new Error('limit'), { code: 'GRRLM' }); }) });
    const server = app(limited);
    expect((await server.inject({ method: 'PUT', url: '/v1/community/notes/me', headers, payload: { text: 'Hi' } })).statusCode).toBe(429);
    await server.close();

    const missing = repository({ setLike: vi.fn(async () => { throw Object.assign(new Error('gone'), { code: 'P0002' }); }) });
    const second = app(missing);
    const response = await second.inject({ method: 'PUT', url: `/v1/community/notes/${noteId}/like`, headers, payload: { liked: true } });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOTE_NOT_FOUND');
    await second.close();
  });

  it('pushes the first like only', async () => {
    const push = notifier();
    const repo = repository();
    const server = app(repo, push);
    const liked = await server.inject({ method: 'PUT', url: `/v1/community/notes/${noteId}/like`, headers, payload: { liked: true } });
    expect(liked.json()).toEqual({ liked: true });
    expect(push.notifyNoteLike).toHaveBeenCalledWith(me.id, friend);

    (repo.setLike as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ note_user_id: friend, changed: true, first_like: false });
    await server.inject({ method: 'PUT', url: `/v1/community/notes/${noteId}/like`, headers, payload: { liked: true } });
    await server.inject({ method: 'PUT', url: `/v1/community/notes/${noteId}/like`, headers, payload: { liked: false } });
    expect(push.notifyNoteLike).toHaveBeenCalledTimes(1);
    expect((await server.inject({ method: 'PUT', url: '/v1/community/notes/nope/like', headers, payload: { liked: true } })).statusCode).toBe(400);
    await server.close();
  });

  it('replies to a note and pushes the new message once', async () => {
    const push = notifier();
    const repo = repository();
    const server = app(repo, push);
    const payload = { client_message_id: 'client-note-000001', body: ' Bin dabei! ' };
    const first = await server.inject({ method: 'POST', url: `/v1/community/notes/${noteId}/reply`, headers, payload });
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({ conversation_id: '55555555-5555-4555-8555-555555555555', inserted: true });
    expect(repo.reply).toHaveBeenCalledWith(me.id, noteId, 'client-note-000001', 'Bin dabei!');
    expect(push.notifyNewMessage).toHaveBeenCalledWith('66666666-6666-4666-8666-666666666666');

    (repo.reply as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ conversation_id: 'c', message_id: 'm', inserted: false });
    expect((await server.inject({ method: 'POST', url: `/v1/community/notes/${noteId}/reply`, headers, payload })).statusCode).toBe(200);
    expect(push.notifyNewMessage).toHaveBeenCalledTimes(1);
    expect((await server.inject({ method: 'POST', url: `/v1/community/notes/${noteId}/reply`, headers, payload: { body: 'x' } })).statusCode).toBe(400);
    await server.close();
  });

  it('stays closed while the community is switched off', async () => {
    const server = buildApp({ authTokenVerifier: verify, communityEnabled: false, rateLimit: { disabled: true }, noteService: createNoteService(repository(), signAvatars) });
    expect((await server.inject({ method: 'GET', url: '/v1/community/notes', headers })).statusCode).not.toBe(200);
    await server.close();
  });
});
