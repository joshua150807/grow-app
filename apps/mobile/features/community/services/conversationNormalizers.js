import { CommunityResponseError, normalizeUserSummary } from './communityNormalizers';

const KINDS = new Set(['text', 'video_share', 'system', 'post_share', 'story_reply', 'image', 'voice', 'gif']);
const IMAGE_STATES = new Set(['visible', 'sensitive', 'removed']);

// B4: photos of an album message. Unknown states count as 'sensitive' (blurred), never as visible.
function normalizeImages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item.id === 'string')
    .slice(0, 10)
    .map((item) => {
      const state = IMAGE_STATES.has(item.state) ? item.state : 'sensitive';
      return {
        id: item.id,
        url: state === 'removed' ? null : nullableText(item.url),
        thumbUrl: state === 'removed' ? null : nullableText(item.thumb_url) ?? nullableText(item.url),
        width: Number.isFinite(item.width) && item.width > 0 ? item.width : null,
        height: Number.isFinite(item.height) && item.height > 0 ? item.height : null,
        state,
      };
    });
}

// B5: recording of a voice message. Waveform bars stay within 0..100 (at most 64).
function normalizeVoice(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const durationMs = Number.isFinite(raw.duration_ms) && raw.duration_ms > 0 ? Math.round(raw.duration_ms) : 0;
  return {
    id: raw.id,
    url: nullableText(raw.url),
    durationMs,
    waveform: Array.isArray(raw.waveform)
      ? raw.waveform.slice(0, 64).map((bar) => (Number.isFinite(bar) ? Math.max(0, Math.min(100, Math.round(bar))) : 0))
      : [],
    played: raw.played === true,
  };
}

const GIPHY_HOST = /^https:\/\/(media\d*|i)\.giphy\.com\//;
function giphyUrl(value) {
  return typeof value === 'string' && GIPHY_HOST.test(value) ? value : null;
}

/** B6: GIPHY GIF or sticker (also used for picker results). Only GIPHY media links are kept. */
export function normalizeGif(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const url = giphyUrl(raw.url);
  const width = Number.isFinite(raw.width) && raw.width > 0 ? raw.width : null;
  const height = Number.isFinite(raw.height) && raw.height > 0 ? raw.height : null;
  if (!url || !width || !height) return null;
  return {
    id: raw.id,
    type: raw.type === 'sticker' ? 'sticker' : 'gif',
    title: typeof raw.title === 'string' && raw.title ? raw.title : null,
    url,
    previewUrl: giphyUrl(raw.preview_url) ?? url,
    largeUrl: giphyUrl(raw.large_url) ?? url,
    width,
    height,
  };
}

/** B6: GET /v1/gifs. */
export function normalizeGifPage(payload) {
  if (!Array.isArray(payload?.gifs)) throw new CommunityResponseError();
  return {
    gifs: payload.gifs.map(normalizeGif).filter(Boolean),
    nextCursor: typeof payload.next_cursor === 'string' && payload.next_cursor ? payload.next_cursor : null,
  };
}

function nullableText(value) {
  return typeof value === 'string' && value.length ? value : null;
}

// B2a: quoted message and reaction summary (additive; older backends send neither).
function normalizeReplyTo(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    sender: raw.sender && typeof raw.sender.id === 'string'
      ? { id: raw.sender.id, username: nullableText(raw.sender.username) }
      : null,
    kind: KINDS.has(raw.kind) ? raw.kind : 'text',
    body: nullableText(raw.body),
    deleted: raw.deleted === true,
    available: raw.available !== false,
  };
}

function normalizeReactions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item.emoji === 'string' && Number.isFinite(item.count) && item.count > 0)
    .map((item) => ({ emoji: item.emoji, count: item.count, mine: item.mine === true }));
}

const ROLES = new Set(['owner', 'admin', 'member']);
const NOTIFY_LEVELS = new Set(['all', 'mentions', 'off']);

function normalizeRole(value) {
  return ROLES.has(value) ? value : 'member';
}

// B2b: pinned messages (newest pin first, at most 3).
export function normalizePinnedMessages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item.message_id === 'string')
    .slice(0, 3)
    .map((item) => ({
      messageId: item.message_id,
      pinnedAt: nullableText(item.pinned_at),
      sender: item.sender && typeof item.sender.id === 'string'
        ? { id: item.sender.id, username: nullableText(item.sender.username) }
        : null,
      kind: KINDS.has(item.kind) ? item.kind : 'text',
      body: nullableText(item.body),
    }));
}

export function normalizeMessage(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.created_at !== 'string') {
    return null;
  }

  const kind = KINDS.has(raw.kind) ? raw.kind : 'text';
  const video = kind === 'video_share' && raw.video && typeof raw.video === 'object'
    ? {
      id: nullableText(raw.video.id),
      title: nullableText(raw.video.title),
      thumbnailUrl: nullableText(raw.video.thumbnail_url),
      available: raw.video.available === true,
    }
    : null;
  const preview = raw.post?.preview;
  const post = kind === 'post_share'
    ? {
      id: nullableText(raw.post?.id),
      available: raw.post?.available === true && Boolean(preview),
      preview: preview && typeof preview.id === 'string'
        ? {
          id: preview.id,
          authorId: nullableText(preview.author?.id),
          username: nullableText(preview.author?.username),
          avatarUrl: nullableText(preview.author?.avatar_url),
          caption: typeof preview.caption === 'string' ? preview.caption : '',
          thumbUrl: nullableText(preview.thumb_url),
          mediaCount: Number.isFinite(preview.media_count) ? preview.media_count : 1,
        }
        : null,
    }
    : null;

  // Story reply (S18a): the story is only shown while the reader may see it.
  const storyPreview = raw.story?.preview;
  const story = kind === 'story_reply'
    ? {
      id: nullableText(raw.story?.id),
      available: raw.story?.available === true && Boolean(storyPreview),
      preview: storyPreview && typeof storyPreview.id === 'string'
        ? {
          id: storyPreview.id,
          authorId: nullableText(storyPreview.author_id),
          mediaKind: storyPreview.media_kind === 'video' ? 'video' : 'image',
          thumbUrl: nullableText(storyPreview.thumb_url),
          isActive: storyPreview.is_active === true,
        }
        : null,
    }
    : null;

  return {
    id: raw.id,
    conversationId: nullableText(raw.conversation_id),
    sender: raw.sender && typeof raw.sender.id === 'string'
      ? { id: raw.sender.id, username: nullableText(raw.sender.username) }
      : null,
    kind,
    body: raw.deleted ? null : nullableText(raw.body),
    video,
    post,
    story,
    systemEvent: raw.system_event && typeof raw.system_event === 'object' ? raw.system_event : null,
    clientMessageId: nullableText(raw.client_message_id),
    createdAt: raw.created_at,
    cursor: nullableText(raw.cursor),
    deleted: raw.deleted === true,
    status: 'sent',
    replyTo: normalizeReplyTo(raw.reply_to),
    reactions: raw.deleted ? [] : normalizeReactions(raw.reactions),
    // B4: album photos and caption (body holds the caption or "📷 Foto" for older builds).
    images: kind === 'image' && !raw.deleted ? normalizeImages(raw.images) : [],
    caption: kind === 'image' && !raw.deleted ? nullableText(raw.caption) : null,
    // B5: voice recording (body holds "🎤 Sprachnachricht (0:12)" for older builds).
    voice: kind === 'voice' && !raw.deleted ? normalizeVoice(raw.voice) : null,
    // B6: GIF or sticker (body holds "GIF" / "Sticker" for older builds).
    gif: kind === 'gif' && !raw.deleted ? normalizeGif(raw.gif) : null,
    // B7: the note this text message replies to (text as it was then).
    note: !raw.deleted && raw.note && typeof raw.note.user_id === 'string' && nullableText(raw.note.body)
      ? { userId: raw.note.user_id, body: raw.note.body }
      : null,
    // B2b (additive)
    edited: raw.deleted ? false : raw.edited === true,
    forwarded: raw.forwarded === true,
  };
}

export function normalizeMessagePage(payload) {
  if (!Array.isArray(payload?.messages)) throw new CommunityResponseError();
  return {
    messages: payload.messages.map(normalizeMessage).filter(Boolean),
    nextCursor: nullableText(payload.next_cursor),
    // B2a: start of the changes sync (only on the newest page).
    changesCursor: nullableText(payload.changes_cursor),
  };
}

/** B2a: GET …/messages/changes. */
export function normalizeMessageChanges(payload) {
  if (!Array.isArray(payload?.messages)) throw new CommunityResponseError();
  return {
    messages: payload.messages.map(normalizeMessage).filter(Boolean),
    changesCursor: nullableText(payload.changes_cursor),
    hasMore: payload.has_more === true,
    // B2b: null when the backend sends no pin list (older backend): keep the current bar.
    pinnedMessages: Array.isArray(payload.pinned_messages) ? normalizePinnedMessages(payload.pinned_messages) : null,
  };
}

/** B2b: PUT/DELETE …/pins. */
export function normalizePinResponse(payload) {
  if (!Array.isArray(payload?.pinned_messages)) throw new CommunityResponseError();
  return normalizePinnedMessages(payload.pinned_messages);
}

/** B2b: forward results per chat. */
export function normalizeForwardResults(payload) {
  if (!Array.isArray(payload?.results)) throw new CommunityResponseError();
  return payload.results
    .filter((item) => item && typeof item.conversation_id === 'string')
    .map((item) => ({
      conversationId: item.conversation_id,
      ok: item.status === 'sent',
      errorCode: nullableText(item.error_code),
    }));
}

/** B2b: PATCH …/membership. */
export function normalizeMembership(payload) {
  const membership = payload?.membership;
  if (!membership || typeof membership !== 'object') throw new CommunityResponseError();
  const mutedUntil = nullableText(membership.muted_until);
  return {
    mutedUntil,
    notifyLevel: NOTIFY_LEVELS.has(membership.notify_level) ? membership.notify_level : (mutedUntil ? 'off' : 'all'),
  };
}

/** B2a: who reacted (own reaction first). */
export function normalizeReactionList(payload) {
  if (!Array.isArray(payload?.reactions)) throw new CommunityResponseError();
  return payload.reactions
    .map((item) => {
      const user = normalizeUserSummary(item?.user);
      return user && typeof item.emoji === 'string' ? { emoji: item.emoji, user, mine: item.mine === true } : null;
    })
    .filter(Boolean);
}

export function normalizeSentMessage(payload) {
  const message = normalizeMessage(payload?.message);
  if (!message) throw new CommunityResponseError();
  return message;
}

function normalizeLastMessage(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    kind: KINDS.has(raw.kind) ? raw.kind : 'text',
    bodyPreview: raw.deleted ? null : nullableText(raw.body_preview),
    senderId: nullableText(raw.sender_id),
    createdAt: nullableText(raw.created_at),
    deleted: raw.deleted === true,
    systemEvent: raw.system_event && typeof raw.system_event === 'object' ? raw.system_event : null,
  };
}

export function normalizeConversation(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const type = raw.type === 'group' ? 'group' : 'direct';

  return {
    id: raw.id,
    type,
    title: nullableText(raw.title),
    peer: normalizeUserSummary(raw.peer),
    memberCount: Number.isFinite(raw.member_count) ? raw.member_count : 0,
    lastMessage: normalizeLastMessage(raw.last_message),
    unreadCount: Number.isFinite(raw.unread_count) && raw.unread_count > 0 ? raw.unread_count : 0,
    muted: raw.muted === true,
    mutedUntil: nullableText(raw.muted_until),
    myRole: normalizeRole(raw.my_role),
    // B2b: older backends send no level; derive it from mute.
    notifyLevel: NOTIFY_LEVELS.has(raw.notify_level) ? raw.notify_level : (raw.muted === true ? 'off' : 'all'),
    pinnedMessages: normalizePinnedMessages(raw.pinned_messages),
    canSend: raw.can_send === true,
    createdAt: nullableText(raw.created_at),
    // S18b message request: null for ordinary chats.
    // Groups: picture and description set by the group admin.
    // B1: last visible activity of the peer (green dot). The backend applies all rules.
    peerActiveAt: type === 'direct' ? nullableText(raw.peer_active_at) : null,
    groupAvatarUrl: type === 'group' ? nullableText(raw.group_avatar_url) : null,
    // B3: own chat list state (older backends send neither).
    pinned: raw.pinned === true,
    archived: raw.archived === true,
    pinnedAt: null,
    description: type === 'group' ? nullableText(raw.description) : null,
    request: raw.request && typeof raw.request === 'object'
      ? {
        status: raw.request.status === 'accepted' ? 'accepted' : 'pending',
        fromMe: raw.request.from_me === true,
        // B8 (own open requests): text messages left until accepted, and whether it is closed.
        ...(typeof raw.request.remaining === 'number' ? { remaining: Math.max(0, Math.floor(raw.request.remaining)) } : {}),
        ...(raw.request.closed === true ? { closed: true } : {}),
      }
      : null,
    members: Array.isArray(raw.members)
      ? raw.members
        .map((member) => {
          const user = normalizeUserSummary(member);
          return user ? { ...user, role: normalizeRole(member.role) } : null;
        })
        .filter(Boolean)
      : [],
  };
}

export function normalizeConversationPage(payload) {
  if (!Array.isArray(payload?.conversations)) throw new CommunityResponseError();
  return {
    conversations: payload.conversations.map(normalizeConversation).filter(Boolean),
    nextCursor: nullableText(payload.next_cursor),
    // B3: "Archivierte Chats" row; only on the first page of view=main.
    archive: payload.archive && typeof payload.archive === 'object'
      ? {
        count: Number.isFinite(payload.archive.count) ? Math.max(0, payload.archive.count) : 0,
        unreadChats: Number.isFinite(payload.archive.unread_chats) ? Math.max(0, payload.archive.unread_chats) : 0,
      }
      : null,
  };
}

/** B3: answer of PATCH /conversations/:id/state. */
export function normalizeChatState(payload) {
  const state = payload?.state;
  if (!state || typeof state !== 'object') throw new CommunityResponseError();
  return { pinned: state.pinned === true, archived: state.archived === true };
}

export function normalizeMessageRequests(payload) {
  if (!Array.isArray(payload?.conversations)) throw new CommunityResponseError();
  const conversations = payload.conversations.map(normalizeConversation).filter(Boolean);
  return { conversations, count: Number.isFinite(payload.count) ? Math.max(0, payload.count) : conversations.length };
}

/** True while someone else's request waits for my answer (S18b). */
export function isIncomingRequest(conversation) {
  return conversation?.request?.status === 'pending' && conversation.request.fromMe === false;
}

export function normalizeConversationDetails(payload) {
  const conversation = normalizeConversation(payload?.conversation);
  if (!conversation) throw new CommunityResponseError();
  return conversation;
}

export function normalizeUnreadCount(payload) {
  const value = payload?.unread_count;
  return Number.isFinite(value) && value > 0 ? value : 0;
}

// Scheduled messages ("Nachricht planen"): only the sender sees them until they are sent.
export function normalizeScheduledMessage(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.send_at !== 'string') return null;
  return {
    id: raw.id,
    conversationId: nullableText(raw.conversation_id),
    clientMessageId: nullableText(raw.client_message_id),
    body: typeof raw.body === 'string' ? raw.body : '',
    sendAt: raw.send_at,
    status: nullableText(raw.status) ?? 'pending',
  };
}

export function normalizeScheduledMessageList(payload) {
  if (!Array.isArray(payload?.scheduled_messages)) throw new CommunityResponseError();
  return payload.scheduled_messages.map(normalizeScheduledMessage).filter(Boolean);
}

export function normalizeCreatedScheduledMessage(payload) {
  const message = normalizeScheduledMessage(payload?.scheduled_message);
  if (!message) throw new CommunityResponseError();
  return message;
}

export function normalizeGroupAvatarUpload(payload) {
  const upload = payload?.upload;
  if (!upload || typeof upload.path !== 'string' || typeof upload.token !== 'string') throw new CommunityResponseError();
  return { path: upload.path, token: upload.token };
}

/** B1: GET /v1/conversations/:id/status. Missing parts mean "show nothing". */
export function normalizeConversationStatus(payload) {
  return {
    lastReadByOthersAt: nullableText(payload?.read_state?.last_read_by_others_at),
    peerActiveAt: nullableText(payload?.peer_activity?.last_active_at),
  };
}

/** B1: community privacy switches; both default to on. */
export function normalizeCommunitySettings(payload) {
  const settings = payload?.settings;
  if (!settings || typeof settings !== 'object') throw new CommunityResponseError();
  return {
    showActivity: settings.show_activity !== false,
    readReceipts: settings.read_receipts !== false,
    // B8: "Wer darf mir schreiben" (older backends: everybody who may write today, i.e. 'everyone').
    messagePermission: MESSAGE_PERMISSIONS.includes(settings.message_permission) ? settings.message_permission : 'everyone',
    // B9: "Mich anderen vorschlagen" (default on).
    allowSuggestions: settings.allow_suggestions !== false,
  };
}

export const MESSAGE_PERMISSIONS = ['everyone', 'following', 'friends'];
