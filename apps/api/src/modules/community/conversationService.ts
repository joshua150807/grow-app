import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from './avatarUrls.js';
import { mapCommunityDbError, throwCommunityDbError, type CommunityErrorContext } from './communityErrors.js';
import {
  createConversationRepository,
  type ConversationRepository,
  type ConversationRow,
  type MemberRole,
  type MemberRow,
  type MessageKind,
  type MessageRow,
  type PinnedRow,
} from './conversationRepository.js';
import {
  addGroupMembersSchema,
  conversationParamsSchema,
  createGroupSchema,
  memberParamsSchema,
  renameGroupSchema,
  createDirectConversationSchema,
  listConversationsQuerySchema,
  changesQuerySchema,
  listMessagesQuerySchema,
  markReadSchema,
  messageParamsSchema,
  membershipSchema,
  sendMessageSchema,
  gifQuerySchema,
  editMessageSchema,
  forwardSchema,
  pinSchema,
  memberRoleSchema,
  chatStateSchema,
  type NotifyLevel,
} from './conversationSchemas.js';
import { decodeOptionalCursor, encodeCursor } from './cursor.js';
import { voiceFallbackText, type ChatVoiceView } from './chatVoice.js';
import { createGiphyProvider, type GifPage, type GifProvider } from './gifProvider.js';
import { config } from '../../config/index.js';
import {
  createChatMediaFiles,
  imageFallbackText,
  imageKeys,
  toImageViews,
  type ChatImageView,
  type ChatMediaFiles,
} from './chatImages.js';

export type ConversationSummary = {
  id: string;
  type: 'direct' | 'group';
  title: string | null;
  peer: { id: string; username: string; avatar_url: string | null } | null;
  member_count: number;
  last_message: {
    id: string;
    kind: MessageKind;
    body_preview: string | null;
    sender_id: string | null;
    created_at: string;
    deleted: boolean;
    system_event: Record<string, unknown> | null;
  } | null;
  unread_count: number;
  muted: boolean;
  muted_until: string | null;
  /** B2b (additive): all · mentions · off. "off" is also muted for old builds. */
  notify_level: NotifyLevel;
  my_role: MemberRole;
  can_send: boolean;
  created_at: string;
  /**
   * S18b message request: null for ordinary chats. The sender never learns about a decline,
   * so a declined request still reads "pending" for them.
   */
  request: {
    status: 'pending' | 'accepted';
    from_me: boolean;
    /** B8 (additive, own open requests only): text messages still possible until accepted. */
    remaining?: number;
    /** B8 (additive, own open requests only): the recipient no longer accepts messages. */
    closed?: boolean;
  } | null;
  /** Groups only: picture (signed URL) and description set by the group admin. */
  group_avatar_url?: string | null;
  description?: string | null;
  /** B3 (additive): own chat list state. */
  pinned: boolean;
  archived: boolean;
};

/** B3: the "Archivierte Chats" row (first page of view=main only). */
export type ArchiveView = { count: number; unread_chats: number };

export const MESSAGE_REQUESTS_LIMIT = 100;

export type PinnedMessageView = {
  message_id: string;
  pinned_at: string;
  sender: { id: string; username: string | null } | null;
  kind: MessageKind;
  body: string | null;
};

export type ConversationDetails = ConversationSummary & {
  members: Array<{ id: string; username: string; avatar_url: string | null; role: MemberRole; joined_at: string }>;
  /** B2b (additive): up to 3 pinned messages, newest pin first. */
  pinned_messages: PinnedMessageView[];
};

export type ForwardResult = {
  conversation_id: string;
  status: 'sent' | 'failed';
  message_id?: string;
  /** Set when inserted (push) and not an idempotent replay. */
  inserted?: boolean;
  error_code?: string;
};

export type MessageView = {
  id: string;
  conversation_id: string;
  sender: { id: string; username: string | null } | null;
  kind: MessageKind;
  body: string | null;
  video: { id: string | null; title: string | null; thumbnail_url: string | null; available: boolean } | null;
  /** Shared post (S7). preview is null when the post is gone or the viewer may not see it. */
  post: { id: string | null; available: boolean; preview: SharedPostPreview | null } | null;
  /** Story reply (S18a). preview is null when the story is gone or the viewer may not see it. */
  story: { id: string | null; available: boolean; preview: SharedStoryPreviewView | null } | null;
  system_event: Record<string, unknown> | null;
  client_message_id: string | null;
  created_at: string;
  cursor: string;
  deleted: boolean;
  /** B2a (additive): quoted message, reaction summary. */
  reply_to: {
    id: string;
    sender: { id: string; username: string | null } | null;
    kind: MessageKind;
    body: string | null;
    deleted: boolean;
    available: boolean;
  } | null;
  reactions: Array<{ emoji: string; count: number; mine: boolean }>;
  /** B2b (additive) */
  edited: boolean;
  forwarded: boolean;
  /**
   * B4 (additive): photos of an image message and its caption. body carries the caption or
   * "📷 Foto" so old builds (which read unknown kinds as text) still show something.
   */
  images: ChatImageView[];
  caption: string | null;
  /** B5 (additive): recording of a voice message; body carries "🎤 Sprachnachricht (0:12)". */
  voice: ChatVoiceView | null;
  /** B6 (additive): GIPHY GIF or sticker; body carries "GIF" / "Sticker". */
  gif: ChatGifView | null;
  /** B7 (additive): the note this text message replies to (text as it was then). */
  note: { user_id: string; body: string } | null;
};

export type SharedPostPreview = {
  id: string;
  author: { id: string; username: string; avatar_url: string | null };
  caption: string;
  thumb_url: string | null;
  media_count: number;
};

export type SharedStoryPreviewView = {
  id: string;
  author_id: string;
  media_kind: 'image' | 'video';
  thumb_url: string | null;
  is_active: boolean;
};

/** Resolves previews of replied-to stories for one viewer; missing ids mean "not visible". */
export type SharedStoryPreviewResolver = (viewerId: string, storyIds: string[]) => Promise<Map<string, SharedStoryPreviewView>>;

/** Resolves previews of shared posts for one viewer; missing ids mean "not visible". */
export type SharedPostPreviewResolver = (viewerId: string, postIds: string[]) => Promise<Map<string, SharedPostPreview>>;

export type ConversationService = {
  listConversations(user: AuthUser, query: unknown): Promise<{ conversations: ConversationSummary[]; next_cursor: string | null; archive?: ArchiveView }>;
  /** B3: pin / archive a chat in one's own list. */
  setChatState(user: AuthUser, params: unknown, body: unknown): Promise<{ pinned: boolean; archived: boolean }>;
  getUnreadCount(user: AuthUser): Promise<number>;
  listRequests(user: AuthUser): Promise<{ conversations: ConversationSummary[]; count: number }>;
  respondRequest(user: AuthUser, params: unknown, accept: boolean): Promise<ConversationDetails | null>;
  getOrCreateDirect(user: AuthUser, body: unknown): Promise<ConversationDetails>;
  getConversation(user: AuthUser, params: unknown): Promise<ConversationDetails>;
  listMessages(user: AuthUser, params: unknown, query: unknown): Promise<{ messages: MessageView[]; next_cursor: string | null; changes_cursor?: string }>;
  /** B2a: messages changed since a changes cursor (recalled, reactions). */
  listChanges(user: AuthUser, params: unknown, query: unknown): Promise<{ messages: MessageView[]; changes_cursor: string; has_more: boolean; pinned_messages: PinnedMessageView[] }>;
  sendMessage(user: AuthUser, params: unknown, body: unknown): Promise<{ message: MessageView; inserted: boolean }>;
  markRead(user: AuthUser, params: unknown, body: unknown): Promise<void>;
  setMute(user: AuthUser, params: unknown, body: unknown): Promise<{ muted_until: string | null; notify_level: NotifyLevel }>;
  /** B2b */
  editMessage(user: AuthUser, params: unknown, body: unknown): Promise<MessageView>;
  forwardMessage(user: AuthUser, params: unknown, body: unknown): Promise<{ results: ForwardResult[] }>;
  setPin(user: AuthUser, params: unknown, body: unknown, pinned: boolean): Promise<{ pinned_messages: PinnedMessageView[] }>;
  setMemberRole(user: AuthUser, params: unknown, body: unknown): Promise<ConversationDetails>;
  deleteMessage(user: AuthUser, params: unknown): Promise<void>;
  /** B5: the caller played a voice message ("angehört"). */
  markVoicePlayed(user: AuthUser, params: unknown): Promise<{ changed: boolean }>;
  /** B6: whether GIFs are set up (GIPHY key present). */
  gifsEnabled(): boolean;
  /** B6: GIF picker: trending without q, search with q (fixed content rating). */
  listGifs(user: AuthUser, query: unknown): Promise<GifPage>;
  createGroup(user: AuthUser, body: unknown): Promise<ConversationDetails>;
  renameGroup(user: AuthUser, params: unknown, body: unknown): Promise<ConversationDetails>;
  addGroupMembers(user: AuthUser, params: unknown, body: unknown): Promise<ConversationDetails>;
  removeGroupMember(user: AuthUser, params: unknown): Promise<void>;
  leaveConversation(user: AuthUser, params: unknown): Promise<void>;
};

export const UNREAD_CONVERSATION_CAP = 99;
const FORWARDABLE_KINDS = new Set<MessageKind>(['text', 'video_share', 'post_share', 'image', 'voice', 'gif']);

export type ChatGifView = {
  id: string;
  type: 'gif' | 'sticker';
  title: string | null;
  url: string;
  preview_url: string;
  large_url: string;
  width: number;
  height: number;
};
export const CHANGES_PAGE_SIZE = 100;
export const UNREAD_TOTAL_CAP = 999;

const CONVERSATION_NOT_FOUND: CommunityErrorContext = {
  notFound: { code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found.' },
};
const MESSAGE_NOT_FOUND: CommunityErrorContext = {
  notFound: { code: 'MESSAGE_NOT_FOUND', message: 'Message not found.' },
};
const GROUP_INVITE_CONTEXT: CommunityErrorContext = {
  notFound: { code: 'USER_NOT_FOUND', message: 'User not found.' },
};
const GROUP_CHANGE_CONTEXT: CommunityErrorContext = {
  notFound: { code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found.' },
};
const SEND_CONTEXT: CommunityErrorContext = {
  ...CONVERSATION_NOT_FOUND,
  conflict: { code: 'MESSAGE_CONFLICT', message: 'This client message id was already used.' },
};

function conversationNotFound() {
  return new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
}

function isMuted(mutedUntil: string | null): boolean {
  if (!mutedUntil) return false;
  if (mutedUntil === 'infinity') return true;
  const time = Date.parse(mutedUntil);
  return Number.isFinite(time) && time > Date.now();
}

/** Muted (also by an old build) wins; otherwise the stored level, default "all". */
export function effectiveNotifyLevel(mutedUntil: string | null, stored: NotifyLevel | null | undefined): NotifyLevel {
  if (isMuted(mutedUntil)) return 'off';
  return stored === 'mentions' ? 'mentions' : 'all';
}

export function toPinnedView(row: PinnedRow): PinnedMessageView {
  if (row.kind === 'image' && !row.body) row = { ...row, body: imageFallbackText(1) };
  if (row.kind === 'voice') row = { ...row, body: voiceFallbackText() };
  return {
    message_id: row.message_id,
    pinned_at: row.pinned_at,
    sender: row.sender_id ? { id: row.sender_id, username: row.sender_username } : null,
    kind: row.kind,
    body: row.body,
  };
}

export function toMessageView(row: MessageRow): MessageView {
  return {
    id: row.id,
    conversation_id: row.conversation_id,
    sender: row.sender_id ? { id: row.sender_id, username: row.sender_username } : null,
    kind: row.kind,
    body: row.deleted ? null
      : row.kind === 'image' ? row.body ?? imageFallbackText(row.images?.length)
        : row.kind === 'voice' ? voiceFallbackText(row.voice?.duration_ms)
          : row.body,
    video: row.kind === 'video_share'
      ? {
        id: row.video_id,
        title: row.video_available ? row.video_title : null,
        thumbnail_url: row.video_available ? row.video_thumbnail_url : null,
        available: Boolean(row.video_available) && !row.deleted,
      }
      : null,
    post: row.kind === 'post_share' ? { id: row.post_id, available: false, preview: null } : null,
    story: row.kind === 'story_reply' ? { id: row.story_id ?? null, available: false, preview: null } : null,
    system_event: row.system_event,
    client_message_id: row.client_message_id,
    created_at: row.created_at,
    cursor: encodeCursor({ t: row.created_at, id: row.id }),
    deleted: row.deleted,
    reply_to: row.reply_to
      ? {
        id: row.reply_to.id,
        sender: row.reply_to.sender_id ? { id: row.reply_to.sender_id, username: row.reply_to.sender_username } : null,
        kind: row.reply_to.kind,
        body: row.reply_to.available && !row.reply_to.deleted
          ? (row.reply_to.kind === 'voice' ? voiceFallbackText() : row.reply_to.body ?? (row.reply_to.kind === 'image' ? imageFallbackText(1) : null))
          : null,
        deleted: row.reply_to.deleted,
        available: row.reply_to.available,
      }
      : null,
    reactions: row.deleted ? [] : (row.reactions ?? []),
    edited: !row.deleted && Boolean(row.edited),
    forwarded: Boolean(row.forwarded),
    images: [],
    caption: row.kind === 'image' && !row.deleted ? row.body : null,
    voice: null,
    gif: row.kind === 'gif' && !row.deleted && row.gif
      ? {
        id: row.gif.gif_id,
        type: row.gif.media_type === 'sticker' ? 'sticker' : 'gif',
        title: row.gif.title,
        url: row.gif.url,
        preview_url: row.gif.preview_url,
        large_url: row.gif.large_url,
        width: row.gif.width,
        height: row.gif.height,
      }
      : null,
    note: !row.deleted && row.note ? { user_id: row.note.user_id, body: row.note.body } : null,
  };
}

async function guard<T>(operation: () => Promise<T>, context?: CommunityErrorContext): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throwCommunityDbError(error, context);
  }
}

export function createConversationService(
  repository: ConversationRepository = createConversationRepository(),
  signAvatars: AvatarUrlSigner = createAvatarUrlSigner(),
  resolvePostPreviews: SharedPostPreviewResolver | null = null,
  resolveStoryPreviews: SharedStoryPreviewResolver | null = null,
  mediaFiles: ChatMediaFiles | null | undefined = undefined,
  gifProvider: GifProvider | null | undefined = undefined,
): ConversationService {
  // B6: GIPHY; tests pass their own provider.
  let gifs: GifProvider | null | undefined = gifProvider;
  const getGifs = () => (gifs === undefined
    ? (gifs = createGiphyProvider({ apiKey: config.GIPHY_API_KEY, rating: config.GIPHY_RATING }))
    : gifs);
  // B4: photo URLs and recall clean-up; tests pass null (no storage).
  let media: ChatMediaFiles | null | undefined = mediaFiles;
  const getMedia = () => (media === undefined ? (media = createChatMediaFiles()) : media);

  /** Message rows → views with signed photo URLs (15 minutes). Signing failures hide the photos. */
  async function toViews(rows: MessageRow[], viewerId: string | null = null): Promise<MessageView[]> {
    const views = rows.map(toMessageView);
    const keys = imageKeys(rows.map((row) => (row.deleted ? null : row.images)));
    // B5: recordings that still exist get a link too.
    for (const row of rows) {
      if (row.kind === 'voice' && !row.deleted && row.voice?.status === 'ready' && row.voice.file_key) keys.push(row.voice.file_key);
    }
    let urls = new Map<string, string>();
    if (keys.length > 0) {
      try {
        urls = (await getMedia()?.sign(keys)) ?? urls;
      } catch {
        urls = new Map();
      }
    }
    rows.forEach((row, index) => {
      if (row.kind === 'image' && !row.deleted) views[index]!.images = toImageViews(row.images, urls);
      if (row.kind === 'voice' && !row.deleted && row.voice) {
        const own = Boolean(viewerId) && row.sender_id === viewerId;
        views[index]!.voice = {
          id: row.voice.upload_id,
          url: row.voice.status === 'ready' && row.voice.file_key ? urls.get(row.voice.file_key) ?? null : null,
          duration_ms: row.voice.duration_ms,
          waveform: Array.isArray(row.voice.waveform) ? row.voice.waveform : [],
          played: own ? Boolean(row.voice.played_by_peer) : Boolean(row.voice.played_by_me),
        };
      }
    });
    return views;
  }

  /** Fills in story previews for replies; failures leave them "not available". */
  async function withStoryPreviews(viewerId: string, messages: MessageView[]): Promise<MessageView[]> {
    const ids = [...new Set(messages
      .filter((message) => message.story?.id && !message.deleted)
      .map((message) => message.story!.id as string))];
    if (ids.length === 0 || !resolveStoryPreviews) return messages;
    let previews: Map<string, SharedStoryPreviewView>;
    try {
      previews = await resolveStoryPreviews(viewerId, ids);
    } catch {
      return messages;
    }
    return messages.map((message) => {
      const preview = message.story?.id && !message.deleted ? previews.get(message.story.id) ?? null : null;
      return preview ? { ...message, story: { id: message.story!.id, available: true, preview } } : message;
    });
  }

  /** Fills in shared-post previews the viewer may see; failures leave them "not available". */
  async function withPostPreviews(viewerId: string, messages: MessageView[]): Promise<MessageView[]> {
    const ids = [...new Set(messages
      .filter((message) => message.post?.id && !message.deleted)
      .map((message) => message.post!.id as string))];
    if (ids.length === 0 || !resolvePostPreviews) return messages;
    let previews: Map<string, SharedPostPreview>;
    try {
      previews = await resolvePostPreviews(viewerId, ids);
    } catch {
      return messages;
    }
    return messages.map((message) => {
      const preview = message.post?.id && !message.deleted ? previews.get(message.post.id) ?? null : null;
      return preview ? { ...message, post: { id: message.post!.id, available: true, preview } } : message;
    });
  }

  function toRequest(row: ConversationRow, viewerId: string): ConversationSummary['request'] {
    if (!row.request_status || !row.request_from) return null;
    const fromMe = row.request_from === viewerId;
    if (row.request_status === 'accepted') return { status: 'accepted', from_me: fromMe };
    if (!fromMe) return { status: 'pending', from_me: false };
    return { status: 'pending', from_me: true, remaining: row.request_remaining ?? 0, closed: row.request_closed === true };
  }

  function toSummary(row: ConversationRow, avatars: Map<string, string>, viewerId: string): ConversationSummary {
    const last = row.last_message;
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      peer: row.peer_id && row.peer_username
        ? {
          id: row.peer_id,
          username: row.peer_username,
          avatar_url: row.peer_avatar_path ? avatars.get(row.peer_avatar_path) ?? null : null,
        }
        : null,
      member_count: row.member_count,
      last_message: last
        ? {
          id: last.id,
          kind: last.kind,
          body_preview: last.deleted ? null
            : last.kind === 'image' ? last.body ?? imageFallbackText(last.image_count)
              : last.kind === 'voice' ? voiceFallbackText(last.voice_duration_ms)
                : last.body,
          sender_id: last.sender_id,
          created_at: last.created_at,
          deleted: last.deleted,
          system_event: last.system_event,
        }
        : null,
      unread_count: Math.min(row.unread_count, UNREAD_CONVERSATION_CAP),
      muted: isMuted(row.muted_until),
      muted_until: row.muted_until,
      notify_level: effectiveNotifyLevel(row.muted_until, row.notify_level),
      my_role: row.my_role,
      can_send: row.can_send,
      created_at: row.created_at,
      request: toRequest(row, viewerId),
      pinned: Boolean(row.pinned_at),
      archived: row.archived === true,
      ...(row.type === 'group'
        ? {
          group_avatar_url: row.group_avatar_path ? avatars.get(row.group_avatar_path) ?? null : null,
          description: row.group_description ?? null,
        }
        : {}),
    };
  }

  async function details(userId: string, conversationId: string): Promise<ConversationDetails> {
    const row = await repository.getConversation(userId, conversationId);
    if (!row) throw conversationNotFound();
    const [members, pins]: [MemberRow[], PinnedRow[]] = await Promise.all([
      repository.listMembers(conversationId),
      repository.listPins(userId, conversationId),
    ]);
    const avatars = await signAvatars([row.peer_avatar_path, row.group_avatar_path, ...members.map((member) => member.avatar_path)]);
    return {
      ...toSummary(row, avatars, userId),
      members: members.map((member) => ({
        id: member.id,
        username: member.username,
        avatar_url: member.avatar_path ? avatars.get(member.avatar_path) ?? null : null,
        role: member.role,
        joined_at: member.joined_at,
      })),
      pinned_messages: pins.map(toPinnedView),
    };
  }

  async function requireMember(userId: string, conversationId: string) {
    if (!(await repository.isActiveMember(userId, conversationId))) throw conversationNotFound();
  }

  return {
    async listConversations(user, query) {
      const input = listConversationsQuerySchema.parse(query ?? {});
      const cursor = decodeOptionalCursor(input.cursor);
      // B3: view=main puts the pinned chats on top of the first page; the cursor only walks
      // the rest, so pinned chats never show up twice.
      const firstMainPage = input.view === 'main' && !cursor;
      const [rows, pinned, archive] = await Promise.all([
        repository.listConversations(user.id, cursor, input.limit + 1, input.view),
        firstMainPage ? repository.listPinnedConversations(user.id) : Promise.resolve([] as ConversationRow[]),
        firstMainPage ? repository.archiveSummary(user.id) : Promise.resolve(null),
      ]);
      const page = rows.slice(0, input.limit);
      const listed = [...pinned, ...page];
      const avatars = await signAvatars(listed.flatMap((row) => [row.peer_avatar_path, row.group_avatar_path]));
      const last = page[page.length - 1];
      return {
        conversations: listed.map((row) => toSummary(row, avatars, user.id)),
        next_cursor: rows.length > input.limit && last ? encodeCursor({ t: last.sort_at, id: last.id }) : null,
        ...(archive ? { archive: { count: archive.count, unread_chats: archive.unread } } : {}),
      };
    },

    async getUnreadCount(user) {
      return Math.min(await repository.countUnread(user.id), UNREAD_TOTAL_CAP);
    },

    async listRequests(user) {
      const [rows, count] = await Promise.all([
        repository.listRequests(user.id, MESSAGE_REQUESTS_LIMIT),
        repository.countRequests(user.id),
      ]);
      const avatars = await signAvatars(rows.flatMap((row) => [row.peer_avatar_path, row.group_avatar_path]));
      return { conversations: rows.map((row) => toSummary(row, avatars, user.id)), count };
    },

    async respondRequest(user, params, accept) {
      const { id } = conversationParamsSchema.parse(params);
      await guard(() => repository.respondRequest(user.id, id, accept), {
        notFound: { code: 'MESSAGE_REQUEST_NOT_FOUND', message: 'Message request not found.' },
      });
      return accept ? details(user.id, id) : null;
    },

    async getOrCreateDirect(user, body) {
      const input = createDirectConversationSchema.parse(body);
      // B8: friends get their chat; everybody else an ordinary chat or a message request,
      // depending on the recipient's "Wer darf mir schreiben" (checked in the database).
      const conversationId = await guard(() => repository.openMessageRequest(user.id, input.user_id), {
        notFound: { code: 'USER_NOT_FOUND', message: 'User not found.' },
      });
      return details(user.id, conversationId);
    },

    async getConversation(user, params) {
      const { id } = conversationParamsSchema.parse(params);
      return details(user.id, id);
    },

    async listMessages(user, params, query) {
      const { id } = conversationParamsSchema.parse(params);
      const input = listMessagesQuerySchema.parse(query ?? {});
      const before = decodeOptionalCursor(input.before);
      const after = decodeOptionalCursor(input.after);
      await requireMember(user.id, id);

      const direction = after ? 'after' : before ? 'before' : 'latest';
      // B2a: taken before the page, so no change between the two can be missed.
      const changesCursor = direction === 'latest' ? await repository.changesCursor() : null;
      const rows = await repository.listMessages(user.id, id, { direction, cursor: after ?? before }, input.limit + 1);
      const page = await withStoryPreviews(user.id, await withPostPreviews(user.id, await toViews(rows.slice(0, input.limit), user.id)));
      const edge = page[page.length - 1];
      return {
        messages: page,
        next_cursor: rows.length > input.limit && edge ? edge.cursor : null,
        ...(changesCursor ? { changes_cursor: changesCursor } : {}),
      };
    },

    async listChanges(user, params, query) {
      const { id } = conversationParamsSchema.parse(params);
      const input = changesQuerySchema.parse(query ?? {});
      await requireMember(user.id, id);
      if (!input.since) {
        const [cursor, pins] = await Promise.all([repository.changesCursor(), repository.listPins(user.id, id)]);
        return { messages: [], changes_cursor: cursor, has_more: false, pinned_messages: pins.map(toPinnedView) };
      }
      const rows = await repository.listChanges(user.id, id, input.since, CHANGES_PAGE_SIZE + 1);
      const page = rows.slice(0, CHANGES_PAGE_SIZE);
      const messages = await withStoryPreviews(user.id, await withPostPreviews(user.id, await toViews(page, user.id)));
      // B2b: pins change together with updated_at; the app replaces its pin bar with this.
      const pins = await repository.listPins(user.id, id);
      return {
        messages,
        changes_cursor: page[page.length - 1]?.updated_at ?? input.since,
        has_more: rows.length > CHANGES_PAGE_SIZE,
        pinned_messages: pins.map(toPinnedView),
      };
    },

    async sendMessage(user, params, body) {
      const { id } = conversationParamsSchema.parse(params);
      const input = sendMessageSchema.parse(body);
      let result;
      if (input.kind === 'gif') {
        // The backend loads the item itself (fixed rating); the app only names the GIPHY id.
        const provider = getGifs();
        if (!provider?.enabled) throw new AppError(503, 'GIF_UNAVAILABLE', 'GIFs are not available right now.');
        const gif = await provider.get(input.gif_id);
        result = await guard(() => repository.sendGif(user.id, id, input.client_message_id, gif), SEND_CONTEXT);
      } else {
        result = await guard(() => repository.sendMessage(user.id, id, input), SEND_CONTEXT);
      }
      const row = await repository.getMessage(user.id, result.message_id);
      if (!row) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
      const [message] = await withStoryPreviews(user.id, await withPostPreviews(user.id, await toViews([row], user.id)));
      return { message: message!, inserted: result.inserted };
    },

    async markRead(user, params, body) {
      const { id } = conversationParamsSchema.parse(params);
      const input = markReadSchema.parse(body);
      await guard(() => repository.markRead(user.id, id, input.message_id), MESSAGE_NOT_FOUND);
    },

    async setMute(user, params, body) {
      const { id } = conversationParamsSchema.parse(params);
      const input = membershipSchema.parse(body);
      if ('notify_level' in input) {
        // B2b: Alle · Erwähnungen · Aus.
        if (!(await repository.setNotifyLevel(user.id, id, input.notify_level))) throw conversationNotFound();
        return { muted_until: input.notify_level === 'off' ? 'infinity' : null, notify_level: input.notify_level };
      }
      const mutedUntil = input.muted_until === 'forever' ? 'infinity' : input.muted_until;
      await guard(() => repository.setMute(user.id, id, mutedUntil), CONVERSATION_NOT_FOUND);
      return { muted_until: mutedUntil, notify_level: effectiveNotifyLevel(mutedUntil, null) };
    },

    async setChatState(user, params, body) {
      const { id } = conversationParamsSchema.parse(params);
      const input = chatStateSchema.parse(body);
      return guard(() => repository.setChatState(user.id, id, input), CONVERSATION_NOT_FOUND);
    },

    async editMessage(user, params, body) {
      const { id, messageId } = messageParamsSchema.parse(params);
      const input = editMessageSchema.parse(body);
      await guard(() => repository.editMessage(user.id, id, messageId, input.body), MESSAGE_NOT_FOUND);
      const row = await repository.getMessage(user.id, messageId);
      if (!row || row.conversation_id !== id) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
      return (await toViews([row], user.id))[0]!;
    },

    async forwardMessage(user, params, body) {
      const { id, messageId } = messageParamsSchema.parse(params);
      const input = forwardSchema.parse(body);
      await requireMember(user.id, id);
      const source = await repository.getMessage(user.id, messageId);
      if (!source || source.conversation_id !== id) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
      if (source.deleted || !FORWARDABLE_KINDS.has(source.kind)) {
        throw new AppError(400, 'BAD_REQUEST', 'This message cannot be forwarded.');
      }

      // One by one: a chat that refuses (blocked, left, request) does not stop the others.
      const results: ForwardResult[] = [];
      for (const target of input.targets) {
        try {
          const result = await repository.forwardMessage(user.id, messageId, target.conversation_id, target.client_message_id);
          results.push({ conversation_id: target.conversation_id, status: 'sent', message_id: result.message_id, inserted: result.inserted });
        } catch (error) {
          const mapped = mapCommunityDbError(error, SEND_CONTEXT);
          if (!(mapped instanceof AppError)) throw error;
          // The source itself is not forwardable: same answer for every chat, so fail the request.
          if (mapped.code === 'MESSAGE_NOT_FOUND') throw mapped;
          results.push({ conversation_id: target.conversation_id, status: 'failed', error_code: mapped.code });
        }
      }
      return { results };
    },

    async setPin(user, params, body, pinned) {
      // Pin: PUT /conversations/:id/pins { message_id }. Unpin: DELETE /conversations/:id/pins/:messageId.
      const { id, messageId } = pinned
        ? { ...conversationParamsSchema.parse(params), messageId: pinSchema.parse(body).message_id }
        : messageParamsSchema.parse(params);
      await guard(() => repository.setPin(user.id, id, messageId, pinned), { ...MESSAGE_NOT_FOUND, forbiddenMessage: 'Only group admins can pin messages.' });
      const pins = await repository.listPins(user.id, id);
      return { pinned_messages: pins.map(toPinnedView) };
    },

    async setMemberRole(user, params, body) {
      const { id, userId } = memberParamsSchema.parse(params);
      const input = memberRoleSchema.parse(body);
      await guard(() => repository.setMemberRole(user.id, id, userId, input.role), GROUP_CHANGE_CONTEXT);
      return details(user.id, id);
    },

    async createGroup(user, body) {
      const input = createGroupSchema.parse(body);
      const conversationId = await guard(() => repository.createGroup(user.id, input.title, input.member_ids), GROUP_INVITE_CONTEXT);
      return details(user.id, conversationId);
    },

    async renameGroup(user, params, body) {
      const { id } = conversationParamsSchema.parse(params);
      const input = renameGroupSchema.parse(body);
      await guard(() => repository.renameGroup(user.id, id, input.title), GROUP_CHANGE_CONTEXT);
      return details(user.id, id);
    },

    async addGroupMembers(user, params, body) {
      const { id } = conversationParamsSchema.parse(params);
      const input = addGroupMembersSchema.parse(body);
      await requireMember(user.id, id);
      await guard(() => repository.addGroupMembers(user.id, id, input.user_ids), GROUP_INVITE_CONTEXT);
      return details(user.id, id);
    },

    async removeGroupMember(user, params) {
      const { id, userId } = memberParamsSchema.parse(params);
      await guard(() => repository.removeGroupMember(user.id, id, userId), GROUP_CHANGE_CONTEXT);
    },

    async leaveConversation(user, params) {
      const { id } = conversationParamsSchema.parse(params);
      await guard(() => repository.leaveConversation(user.id, id), GROUP_CHANGE_CONTEXT);
    },

    async deleteMessage(user, params) {
      const { id, messageId } = messageParamsSchema.parse(params);
      await requireMember(user.id, id);
      const conversationId = await guard(() => repository.deleteMessage(user.id, messageId), MESSAGE_NOT_FOUND);
      if (conversationId !== id) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
      // B4: recalled photos are deleted unless forwarded elsewhere or under an open report.
      try {
        const released = await repository.releaseRecalledImages(messageId);
        if (released.length > 0) await getMedia()?.remove(released);
      } catch {
        // The message is recalled either way; leftover files go with the owner's account clean-up.
      }
    },

    gifsEnabled() {
      return Boolean(getGifs()?.enabled);
    },

    async listGifs(_user, query) {
      const input = gifQuerySchema.parse(query);
      const provider = getGifs();
      if (!provider?.enabled) throw new AppError(503, 'GIF_UNAVAILABLE', 'GIFs are not available right now.');
      return input.q
        ? provider.search(input.type, input.q, input.cursor ?? null)
        : provider.trending(input.type, input.cursor ?? null);
    },

    async markVoicePlayed(user, params) {
      const { id, messageId } = messageParamsSchema.parse(params);
      const changed = await guard(() => repository.markVoicePlayed(user.id, id, messageId), MESSAGE_NOT_FOUND);
      return { changed };
    },
  };
}
