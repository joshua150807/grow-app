import { describe, expect, it, vi } from 'vitest';
import type { ConversationRepository, MessageRow } from '../src/modules/community/conversationRepository.js';
import { createConversationService, type SharedPostPreview } from '../src/modules/community/conversationService.js';
import { createPostShareService } from '../src/modules/social/postShareService.js';

const user = { id: '11111111-1111-4111-8111-111111111111', email: null, role: 'authenticated' };
const postId = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';
const friendId = '44444444-4444-4444-8444-444444444444';
const messageId = '55555555-5555-4555-8555-555555555555';

function conversations(overrides: Partial<ConversationRepository> = {}): ConversationRepository {
  const fn = () => vi.fn(async () => { throw new Error('unused'); });
  return {
    listConversations: fn(), getConversation: fn(), listMembers: fn(), countUnread: fn(), isActiveMember: vi.fn(async () => true),
    listMessages: fn(), getMessage: fn(), getOrCreateDirect: vi.fn(async () => conversationId), sendMessage: fn(),
    sendPostShare: vi.fn(async () => ({ message_id: messageId, inserted: true })),
    markRead: fn(), setMute: fn(), deleteMessage: fn(), createGroup: fn(), renameGroup: fn(), addGroupMembers: fn(),
    removeGroupMember: fn(), leaveConversation: fn(),
    changesCursor: vi.fn(async () => '2026-12-01 10:00:00+00'),
    ...overrides,
  } as ConversationRepository;
}

const visiblePost = { id: postId } as never;

describe('post shares (S7)', () => {
  it('sends one message per distinct target with stable client ids', async () => {
    const repo = conversations();
    const service = createPostShareService({ findVisiblePost: vi.fn(async () => visiblePost) }, repo, () => undefined);
    const result = await service.share(user, { id: postId }, {
      client_share_id: 'share-12345',
      body: ' schau mal ',
      targets: [{ conversation_id: conversationId }, { user_id: friendId }, { conversation_id: conversationId }],
    });
    expect(result.sent_count).toBe(2);
    expect(repo.getOrCreateDirect).toHaveBeenCalledWith(user.id, friendId);
    expect(repo.sendPostShare).toHaveBeenNthCalledWith(1, user.id, conversationId, { client_message_id: 'share-12345:0', post_id: postId, body: 'schau mal' });
    expect(repo.sendPostShare).toHaveBeenNthCalledWith(2, user.id, conversationId, { client_message_id: 'share-12345:1', post_id: postId, body: 'schau mal' });
  });

  it('refuses posts the sender may not see', async () => {
    const repo = conversations();
    const service = createPostShareService({ findVisiblePost: vi.fn(async () => null) }, repo, () => undefined);
    await expect(service.share(user, { id: postId }, { client_share_id: 'share-12345', targets: [{ conversation_id: conversationId }] }))
      .rejects.toMatchObject({ code: 'POST_NOT_FOUND' });
    expect(repo.sendPostShare).not.toHaveBeenCalled();
  });

  it('reports per-target failures and stops on account-level errors', async () => {
    const repo = conversations({
      sendPostShare: vi.fn()
        .mockRejectedValueOnce({ code: 'GRNFR' })
        .mockRejectedValueOnce({ code: 'GRSUS' }),
    });
    const service = createPostShareService({ findVisiblePost: vi.fn(async () => visiblePost) }, repo, () => undefined);
    const result = await service.share(user, { id: postId }, {
      client_share_id: 'share-12345',
      targets: [{ conversation_id: conversationId }, { user_id: friendId }, { user_id: postId }],
    });
    expect(result.results.map((item) => item.status)).toEqual(['failed', 'failed']);
    expect(result.results[1]!.error_code).toBe('COMMUNITY_SUSPENDED');
  });
});

describe('shared post previews in chats', () => {
  function row(overrides: Partial<MessageRow> = {}): MessageRow {
    return {
      id: messageId, conversation_id: conversationId, sender_id: friendId, sender_username: 'bravo', kind: 'post_share',
      body: null, video_id: null, video_title: null, video_thumbnail_url: null, video_available: false, post_id: postId,
      system_event: null, client_message_id: null, created_at: '2026-12-06 10:00:00+00', deleted: false, ...overrides,
    };
  }
  const preview: SharedPostPreview = {
    id: postId, author: { id: friendId, username: 'bravo', avatar_url: null }, caption: 'Hi', thumb_url: 'https://t', media_count: 2,
  };

  it('adds previews the viewer may see and marks the rest unavailable', async () => {
    const otherPost = '66666666-6666-4666-8666-666666666666';
    const repo = conversations({ listMessages: vi.fn(async () => [row(), row({ id: otherPost, post_id: otherPost }), row({ id: friendId, kind: 'text', post_id: null, body: 'x' })]) });
    const resolver = vi.fn(async () => new Map([[postId, preview]]));
    const service = createConversationService(repo, async () => new Map(), resolver);
    const page = await service.listMessages(user, { id: conversationId }, {});
    expect(resolver).toHaveBeenCalledWith(user.id, [postId, otherPost]);
    expect(page.messages[0]!.post).toEqual({ id: postId, available: true, preview });
    expect(page.messages[1]!.post).toEqual({ id: otherPost, available: false, preview: null });
    expect(page.messages[2]!.post).toBeNull();
  });

  it('keeps messages when the resolver fails and hides previews of deleted messages', async () => {
    const repo = conversations({ listMessages: vi.fn(async () => [row({ deleted: true }), row({ id: postId })]) });
    const failing = createConversationService(repo, async () => new Map(), vi.fn(async () => { throw new Error('down'); }));
    const page = await failing.listMessages(user, { id: conversationId }, {});
    expect(page.messages.map((message) => message.post?.available)).toEqual([false, false]);

    const resolver = vi.fn(async () => new Map([[postId, preview]]));
    const working = createConversationService(repo, async () => new Map(), resolver);
    const second = await working.listMessages(user, { id: conversationId }, {});
    expect(second.messages[0]!.post?.available).toBe(false);
    expect(second.messages[1]!.post?.available).toBe(true);
  });
});
