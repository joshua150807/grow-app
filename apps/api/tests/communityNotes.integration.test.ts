import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import { createNoteRepository } from '../src/modules/community/noteRepository.js';
import { createNoteService } from '../src/modules/community/noteService.js';
import { createPushRepository } from '../src/modules/community/pushRepository.js';
import { createReportRepository } from '../src/modules/community/reportService.js';
import {
  createPool,
  createUser,
  inRole,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '33333333-3333-4333-8333-333333333333';
const admin = '44444444-4444-4444-8444-444444444444';
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const MIGRATION = new URL('../../../supabase/migrations/20261225120000_community_notes.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_notes.sql', import.meta.url);

describe('community notes (PostgreSQL)', () => {
  let pool: Pool;
  let notes: ReturnType<typeof createNoteService>;
  let conversations: ReturnType<typeof createConversationService>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    notes = createNoteService(createNoteRepository(pool), noAvatars);
    conversations = createConversationService(createConversationRepository(pool), noAvatars);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [[userA, 'alpha'], [userB, 'bravo'], [userC, 'charlie'], [admin, 'admin']] as const) await createUser(pool, id, name);
  });

  afterAll(async () => {
    if (!pool) return;
    try {
      await teardownCommunityDatabase(pool);
    } finally {
      await pool.end();
    }
  });

  async function befriend(first: string, second: string) {
    await pool.query('select public.community_send_friend_request($1, $2)', [first, second]);
    await pool.query('select public.community_send_friend_request($1, $2)', [second, first]);
  }

  let counter = 0;
  const clientId = () => {
    counter += 1;
    return `client-b7-${counter.toString().padStart(6, '0')}`;
  };

  it('shows a note to friends only and replaces the previous one', async () => {
    await befriend(userA, userB);
    const first = await notes.setMine(asUser(userA), { text: '  Abendrunde?\n Wer kommt  mit ' });
    expect(first.note).toMatchObject({ text: 'Abendrunde? Wer kommt mit', like_count: 0, likers: [], user: { id: userA, username: 'alpha' } });

    expect((await notes.list(asUser(userB))).notes).toEqual([
      expect.objectContaining({ id: first.note.id, text: 'Abendrunde? Wer kommt mit', liked_by_me: false }),
    ]);
    expect(await notes.list(asUser(userC))).toEqual({ mine: null, notes: [] });

    const second = await notes.setMine(asUser(userA), { text: 'Heute Ruhetag 😴' });
    const own = await notes.list(asUser(userA));
    expect(own.mine).toMatchObject({ id: second.note.id, text: 'Heute Ruhetag 😴' });
    expect(own.notes).toEqual([]);
    expect((await notes.list(asUser(userB))).notes.map((note) => note.text)).toEqual(['Heute Ruhetag 😴']);
    const count = await pool.query('select count(*)::int as n from public.community_notes where user_id = $1 and deleted_at is null', [userA]);
    expect(count.rows[0].n).toBe(1);
  });

  it('hides expired, deleted and blocked notes', async () => {
    await befriend(userA, userB);
    await befriend(userA, userC);
    const note = (await notes.setMine(asUser(userA), { text: 'Lauf um 18 Uhr' })).note;

    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [userC, userA]);
    expect((await notes.list(asUser(userC))).notes).toEqual([]);
    await expect(notes.like(asUser(userC), { id: note.id }, { liked: true })).rejects.toMatchObject({ code: 'NOTE_NOT_FOUND' });

    await pool.query("update public.community_notes set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour' where id = $1", [note.id]);
    expect((await notes.list(asUser(userB))).notes).toEqual([]);
    expect((await notes.list(asUser(userA))).mine).toBeNull();

    await notes.setMine(asUser(userA), { text: 'Neue Notiz' });
    expect(await notes.deleteMine(asUser(userA))).toEqual({ deleted: true });
    expect((await notes.list(asUser(userB))).notes).toEqual([]);
    expect(await notes.deleteMine(asUser(userA))).toEqual({ deleted: false });
  });

  it('rejects links, blocked words and too long notes', async () => {
    await expect(notes.setMine(asUser(userA), { text: 'Schau auf grow.app' })).rejects.toMatchObject({ code: 'NOTE_NOT_ALLOWED' });
    await expect(notes.setMine(asUser(userA), { text: 'x'.repeat(61) })).rejects.toBeTruthy();
    await expect(notes.setMine(asUser(userA), { text: '   ' })).rejects.toBeTruthy();
    // The database refuses bodies the backend would never send.
    await expect(pool.query('select public.community_set_note($1, $2)', [userA, 'y'.repeat(61)])).rejects.toMatchObject({ code: '22023' });
  });

  it('limits new notes to 10 per hour', async () => {
    for (let index = 0; index < 10; index += 1) await notes.setMine(asUser(userA), { text: `Notiz ${index}` });
    await expect(notes.setMine(asUser(userA), { text: 'Eine zu viel' })).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('likes a friend note once, shows likers only to the author', async () => {
    await befriend(userA, userB);
    await befriend(userA, userC);
    const note = (await notes.setMine(asUser(userA), { text: 'Wer läuft mit?' })).note;

    expect(await notes.like(asUser(userB), { id: note.id }, { liked: true })).toEqual({ liked: true, note_user_id: userA, first_like: true });
    expect(await notes.like(asUser(userB), { id: note.id }, { liked: false })).toMatchObject({ first_like: false });
    expect(await notes.like(asUser(userB), { id: note.id }, { liked: true })).toMatchObject({ first_like: false });
    await notes.like(asUser(userC), { id: note.id }, { liked: true });

    const own = (await notes.list(asUser(userA))).mine!;
    expect(own.like_count).toBe(2);
    expect(own.likers.map((liker) => liker.username).sort()).toEqual(['bravo', 'charlie']);
    const seen = (await notes.list(asUser(userB))).notes[0]!;
    expect(seen).toMatchObject({ liked_by_me: true });
    expect(seen).not.toHaveProperty('like_count');
    expect(seen).not.toHaveProperty('likers');

    await expect(notes.like(asUser(userA), { id: note.id }, { liked: true })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('replies in the direct chat with a quote of the note', async () => {
    await befriend(userA, userB);
    const note = (await notes.setMine(asUser(userA), { text: 'Abendrunde?' })).note;
    const client = clientId();
    const reply = await notes.reply(asUser(userB), { id: note.id }, { client_message_id: client, body: 'Bin dabei!' });
    expect(reply.inserted).toBe(true);

    const page = await conversations.listMessages(asUser(userA), { id: reply.conversation_id }, {});
    expect(page.messages[0]).toMatchObject({ kind: 'text', body: 'Bin dabei!', note: { user_id: userA, body: 'Abendrunde?' } });

    // Push context knows it is a note reply; the note text is kept after a new note.
    const push = await createPushRepository(pool).getMessageContext(reply.message_id);
    expect(push).toMatchObject({ kind: 'text', note_reply: true });
    await notes.setMine(asUser(userA), { text: 'Morgen früh?' });
    const again = await conversations.listMessages(asUser(userB), { id: reply.conversation_id }, {});
    expect(again.messages[0]).toMatchObject({ note: { body: 'Abendrunde?' } });

    // Retry with the same client id returns the same message, even after the note was replaced.
    const retry = await notes.reply(asUser(userB), { id: note.id }, { client_message_id: client, body: 'Bin dabei!' });
    expect(retry).toEqual({ ...reply, inserted: false });

    // Old note gone: new replies are refused; own notes cannot be answered.
    await expect(notes.reply(asUser(userB), { id: note.id }, { client_message_id: clientId(), body: 'Hi' }))
      .rejects.toMatchObject({ code: 'NOTE_NOT_FOUND' });
    const current = (await notes.list(asUser(userA))).mine!;
    await expect(notes.reply(asUser(userA), { id: current.id }, { client_message_id: clientId(), body: 'Hi' }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(notes.reply(asUser(userC), { id: current.id }, { client_message_id: clientId(), body: 'Hi' }))
      .rejects.toMatchObject({ code: 'NOTE_NOT_FOUND' });
  });

  it('reports a note and lets an admin remove it', async () => {
    await befriend(userA, userB);
    const note = (await notes.setMine(asUser(userA), { text: 'Fieser Spruch' })).note;
    expect(await notes.reportTarget(userA, note.id)).toBeNull();
    expect(await notes.reportTarget(userC, note.id)).toBeNull();
    const target = await notes.reportTarget(userB, note.id);
    expect(target).toEqual({ target_user_id: userA, snapshot: { note_body: 'Fieser Spruch', note_created_at: note.created_at } });

    const reports = createReportRepository(pool);
    const report = await reports.createSocialReport(userB, { target_type: 'note', target_id: note.id, reason: 'harassment' }, target!);
    expect(report.created).toBe(true);

    expect(await notes.removeAsAdmin(admin, note.id, 'Beleidigung')).toBe(true);
    expect(await notes.removeAsAdmin(admin, note.id, null)).toBe(true);
    expect((await notes.list(asUser(userB))).notes).toEqual([]);
    expect((await notes.list(asUser(userA))).mine).toBeNull();
    const row = await pool.query('select removed_by, removal_note from public.community_notes where id = $1', [note.id]);
    expect(row.rows[0]).toEqual({ removed_by: admin, removal_note: 'Beleidigung' });
  });

  it('keeps the note tables and functions closed to app clients', async () => {
    await notes.setMine(asUser(userA), { text: 'Privat' });
    for (const table of ['community_notes', 'community_note_likes', 'community_message_note_quotes']) {
      await expect(inRole(pool, 'authenticated', userA, (client) => client.query(`select * from public.${table}`)))
        .rejects.toMatchObject({ code: '42501' });
    }
    await expect(inRole(pool, 'authenticated', userA, (client) => client.query('select public.community_set_note($1, $2)', [userA, 'Hallo'])))
      .rejects.toMatchObject({ code: '42501' });
  });

  it('rolls back cleanly and can be applied again', async () => {
    await befriend(userA, userB);
    const note = (await notes.setMine(asUser(userA), { text: 'Abendrunde?' })).note;
    const reply = await notes.reply(asUser(userB), { id: note.id }, { client_message_id: clientId(), body: 'Ja!' });
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    try {
      const gone = await pool.query(`select to_regclass('public.community_notes') as notes,
        to_regclass('public.community_message_note_quotes') as quotes,
        (select body from public.messages where id = $1) as body`, [reply.message_id]);
      expect(gone.rows[0]).toEqual({ notes: null, quotes: null, body: 'Ja!' });
    } finally {
      await pool.query(await readFile(MIGRATION, 'utf8'));
    }
  });
});
