import { readFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConversationRepository } from '../src/modules/community/conversationRepository.js';
import { createConversationService } from '../src/modules/community/conversationService.js';
import { createPushRepository } from '../src/modules/community/pushRepository.js';
import { filterByNotifyLevel } from '../src/modules/community/communityNotifier.js';
import {
  createPool,
  createUser,
  resetCommunityData,
  setupSocialDatabase,
  teardownCommunityDatabase,
} from './helpers/communityTestDb.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const userC = '33333333-3333-4333-8333-333333333333';
const userD = '44444444-4444-4444-8444-444444444444';
const asUser = (id: string) => ({ id, email: null, role: 'authenticated' });
const noAvatars = async () => new Map<string, string>();
const MIGRATION = new URL('../../../supabase/migrations/20261220120000_community_message_edits_pins.sql', import.meta.url);
const ROLLBACK = new URL('../../../docs/community/rollback_community_message_edits_pins.sql', import.meta.url);
const SUCCESSION_MIGRATION = new URL('../../../supabase/migrations/20261220130000_community_admin_succession.sql', import.meta.url);
const SUCCESSION_ROLLBACK = new URL('../../../docs/community/rollback_community_admin_succession.sql', import.meta.url);

describe('community edit, forward, pin, admins and notify level (PostgreSQL)', () => {
  let pool: Pool;
  let conversations: ReturnType<typeof createConversationService>;

  beforeAll(async () => {
    pool = createPool();
    await setupSocialDatabase(pool);
    conversations = createConversationService(createConversationRepository(pool), noAvatars);
  });

  beforeEach(async () => {
    await resetCommunityData(pool);
    for (const [id, name] of [[userA, 'alpha'], [userB, 'bravo'], [userC, 'charlie'], [userD, 'delta']] as const) await createUser(pool, id, name);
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

  async function direct(first: string, second: string) {
    await befriend(first, second);
    const result = await pool.query('select public.community_get_or_create_direct($1, $2) as id', [first, second]);
    return String(result.rows[0].id);
  }

  async function group(owner: string, members: string[]) {
    for (const member of members) await befriend(owner, member);
    const result = await pool.query('select public.community_create_group($1, $2, $3) as id', [owner, 'Abendrunde', members]);
    return String(result.rows[0].id);
  }

  let counter = 0;
  const clientId = () => {
    counter += 1;
    return `client-b2b-${counter.toString().padStart(6, '0')}`;
  };

  async function send(userId: string, conversationId: string, body: string, replyToId?: string) {
    const result = await conversations.sendMessage(asUser(userId), { id: conversationId }, {
      client_message_id: clientId(),
      kind: 'text',
      body,
      ...(replyToId ? { reply_to_id: replyToId } : {}),
    });
    return result.message;
  }

  const edit = (userId: string, conversationId: string, messageId: string, body: string) => conversations.editMessage(asUser(userId), { id: conversationId, messageId }, { body });

  it('edits own text messages within 15 minutes and keeps earlier versions for reports only', async () => {
    const chat = await direct(userA, userB);
    const message = await send(userA, chat, 'Du bist so dumm');
    const changesBefore = (await conversations.listMessages(asUser(userB), { id: chat }, {})).changes_cursor!;

    const edited = await edit(userA, chat, message.id, 'Bis gleich!');
    expect(edited).toMatchObject({ body: 'Bis gleich!', edited: true, forwarded: false });

    // The other side gets the new text through the changes feed; the old text is never shown.
    const changes = await conversations.listChanges(asUser(userB), { id: chat }, { since: changesBefore });
    expect(changes.messages.map((item) => [item.id, item.body, item.edited])).toEqual([[message.id, 'Bis gleich!', true]]);
    expect(JSON.stringify(changes)).not.toContain('dumm');

    // A report keeps the earlier versions.
    await pool.query('select public.community_create_report($1, $2, $3, $4, $5)', [userB, 'message', message.id, 'harassment', null]);
    const report = await pool.query('select snapshot from public.content_reports where target_id = $1', [message.id]);
    expect(report.rows[0].snapshot.body).toBe('Bis gleich!');
    expect(report.rows[0].snapshot.previous_versions.map((item: { body: string }) => item.body)).toEqual(['Du bist so dumm']);

    // Same text again: nothing new stored.
    await edit(userA, chat, message.id, 'Bis gleich!');
    expect((await pool.query('select count(*)::int as count from public.community_message_edits')).rows[0].count).toBe(1);
  });

  it('refuses edits of other people, after 15 minutes, of non-text and recalled messages', async () => {
    const chat = await direct(userA, userB);
    const mine = await send(userA, chat, 'Hallo');
    await expect(edit(userB, chat, mine.id, 'Gekapert')).rejects.toMatchObject({ statusCode: 404 });

    await pool.query("update public.messages set created_at = now() - interval '16 minutes' where id = $1", [mine.id]);
    await expect(edit(userA, chat, mine.id, 'Zu spät')).rejects.toMatchObject({ statusCode: 403, code: 'EDIT_WINDOW_OVER' });

    const recalled = await send(userA, chat, 'Weg damit');
    await conversations.deleteMessage(asUser(userA), { id: chat, messageId: recalled.id });
    await expect(edit(userA, chat, recalled.id, 'Doch nicht')).rejects.toMatchObject({ statusCode: 400 });

    const fresh = await send(userA, chat, 'Neu');
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [userB, userA]);
    await expect(edit(userA, chat, fresh.id, 'Nach Block')).rejects.toMatchObject({ statusCode: 403, code: 'USER_BLOCKED' });
  });

  it('forwards to up to 5 chats, marks "Weitergeleitet" and reports refusals per chat', async () => {
    const source = await direct(userA, userB);
    const toC = await direct(userA, userC);
    const toD = await direct(userA, userD);
    await pool.query('insert into public.user_blocks (blocker_id, blocked_id) values ($1, $2)', [userD, userA]);
    const message = await send(userB, source, 'Morgen 7 Uhr Lauf?');

    const result = await conversations.forwardMessage(asUser(userA), { id: source, messageId: message.id }, {
      targets: [
        { conversation_id: toC, client_message_id: 'client-fw-000001' },
        { conversation_id: toD, client_message_id: 'client-fw-000002' },
      ],
    });
    expect(result.results).toEqual([
      expect.objectContaining({ conversation_id: toC, status: 'sent', inserted: true }),
      { conversation_id: toD, status: 'failed', error_code: 'USER_BLOCKED' },
    ]);

    const page = await conversations.listMessages(asUser(userC), { id: toC }, {});
    expect(page.messages[0]).toMatchObject({ body: 'Morgen 7 Uhr Lauf?', forwarded: true, sender: { id: userA } });

    // Replay with the same client id: stored once.
    const replay = await conversations.forwardMessage(asUser(userA), { id: source, messageId: message.id }, {
      targets: [{ conversation_id: toC, client_message_id: 'client-fw-000001' }],
    });
    expect(replay.results[0]).toMatchObject({ status: 'sent', inserted: false });
    expect((await conversations.listMessages(asUser(userC), { id: toC }, {})).messages).toHaveLength(1);
  });

  it('refuses forwarding of messages the caller cannot see or that cannot be forwarded', async () => {
    const source = await direct(userB, userC);
    const toA = await direct(userB, userA);
    const foreign = await send(userC, source, 'Privat');
    // userA is not in the source chat.
    await expect(conversations.forwardMessage(asUser(userA), { id: source, messageId: foreign.id }, {
      targets: [{ conversation_id: toA, client_message_id: 'client-fw-000010' }],
    })).rejects.toMatchObject({ statusCode: 404 });

    await conversations.deleteMessage(asUser(userC), { id: source, messageId: foreign.id });
    await expect(conversations.forwardMessage(asUser(userB), { id: source, messageId: foreign.id }, {
      targets: [{ conversation_id: toA, client_message_id: 'client-fw-000011' }],
    })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('pins up to 3 messages, drops the oldest and lets only admins pin in groups', async () => {
    const chat = await group(userA, [userB, userC]);
    const messages = [];
    for (const body of ['eins', 'zwei', 'drei', 'vier']) messages.push(await send(userB, chat, body));

    await expect(conversations.setPin(asUser(userB), { id: chat }, { message_id: messages[0]!.id }, true))
      .rejects.toMatchObject({ statusCode: 403, code: 'CONVERSATION_FORBIDDEN' });

    // The owner makes bravo an admin; bravo may pin now.
    const updated = await conversations.setMemberRole(asUser(userA), { id: chat, userId: userB }, { role: 'admin' });
    expect(updated.members.find((member) => member.id === userB)?.role).toBe('admin');
    await expect(conversations.setMemberRole(asUser(userB), { id: chat, userId: userC }, { role: 'admin' }))
      .rejects.toMatchObject({ statusCode: 403 });

    for (const message of messages) await conversations.setPin(asUser(userB), { id: chat }, { message_id: message.id }, true);
    const details = await conversations.getConversation(asUser(userC), { id: chat });
    expect(details.pinned_messages.map((pin) => pin.body)).toEqual(['vier', 'drei', 'zwei']);

    const system = await pool.query("select count(*)::int as count from public.messages where conversation_id = $1 and system_event->>'type' = 'message_pinned'", [chat]);
    expect(system.rows[0].count).toBe(4);

    // Unpin; a recalled message leaves the pin bar.
    const afterUnpin = await conversations.setPin(asUser(userB), { id: chat, messageId: messages[3]!.id }, undefined, false);
    expect(afterUnpin.pinned_messages.map((pin) => pin.body)).toEqual(['drei', 'zwei']);
    await conversations.deleteMessage(asUser(userB), { id: chat, messageId: messages[2]!.id });
    const changes = await conversations.listChanges(asUser(userC), { id: chat }, {});
    expect(changes.pinned_messages.map((pin) => pin.body)).toEqual(['zwei']);

    // Demoted admins cannot pin any more.
    await conversations.setMemberRole(asUser(userA), { id: chat, userId: userB }, { role: 'member' });
    await expect(conversations.setPin(asUser(userB), { id: chat }, { message_id: messages[0]!.id }, true))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('lets both people pin in direct chats but not in open requests', async () => {
    const chat = await direct(userA, userB);
    const message = await send(userA, chat, 'Merken!');
    const result = await conversations.setPin(asUser(userB), { id: chat }, { message_id: message.id }, true);
    expect(result.pinned_messages).toEqual([expect.objectContaining({ message_id: message.id, body: 'Merken!', sender: { id: userA, username: 'alpha' } })]);
    await expect(conversations.setPin(asUser(userC), { id: chat }, { message_id: message.id }, true)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('stores the notification level, keeps muted_until for old builds and filters pushes by mention', async () => {
    const chat = await group(userA, [userB, userC]);
    await pool.query("insert into public.push_tokens (user_id, token, platform) values ($1, 'ExponentPushToken[b]', 'ios'), ($2, 'ExponentPushToken[c]', 'ios')", [userB, userC]);

    expect(await conversations.setMute(asUser(userB), { id: chat }, { notify_level: 'mentions' })).toEqual({ muted_until: null, notify_level: 'mentions' });
    expect(await conversations.setMute(asUser(userC), { id: chat }, { notify_level: 'off' })).toEqual({ muted_until: 'infinity', notify_level: 'off' });
    expect((await conversations.getConversation(asUser(userB), { id: chat })).notify_level).toBe('mentions');
    const charlie = await conversations.getConversation(asUser(userC), { id: chat });
    expect(charlie).toMatchObject({ notify_level: 'off', muted: true });

    const push = createPushRepository(pool);
    const plain = await send(userA, chat, 'Wer kommt mit?');
    const recipients = await push.getMessageRecipients(chat, userA);
    expect(recipients.map((recipient) => [recipient.user_id, recipient.notify_level])).toEqual([[userB, 'mentions']]);
    const plainContext = await push.getMessageContext(plain.id);
    expect(filterByNotifyLevel(plainContext!, recipients)).toEqual([]);

    const mention = await send(userA, chat, 'Kommst du mit, @Bravo?');
    expect(filterByNotifyLevel((await push.getMessageContext(mention.id))!, recipients).map((recipient) => recipient.user_id)).toEqual([userB]);

    const own = await send(userB, chat, 'Ich laufe heute');
    const reply = await send(userA, chat, 'Stark!', own.id);
    expect(filterByNotifyLevel((await push.getMessageContext(reply.id))!, recipients).map((recipient) => recipient.user_id)).toEqual([userB]);

    // An old build's mute switch replaces the stored level.
    await conversations.setMute(asUser(userB), { id: chat }, { muted_until: null });
    expect((await conversations.getConversation(asUser(userB), { id: chat })).notify_level).toBe('all');

    await expect(conversations.setMute(asUser(userD), { id: chat }, { notify_level: 'all' })).rejects.toMatchObject({ statusCode: 404 });
  });

  async function rolesOf(conversationId: string) {
    const result = await pool.query(
      'select user_id, role from public.conversation_members where conversation_id = $1 and left_at is null order by user_id',
      [conversationId],
    );
    return Object.fromEntries(result.rows.map((row) => [row.user_id, row.role]));
  }

  it('hands the group to an admin before older members when the owner leaves', async () => {
    const chat = await group(userA, [userB, userC, userD]);
    // C and D joined at the same time as B; make D clearly the latest member.
    await pool.query(`update public.conversation_members set joined_at = joined_at + interval '1 hour' where conversation_id = $1 and user_id = $2`, [chat, userD]);
    await conversations.setMemberRole(asUser(userA), { id: chat, userId: userD }, { role: 'admin' });
    await conversations.leaveConversation(asUser(userA), { id: chat });
    expect(await rolesOf(chat)).toEqual({ [userB]: 'member', [userC]: 'member', [userD]: 'owner' });
    const event = await pool.query(`select system_event from public.messages where conversation_id = $1 and kind = 'system' and system_event->>'type' = 'member_left'`, [chat]);
    expect(event.rows[0].system_event).toMatchObject({ new_owner_id: userD, new_owner_username: 'delta' });
  });

  it('keeps the longest-standing member as owner when there is no admin', async () => {
    const chat = await group(userA, [userB, userC]);
    await pool.query(`update public.conversation_members set joined_at = joined_at + interval '1 hour' where conversation_id = $1 and user_id = $2`, [chat, userB]);
    await conversations.leaveConversation(asUser(userA), { id: chat });
    expect(await rolesOf(chat)).toEqual({ [userB]: 'member', [userC]: 'owner' });
  });

  it('hands the group to an admin when the owner deletes their account', async () => {
    const chat = await group(userA, [userB, userC]);
    await pool.query(`update public.conversation_members set joined_at = joined_at + interval '1 hour' where conversation_id = $1 and user_id = $2`, [chat, userC]);
    await conversations.setMemberRole(asUser(userA), { id: chat, userId: userC }, { role: 'admin' });
    await pool.query('delete from auth.users where id = $1', [userA]);
    expect(await rolesOf(chat)).toEqual({ [userB]: 'member', [userC]: 'owner' });
  });

  it('rolls back admin succession to the old order and can be applied again', async () => {
    const chat = await group(userA, [userB, userC]);
    await pool.query(`update public.conversation_members set joined_at = joined_at + interval '1 hour' where conversation_id = $1 and user_id = $2`, [chat, userC]);
    await conversations.setMemberRole(asUser(userA), { id: chat, userId: userC }, { role: 'admin' });
    await pool.query(await readFile(SUCCESSION_ROLLBACK, 'utf8'));
    try {
      await conversations.leaveConversation(asUser(userA), { id: chat });
      expect(await rolesOf(chat)).toEqual({ [userB]: 'owner', [userC]: 'admin' });
    } finally {
      await pool.query(await readFile(SUCCESSION_MIGRATION, 'utf8'));
    }
  });

  it('rolls back cleanly and can be applied again', async () => {
    const chat = await group(userA, [userB]);
    await conversations.setMemberRole(asUser(userA), { id: chat, userId: userB }, { role: 'admin' });
    await pool.query(await readFile(ROLLBACK, 'utf8'));
    const gone = await pool.query(`select to_regclass('public.community_pinned_messages') as pins,
      to_regclass('public.community_message_edits') as edits, to_regclass('public.community_member_preferences') as prefs`);
    expect(gone.rows[0]).toEqual({ pins: null, edits: null, prefs: null });
    const roles = await pool.query('select role from public.conversation_members where conversation_id = $1 order by role', [chat]);
    expect(roles.rows.map((row) => row.role)).toEqual(['member', 'owner']);
    await pool.query(await readFile(MIGRATION, 'utf8'));
  });
});
