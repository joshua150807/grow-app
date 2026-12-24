import { requireAdminOrCeoFromProfile } from '../../auth/permissions.js';
import { createProfileRoleLookup, type ProfileRoleLookup } from '../../auth/profileRoleRepository.js';
import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from '../community/avatarUrls.js';
import { throwCommunityDbError } from '../community/communityErrors.js';
import { createConversationRepository, type ConversationRepository } from '../community/conversationRepository.js';
import { decodeOptionalCursor, encodeCursor } from '../community/cursor.js';
import { getConfiguredMediaStorage, type MediaStorage } from '../media/r2Storage.js';
import { getConfiguredModerationService, type ModerationService } from '../moderation/moderationService.js';
import { createMusicService, type MusicService } from '../music/musicService.js';
import type { ModerationOutcome } from '../moderation/moderationTypes.js';
import { createFollowRepository, type FollowRepository, type SocialProfileRow } from './followRepository.js';
import { canViewContent } from './followService.js';
import { deleteUploadFiles } from './mediaUploadService.js';
import type { FileKeys } from './postRepository.js';
import { MEDIA_URL_STABLE_SECONDS } from './postSchemas.js';
import { createStoryRepository, type StoryFiles, type StoryRepository, type StoryRow } from './storyRepository.js';
import { createStoryStickerRepository, type StoryStickerRepository } from './storyStickerRepository.js';
import { canTag, createTagRepository, type TagRepository } from './tagRepository.js';
import {
  createHighlightSchema,
  createStorySchema,
  cursorQuerySchema,
  responsesQuerySchema,
  MAX_HIGHLIGHTS,
  MAX_STORIES_PER_DAY,
  STORY_ARCHIVE_PAGE_SIZE,
  STORY_URL_TTL_SECONDS,
  STORY_VIEWERS_PAGE_SIZE,
  storyParamsSchema,
  storyReplySchema,
  updateHighlightSchema,
  closeFriendParamsSchema,
  MAX_CLOSE_FRIENDS,
  MAX_ANSWERS_PER_STORY,
  STORY_STICKER_PAGE_SIZE,
  answerParamsSchema,
  pollVoteSchema,
  questionAnswerSchema,
  quizAnswerSchema,
  sliderVoteSchema,
  MAX_COUNTDOWN_DAYS,
  photoUploadIds,
  storyMusic,
  type CloseFriend,
  type MusicOverlay,
  type SignedPhotoLayers,
  type QuizOverlay,
  type ResponseSticker,
  type SliderOverlay,
  type StickerResponder,
  type PollOverlay,
  type PollVoter,
  type QuestionAnswer,
  type Highlight,
  type Story,
  type StoryOverlay,
  type StoryTrayItem,
} from './storySchemas.js';

export type StoryViewer = { id: string; username: string; avatar_url: string | null; viewed_at: string; liked: boolean };

/** Story shown above a reply in the chat (S18a). */
export type SharedStoryPreview = {
  id: string;
  author_id: string;
  media_kind: 'image' | 'video';
  thumb_url: string | null;
  is_active: boolean;
};


export type StoryQueueItem = {
  id: string;
  target_type: 'story';
  moderation_status: 'pending_review';
  owner: { id: string; username: string | null };
  text: string;
  categories: string[];
  preview_urls: string[];
  video_urls: string[];
  created_at: string;
};

/** Admin queue entry for a held answer to a question sticker (S17b). */
export type StoryAnswerQueueItem = {
  id: string;
  target_type: 'story_answer';
  moderation_status: 'pending_review';
  owner: { id: string; username: string | null };
  body: string;
  story_id: string;
  categories: string[];
  created_at: string;
};

/** S17b pushes: an @ sticker, a new answer to a question sticker. */
export type StoryActivityEvent =
  | { type: 'story_mention'; actorId: string; recipientId: string; storyId: string }
  | { type: 'story_answer'; actorId: string; recipientId: string; storyId: string };

export type StoryService = {
  createStory(user: AuthUser, body: unknown): Promise<Story>;
  tray(user: AuthUser): Promise<{ items: StoryTrayItem[] }>;
  listUserStories(user: AuthUser, params: unknown): Promise<{ stories: Story[] }>;
  markViewed(user: AuthUser, params: unknown): Promise<void>;
  listViewers(user: AuthUser, params: unknown, query: unknown): Promise<{ viewers: StoryViewer[]; view_count: number; like_count: number; next_cursor: string | null }>;
  /** S18a: only the author ever sees who liked a story. */
  like(user: AuthUser, params: unknown): Promise<{ liked: true }>;
  unlike(user: AuthUser, params: unknown): Promise<{ liked: false }>;
  /** Previews for story replies in chats; missing ids mean "not available" for this viewer. */
  sharePreviews(viewerId: string, storyIds: string[]): Promise<Map<string, SharedStoryPreview>>;
  deleteStory(user: AuthUser, params: unknown): Promise<void>;
  /** Reply or reaction with a story preview: into the friends chat, otherwise as a message request (S18b). */
  reply(user: AuthUser, params: unknown, body: unknown): Promise<{ conversation_id: string; message_id: string; inserted: boolean }>;
  archive(user: AuthUser, query: unknown): Promise<{ stories: Story[]; next_cursor: string | null }>;
  listHighlights(user: AuthUser, params: unknown): Promise<{ highlights: Highlight[] }>;
  getHighlight(user: AuthUser, params: unknown): Promise<{ highlight: Highlight; stories: Story[] }>;
  createHighlight(user: AuthUser, body: unknown): Promise<Highlight>;
  updateHighlight(user: AuthUser, params: unknown, body: unknown): Promise<Highlight>;
  deleteHighlight(user: AuthUser, params: unknown): Promise<void>;
  listQueue(user: AuthUser, limit: number, offset: number): Promise<{ items: Array<StoryQueueItem | StoryAnswerQueueItem>; count: number }>;
  review(user: AuthUser, storyId: string, action: 'approve' | 'remove', note: string | null): Promise<boolean>;
  /** For reports (S7 flow): what a report stores; null if the reporter may not see it or it is their own. */
  reportTarget(viewerId: string, storyId: string): Promise<{ target_user_id: string; snapshot: Record<string, unknown> } | null>;
  reportPreviewUrls(storyId: string): Promise<string[]>;
  removeAsAdmin(adminId: string, storyId: string, note: string | null): Promise<boolean>;
  /** S17d: the own close friends list. */
  listCloseFriends(user: AuthUser): Promise<{ users: CloseFriend[]; count: number; max: number }>;
  addCloseFriend(user: AuthUser, params: unknown): Promise<void>;
  removeCloseFriend(user: AuthUser, params: unknown): Promise<void>;
  /** S17b: one vote per person; only the author sees results. */
  votePoll(user: AuthUser, params: unknown, body: unknown): Promise<{ my_vote: number }>;
  listPollVoters(user: AuthUser, params: unknown, query: unknown): Promise<{ voters: PollVoter[]; counts: number[]; total: number; next_cursor: string | null }>;
  /** S17b: answers are checked like comments; held ones wait for an admin. */
  answerQuestion(user: AuthUser, params: unknown, body: unknown): Promise<{ answer: { id: string; status: 'published' | 'pending_review' } }>;
  listAnswers(user: AuthUser, params: unknown, query: unknown): Promise<{ answers: QuestionAnswer[]; answer_count: number; next_cursor: string | null }>;
  deleteAnswer(user: AuthUser, params: unknown): Promise<void>;
  /** S22b: quiz answer (reveals the right answer) and slider vote (returns the average). */
  answerQuiz(user: AuthUser, params: unknown, body: unknown): Promise<{ my_answer: number; correct: number }>;
  voteSlider(user: AuthUser, params: unknown, body: unknown): Promise<{ my_value: number; average: number }>;
  /** S22b: author only: who answered the quiz or slider and with what. */
  listResponses(user: AuthUser, params: unknown, query: unknown): Promise<{ responders: StickerResponder[]; next_cursor: string | null }>;
  reviewAnswer(user: AuthUser, answerId: string, action: 'approve' | 'remove', note: string | null): Promise<boolean>;
};

export type StoryServiceDeps = {
  repository?: StoryRepository;
  followRepository?: FollowRepository;
  conversations?: ConversationRepository;
  stickers?: StoryStickerRepository;
  tags?: TagRepository;
  /** S17b pushes; fire and forget. */
  notify?: (event: StoryActivityEvent) => void;
  storage?: MediaStorage | null;
  moderation?: ModerationService;
  signAvatars?: AvatarUrlSigner;
  lookupRole?: ProfileRoleLookup;
  warn?: (context: Record<string, unknown>, message: string) => void;
  /** S17c: music library; null = no music (layers are dropped for viewers and new music is left out). */
  music?: MusicService | null;
  /** S17c: MUSIC_ENABLED kill switch. */
  musicEnabled?: () => boolean;
};

const STORY_NOT_FOUND = () => new AppError(404, 'STORY_NOT_FOUND', 'Story not found.');
const STORY_REPLIES_OFF = () => new AppError(403, 'STORY_REPLIES_OFF', 'This person does not accept story replies.');

/**
 * S18b: the author's "story replies" setting. Friends and people the author follows always pass
 * "following"; "off" stops everybody.
 */
export function storyRepliesAllowed(viewerId: string, profile: Pick<SocialProfileRow, 'id' | 'story_replies' | 'follows_you_status' | 'friendship_status'>): boolean {
  if (profile.id === viewerId) return false;
  const setting = profile.story_replies ?? 'everyone';
  if (setting === 'off') return false;
  if (setting === 'following') return profile.follows_you_status === 'accepted' || profile.friendship_status === 'accepted';
  return true;
}
const HIGHLIGHT_NOT_FOUND = () => new AppError(404, 'HIGHLIGHT_NOT_FOUND', 'Highlight not found.');

/**
 * Text the content check reads: every text layer plus emoji (emoji alone rarely matter, but are
 * cheap), and (S17b) poll and question texts. Time and @ stickers and drawings carry no text.
 */
export function overlayText(overlays: StoryOverlay[]): string {
  return overlays
    .map((overlay) => {
      switch (overlay.type) {
        case 'text': return overlay.text;
        case 'emoji': return overlay.emoji;
        case 'poll': return [overlay.question, ...overlay.options].filter(Boolean).join('\n');
        case 'question': return overlay.prompt;
        // S22b
        case 'caption': return overlay.text;
        case 'hashtag': return `#${overlay.tag}`;
        case 'countdown': return overlay.title;
        case 'link': return [overlay.label, overlay.url].filter(Boolean).join('\n');
        case 'location': return [overlay.name, overlay.locality].filter(Boolean).join(', ');
        case 'quiz': return [overlay.question, ...overlay.options].filter(Boolean).join('\n');
        case 'slider': return [overlay.question, overlay.emoji].filter(Boolean).join('\n');
        default: return '';
      }
    })
    .filter(Boolean)
    .join('\n')
    .trim();
}

export function storyPoll(overlays: StoryOverlay[] | null | undefined): PollOverlay | null {
  return (overlays ?? []).find((overlay): overlay is PollOverlay => overlay.type === 'poll') ?? null;
}

export function storyQuiz(overlays: StoryOverlay[] | null | undefined): QuizOverlay | null {
  return (overlays ?? []).find((overlay): overlay is QuizOverlay => overlay.type === 'quiz') ?? null;
}

export function storySlider(overlays: StoryOverlay[] | null | undefined): SliderOverlay | null {
  return (overlays ?? []).find((overlay): overlay is SliderOverlay => overlay.type === 'slider') ?? null;
}

/**
 * S22b: what a viewer gets as layers. The quiz answer stays with the author until the viewer
 * answered, so it cannot be read from the API before.
 */
export function overlaysForViewer(overlays: StoryOverlay[] | null | undefined, revealQuiz: boolean): StoryOverlay[] {
  const list = overlays ?? [];
  if (revealQuiz) return list;
  return list.map((overlay) => {
    if (overlay.type !== 'quiz') return overlay;
    const { correct: _hidden, ...rest } = overlay;
    return rest as StoryOverlay;
  });
}

/**
 * S22g: photo stickers reach viewers as signed links; the upload id stays on the server. A sticker
 * whose upload is gone (removed) is left out.
 */
export async function photoOverlaysForViewer(
  overlays: StoryOverlay[],
  keys: Record<string, string> | null | undefined,
  sign: (key: string) => Promise<string | null>,
): Promise<SignedPhotoLayers> {
  const views = await Promise.all(overlays.map(async (overlay) => {
    if (overlay.type !== 'photo') return overlay;
    const key = keys?.[overlay.upload_id];
    const url = key ? await sign(key) : null;
    if (!url) return null;
    const { upload_id: _hidden, ...rest } = overlay;
    return { ...rest, url };
  }));
  return views.filter((view): view is NonNullable<typeof view> => view !== null);
}

/**
 * S17c: the music layer reaches viewers with title, artist and a signed link. Without a playable
 * track (switched off, music turned off) the layer is left out, so the story shows without music.
 */
export async function musicOverlaysForViewer(
  overlays: SignedPhotoLayers,
  resolve: ((clips: MusicOverlay[]) => Promise<Map<string, { title: string; artist: string; attribution: string | null; url: string }>>) | null,
): Promise<Story['overlays']> {
  const music = overlays.filter((overlay): overlay is MusicOverlay => overlay.type === 'music');
  if (music.length === 0) return overlays as Story['overlays'];
  const tracks = resolve ? await resolve(music) : new Map<string, { title: string; artist: string; attribution: string | null; url: string }>();
  return overlays.flatMap((overlay): Story['overlays'] => {
    if (overlay.type !== 'music') return [overlay];
    const track = tracks.get(overlay.track_id);
    return track ? [{ ...overlay, title: track.title, artist: track.artist, attribution: track.attribution, url: track.url }] : [];
  });
}

/** S22b: a countdown must end in the future, at most a year ahead. */
export function countdownProblem(overlays: StoryOverlay[], now = Date.now()): string | null {
  for (const overlay of overlays) {
    if (overlay.type !== 'countdown') continue;
    const end = Date.parse(overlay.ends_at);
    if (!Number.isFinite(end) || end <= now) return 'The countdown must end in the future.';
    if (end > now + MAX_COUNTDOWN_DAYS * 24 * 60 * 60 * 1000) return `The countdown can end at most ${MAX_COUNTDOWN_DAYS} days ahead.`;
  }
  return null;
}

export function hasQuestion(overlays: StoryOverlay[] | null | undefined): boolean {
  return (overlays ?? []).some((overlay) => overlay.type === 'question');
}

/** Votes per option in option order (missing options count 0). */
export function pollCounts(poll: PollOverlay, counts: Record<string, number> | null | undefined): number[] {
  return poll.options.map((_option, index) => Number(counts?.[String(index)] ?? 0));
}

async function guard<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throwCommunityDbError(error);
  }
}

export function createStoryService(deps: StoryServiceDeps = {}): StoryService {
  const repository = deps.repository ?? createStoryRepository();
  const follows = deps.followRepository ?? createFollowRepository();
  const conversations = deps.conversations ?? createConversationRepository();
  const stickers = deps.stickers ?? createStoryStickerRepository();
  const tags = deps.tags ?? createTagRepository();
  const notify = deps.notify ?? (() => undefined);
  const storageOrNull = deps.storage === undefined ? getConfiguredMediaStorage(config) : deps.storage;
  const moderation = deps.moderation ?? getConfiguredModerationService();
  const signAvatars = deps.signAvatars ?? createAvatarUrlSigner();
  const lookupRole = deps.lookupRole ?? createProfileRoleLookup();
  const warn = deps.warn ?? (() => undefined);
  // Like the other Postgres defaults: test doubles for the story repository get no music unless given.
  const music = deps.music === undefined ? (deps.repository ? null : createMusicService({ storage: storageOrNull, warn })) : deps.music;
  const musicEnabled = deps.musicEnabled ?? (() => config.MUSIC_ENABLED);

  const sign = (key: string | null) => (key && storageOrNull
    ? storageOrNull.createReadUrl(key, STORY_URL_TTL_SECONDS, { stableSeconds: MEDIA_URL_STABLE_SECONDS })
    : Promise.resolve(null));

  /** S17c: a failing music lookup must never hide the story itself. */
  async function resolveMusic(clips: MusicOverlay[]) {
    if (!music || !musicEnabled()) return new Map();
    try {
      return await music.resolveClips(clips);
    } catch (error) {
      warn({ err: error instanceof Error ? error.message : String(error) }, 'Story music unavailable');
      return new Map();
    }
  }

  async function toStory(viewerId: string, row: StoryRow, avatars?: Map<string, string>, canReply = false): Promise<Story> {
    const avatarMap = avatars ?? await signAvatars([row.author_avatar_path]);
    const isOwn = row.author_id === viewerId;
    const [url, thumbUrl, posterUrl] = await Promise.all([
      sign(row.display_key ?? row.object_key),
      sign(row.thumb_key ?? (row.kind === 'image' ? row.display_key : null)),
      sign(row.poster_key),
    ]);
    return {
      id: row.id,
      author: {
        id: row.author_id,
        username: row.author_username,
        avatar_url: row.author_avatar_path ? avatarMap.get(row.author_avatar_path) ?? null : null,
      },
      media: {
        kind: row.kind,
        url,
        thumb_url: thumbUrl,
        poster_url: posterUrl,
        duration_seconds: row.duration_ms ? Math.round(row.duration_ms / 100) / 10 : null,
        width: row.width,
        height: row.height,
      },
      overlays: await musicOverlaysForViewer(
        await photoOverlaysForViewer(overlaysForViewer(row.overlays, isOwn || row.my_quiz_answer != null), row.photo_keys, sign),
        resolveMusic,
      ),
      status: row.status,
      created_at: row.created_at,
      expires_at: row.expires_at,
      is_active: row.is_active,
      is_own: isOwn,
      seen_by_me: row.seen_by_me,
      view_count: isOwn ? row.view_count : null,
      liked_by_me: Boolean(row.liked_by_me),
      like_count: isOwn ? row.like_count ?? 0 : null,
      can_reply: !isOwn && canReply && row.is_active && row.status === 'published',
      audience: row.audience ?? 'everyone',
      poll: pollState(row, isOwn),
      question: hasQuestion(row.overlays) ? {
        my_answer_count: row.my_answer_count ?? 0,
        can_answer: !isOwn && row.is_active && row.status === 'published' && (row.my_answer_count ?? 0) < MAX_ANSWERS_PER_STORY,
        answer_count: isOwn ? row.answer_count ?? 0 : null,
      } : null,
      quiz: quizState(row, isOwn),
      slider: sliderState(row, isOwn),
    };
  }

  function quizState(row: StoryRow, isOwn: boolean): Story['quiz'] {
    const quiz = storyQuiz(row.overlays);
    if (!quiz) return null;
    const myAnswer = isOwn ? null : row.my_quiz_answer ?? null;
    const counts = quiz.options.map((_option, index) => Number(row.quiz_counts?.[String(index)] ?? 0));
    return {
      my_answer: myAnswer,
      correct: isOwn || myAnswer !== null ? quiz.correct : null,
      results: isOwn ? { counts, total: counts.reduce((sum, value) => sum + value, 0) } : null,
    };
  }

  function sliderState(row: StoryRow, isOwn: boolean): Story['slider'] {
    if (!storySlider(row.overlays)) return null;
    const myValue = isOwn ? null : row.my_slider_value ?? null;
    return {
      my_value: myValue,
      average: isOwn || myValue !== null ? row.slider_average ?? null : null,
      count: isOwn ? row.slider_count ?? 0 : null,
    };
  }

  /** S22b: quiz or slider answer from someone who may see the running story. */
  async function respond(user: AuthUser, params: unknown, sticker: ResponseSticker, value: number) {
    const { id } = storyParamsSchema.parse(params);
    const row = await loadVisible(user.id, id, true);
    if (row.status !== 'published') throw STORY_NOT_FOUND();
    const quiz = storyQuiz(row.overlays);
    if (sticker === 'quiz' ? !quiz : !storySlider(row.overlays)) throw STICKER_NOT_FOUND();
    if (row.author_id === user.id) throw new AppError(400, 'VALIDATION_ERROR', 'You cannot answer your own sticker.');
    if (sticker === 'quiz' && value >= quiz!.options.length) throw new AppError(400, 'VALIDATION_ERROR', 'This answer does not exist.');
    await guard(() => repository.assertCanAct(user.id));
    if (!(await stickers.respond(id, user.id, sticker, value))) throw new AppError(409, 'ALREADY_VOTED', 'You already answered.');
    return { row, quiz };
  }

  function pollState(row: StoryRow, isOwn: boolean): Story['poll'] {
    const poll = storyPoll(row.overlays);
    if (!poll) return null;
    const counts = pollCounts(poll, row.poll_counts);
    return {
      my_vote: isOwn ? null : row.my_poll_vote ?? null,
      results: isOwn ? { counts, total: counts.reduce((sum, value) => sum + value, 0) } : null,
    };
  }

  function announceMentions(authorId: string, storyId: string, recipientIds: string[]) {
    for (const recipientId of recipientIds) {
      if (recipientId !== authorId) notify({ type: 'story_mention', actorId: authorId, recipientId, storyId });
    }
  }

  /**
   * @ stickers: only people the author may tag (S20 setting, blocks, not yourself); in a
   * close-friends story only people on the list. Usernames are replaced by the current ones.
   */
  async function checkMentions(authorId: string, overlays: StoryOverlay[], audience: 'everyone' | 'close_friends'): Promise<{ overlays: StoryOverlay[]; mentionIds: string[] }> {
    const ids = overlays.flatMap((overlay) => (overlay.type === 'mention' ? [overlay.user_id] : []));
    if (ids.length === 0) return { overlays, mentionIds: [] };
    const candidates = await tags.candidatesById(authorId, ids);
    const allowed = new Map(candidates.filter((row) => canTag(authorId, row)).map((row) => [row.id, row.username]));
    const onList = audience === 'close_friends' ? new Set(await stickers.closeFriendIds(authorId, ids)) : null;
    for (const id of ids) {
      if (!allowed.has(id) || (onList && !onList.has(id))) {
        throw new AppError(422, 'MENTION_NOT_ALLOWED', onList && allowed.has(id)
          ? 'Only people on your close friends list can be mentioned in this story.'
          : 'This person cannot be mentioned.');
      }
    }
    return {
      overlays: overlays.map((overlay) => (overlay.type === 'mention' ? { ...overlay, username: allowed.get(overlay.user_id)! } : overlay)),
      mentionIds: ids,
    };
  }

  /** The author's own story with the given sticker, else 404. */
  async function loadOwn(userId: string, storyId: string): Promise<StoryRow> {
    const row = await repository.getStory(userId, storyId);
    if (!row || row.author_id !== userId || row.status === 'removed') throw STORY_NOT_FOUND();
    return row;
  }

  const STICKER_NOT_FOUND = () => new AppError(404, 'STICKER_NOT_FOUND', 'This story has no such sticker.');

  async function canViewAuthor(viewerId: string, authorId: string): Promise<boolean> {
    if (viewerId === authorId) return true;
    const profile = await follows.getProfile(viewerId, authorId);
    return Boolean(profile && canViewContent(viewerId, profile));
  }

  /**
   * The author sees own stories except removed ones. Others see published stories on profiles they
   * may view: active ones, or expired ones the author kept in a highlight.
   */
  async function canSee(viewerId: string, row: StoryRow, options: { activeOnly: boolean }): Promise<boolean> {
    if (row.status === 'removed') return false;
    if (row.author_id === viewerId) return true;
    if (row.status !== 'published') return false;
    if (options.activeOnly && !row.is_active) return false;
    // S17d: close-friends stories only for people on the author's list.
    if (row.audience === 'close_friends' && !row.viewer_is_close_friend) return false;
    // S17b: people mentioned with an @ sticker may open it, like tagged people on posts.
    if (row.viewer_is_mentioned) return true;
    return canViewAuthor(viewerId, row.author_id);
  }

  async function loadVisible(viewerId: string, storyId: string, activeOnly: boolean): Promise<StoryRow> {
    const row = await repository.getStory(viewerId, storyId);
    if (!row || !(await canSee(viewerId, row, { activeOnly }))) throw STORY_NOT_FOUND();
    return row;
  }

  async function moderateOverlays(overlays: StoryOverlay[]): Promise<ModerationOutcome | null> {
    const text = overlayText(overlays);
    if (!text) return null;
    try {
      return await moderation.moderateText(text);
    } catch {
      return { decision: 'pending_review', provider: 'unavailable', flagged: false, categories: [], scores: null, error: 'Moderation could not run', attempts: 0 };
    }
  }

  async function removeFiles(files: StoryFiles | null) {
    if (!storageOrNull || !files) return;
    // S22g: photo stickers are deleted with the story.
    const all: FileKeys[] = [files, ...(files.stickers ?? [])].filter((item) => Boolean(item.object_key));
    for (const item of all) {
      try {
        await deleteUploadFiles(storageOrNull, item);
      } catch {
        warn({ event: 'social_story_files_delete_failed' }, 'Story files could not be deleted');
      }
    }
  }

  async function toHighlight(row: { id: string; title: string; story_count: number; created_at: string; cover_key: string | null }): Promise<Highlight> {
    return { id: row.id, title: row.title, cover_url: await sign(row.cover_key), story_count: row.story_count, created_at: row.created_at };
  }

  async function ownHighlight(ownerId: string, highlightId: string) {
    const highlights = await repository.listHighlights(ownerId);
    return highlights.find((item) => item.id === highlightId) ?? null;
  }

  async function requireAdmin(user: AuthUser) {
    await requireAdminOrCeoFromProfile(user, lookupRole);
  }

  return {
    async createStory(user, body) {
      const input = createStorySchema.parse(body);
      await guard(() => repository.assertCanAct(user.id));
      if (await repository.countRecentStories(user.id) >= MAX_STORIES_PER_DAY) {
        throw new AppError(429, 'RATE_LIMITED', 'Daily story limit reached. Please try again tomorrow.');
      }
      const countdown = countdownProblem(input.overlays);
      if (countdown) throw new AppError(400, 'VALIDATION_ERROR', countdown);
      // S17c: with music switched off the story is posted without it; otherwise the clip is checked.
      const chosenMusic = storyMusic(input.overlays);
      const useMusic = Boolean(chosenMusic && music && musicEnabled());
      const layers = chosenMusic && !useMusic ? input.overlays.filter((overlay) => overlay.type !== 'music') : input.overlays;
      if (useMusic) await music!.checkClip(chosenMusic!);
      const checked = await checkMentions(user.id, layers, input.audience);
      const overlayOutcome = await moderateOverlays(checked.overlays);
      const result = await guard(() => repository.createStory({
        authorId: user.id,
        uploadId: input.upload_id,
        overlays: checked.overlays,
        overlayOutcome,
        audience: input.audience,
        mentionIds: checked.mentionIds,
        photoUploadIds: photoUploadIds(checked.overlays),
      }));
      if (!result.ok) {
        throw new AppError(422, 'POST_MEDIA_INVALID', result.reason === 'blocked_media'
          ? 'This image or video was blocked by the content check.'
          : 'The upload is not ready, already used or does not belong to you.');
      }
      // Held stories announce their mentions once an admin approves them.
      if (result.status === 'published') announceMentions(user.id, result.storyId, checked.mentionIds);
      if (useMusic) void music!.recordUse(chosenMusic!.track_id);
      const row = await repository.getStory(user.id, result.storyId);
      if (!row) throw STORY_NOT_FOUND();
      return toStory(user.id, row);
    },

    async tray(user) {
      const rows = await repository.listTray(user.id);
      const avatars = await signAvatars(rows.map((row) => row.author_avatar_path));
      return {
        items: rows.map((row) => ({
          author: {
            id: row.author_id,
            username: row.author_username,
            avatar_url: row.author_avatar_path ? avatars.get(row.author_avatar_path) ?? null : null,
          },
          is_own: row.author_id === user.id,
          has_unseen: row.unseen_count > 0,
          story_count: row.story_count,
          latest_at: row.latest_at,
          close_friends: row.has_close_friends === true,
        })),
      };
    },

    async listUserStories(user, params) {
      const { id } = storyParamsSchema.parse(params);
      let canReply = false;
      let mentionedOnly = false;
      if (id !== user.id) {
        const profile = await follows.getProfile(user.id, id);
        if (!profile) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
        // S17b: without access to the profile only the stories that mention the viewer.
        mentionedOnly = !canViewContent(user.id, profile);
        canReply = storyRepliesAllowed(user.id, profile);
      }
      const all = await repository.listActiveStories(user.id, id);
      const rows = mentionedOnly ? all.filter((row) => row.viewer_is_mentioned === true) : all;
      const avatars = await signAvatars(rows.slice(0, 1).map((row) => row.author_avatar_path));
      return { stories: await Promise.all(rows.map((row) => toStory(user.id, row, avatars, canReply))) };
    },

    async markViewed(user, params) {
      const { id } = storyParamsSchema.parse(params);
      const row = await loadVisible(user.id, id, true);
      if (row.author_id === user.id) return;
      await repository.recordView(id, user.id);
    },

    async listViewers(user, params, query) {
      const { id } = storyParamsSchema.parse(params);
      const { cursor } = cursorQuerySchema.parse(query ?? {});
      const row = await repository.getStory(user.id, id);
      if (!row || row.author_id !== user.id || row.status === 'removed') throw STORY_NOT_FOUND();
      const rows = await repository.listViewers(id, decodeOptionalCursor(cursor), STORY_VIEWERS_PAGE_SIZE + 1);
      const visible = rows.slice(0, STORY_VIEWERS_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((viewer) => viewer.avatar_path));
      const last = visible[visible.length - 1];
      return {
        viewers: visible.map((viewer) => ({
          id: viewer.id,
          username: viewer.username,
          avatar_url: viewer.avatar_path ? avatars.get(viewer.avatar_path) ?? null : null,
          viewed_at: viewer.viewed_at,
          liked: Boolean(viewer.liked),
        })),
        view_count: row.view_count,
        like_count: row.like_count ?? 0,
        next_cursor: rows.length > STORY_VIEWERS_PAGE_SIZE && last ? encodeCursor({ t: last.viewed_at, id: last.id }) : null,
      };
    },

    async like(user, params) {
      const { id } = storyParamsSchema.parse(params);
      const row = await loadVisible(user.id, id, true);
      if (row.author_id === user.id) throw new AppError(400, 'VALIDATION_ERROR', 'You cannot like your own story.');
      await guard(() => repository.assertCanAct(user.id));
      await repository.like(id, user.id);
      return { liked: true };
    },

    async unlike(user, params) {
      const { id } = storyParamsSchema.parse(params);
      await repository.unlike(id, user.id);
      return { liked: false };
    },

    async sharePreviews(viewerId, storyIds) {
      const previews = new Map<string, SharedStoryPreview>();
      const rows = await repository.getStories(viewerId, [...new Set(storyIds)].slice(0, 100));
      for (const row of rows) {
        // Others see the story while it runs (and may see the profile); the author always sees it.
        const visible = row.status !== 'removed' && (row.author_id === viewerId
          || (row.is_active && await canViewAuthor(viewerId, row.author_id)));
        if (!visible) continue;
        previews.set(row.id, {
          id: row.id,
          author_id: row.author_id,
          media_kind: row.kind,
          thumb_url: await sign(row.thumb_key ?? row.poster_key ?? (row.kind === 'image' ? row.display_key : null)),
          is_active: row.is_active,
        });
      }
      return previews;
    },

    async deleteStory(user, params) {
      const { id } = storyParamsSchema.parse(params);
      const files = await repository.deleteStory(id, user.id);
      if (!files) throw STORY_NOT_FOUND();
      await removeFiles(files);
    },

    async reply(user, params, body) {
      const { id } = storyParamsSchema.parse(params);
      const input = storyReplySchema.parse(body);
      const row = await loadVisible(user.id, id, true);
      if (row.author_id === user.id) throw new AppError(400, 'VALIDATION_ERROR', 'You cannot reply to your own story.');
      const profile = await follows.getProfile(user.id, row.author_id);
      if (!profile) throw STORY_NOT_FOUND();
      if (!storyRepliesAllowed(user.id, profile)) throw STORY_REPLIES_OFF();
      // Friends get their chat; everybody else opens (or adds to) a message request (S18b).
      const conversationId = await guard(() => conversations.openStoryRequest(user.id, row.author_id));
      const sent = await guard(() => conversations.sendStoryReply(user.id, conversationId, {
        client_message_id: input.client_message_id,
        story_id: id,
        body: input.body,
      }));
      return { conversation_id: conversationId, message_id: sent.message_id, inserted: sent.inserted };
    },

    async archive(user, query) {
      const { cursor } = cursorQuerySchema.parse(query ?? {});
      const rows = await repository.listArchive(user.id, decodeOptionalCursor(cursor), STORY_ARCHIVE_PAGE_SIZE + 1);
      const visible = rows.slice(0, STORY_ARCHIVE_PAGE_SIZE);
      const avatars = await signAvatars(visible.slice(0, 1).map((row) => row.author_avatar_path));
      const last = visible[visible.length - 1];
      return {
        stories: await Promise.all(visible.map((row) => toStory(user.id, row, avatars))),
        next_cursor: rows.length > STORY_ARCHIVE_PAGE_SIZE && last ? encodeCursor({ t: last.created_at, id: last.id }) : null,
      };
    },

    async listHighlights(user, params) {
      const { id } = storyParamsSchema.parse(params);
      if (!(await canViewAuthor(user.id, id))) return { highlights: [] };
      const rows = await repository.listHighlights(id);
      return { highlights: await Promise.all(rows.map(toHighlight)) };
    },

    async getHighlight(user, params) {
      const { id } = storyParamsSchema.parse(params);
      const base = await repository.getHighlight(id);
      if (!base || !(await canViewAuthor(user.id, base.owner_id))) throw HIGHLIGHT_NOT_FOUND();
      const summary = await ownHighlight(base.owner_id, id);
      if (!summary) throw HIGHLIGHT_NOT_FOUND();
      const rows = await repository.listHighlightStories(user.id, id);
      const avatars = await signAvatars(rows.slice(0, 1).map((row) => row.author_avatar_path));
      return {
        highlight: await toHighlight(summary),
        stories: await Promise.all(rows.map((row) => toStory(user.id, row, avatars))),
      };
    },

    async createHighlight(user, body) {
      const input = createHighlightSchema.parse(body);
      if (await repository.countHighlights(user.id) >= MAX_HIGHLIGHTS) {
        throw new AppError(429, 'RATE_LIMITED', 'You have reached the highlight limit.');
      }
      const highlightId = await repository.createHighlight(user.id, input.title, [...new Set(input.story_ids)]);
      if (!highlightId) throw STORY_NOT_FOUND();
      const summary = await ownHighlight(user.id, highlightId);
      // Only held stories (not yet published) in it: still return the highlight to its owner.
      return summary
        ? toHighlight(summary)
        : { id: highlightId, title: input.title, cover_url: null, story_count: 0, created_at: new Date().toISOString() };
    },

    async updateHighlight(user, params, body) {
      const { id } = storyParamsSchema.parse(params);
      const input = updateHighlightSchema.parse(body);
      const updated = await repository.updateHighlight(id, user.id, {
        title: input.title,
        addStoryIds: input.add_story_ids,
        removeStoryIds: input.remove_story_ids,
        coverStoryId: input.cover_story_id,
      });
      if (!updated) throw HIGHLIGHT_NOT_FOUND();
      const summary = await ownHighlight(user.id, id);
      if (summary) return toHighlight(summary);
      const base = await repository.getHighlight(id);
      if (!base) throw HIGHLIGHT_NOT_FOUND();
      return { id, title: base.title, cover_url: null, story_count: 0, created_at: base.created_at };
    },

    async deleteHighlight(user, params) {
      const { id } = storyParamsSchema.parse(params);
      if (!(await repository.deleteHighlight(id, user.id))) throw HIGHLIGHT_NOT_FOUND();
    },

    async listQueue(user, limit, offset) {
      await requireAdmin(user);
      const [rows, count, answers, answerCount] = await Promise.all([
        repository.listQueue(limit, offset),
        repository.countQueue(),
        stickers.listAnswerQueue(limit, offset),
        stickers.countAnswerQueue(),
      ]);
      const storyItems: StoryQueueItem[] = await Promise.all(rows.map(async (row) => {
          const preview = await sign(row.kind === 'video' ? row.poster_key ?? row.thumb_key : row.display_key ?? row.object_key);
          const video = row.kind === 'video' ? await sign(row.display_key ?? row.object_key) : null;
          // S22g: the admin sees the photo stickers, too (they are released with the story).
          const photos = await Promise.all(Object.values(row.photo_keys ?? {}).map((key) => sign(key)));
          return {
            id: row.id,
            target_type: 'story' as const,
            moderation_status: 'pending_review' as const,
            owner: { id: row.author_id, username: row.author_username },
            text: overlayText(row.overlays ?? []),
            categories: row.categories ?? [],
            preview_urls: [preview, ...photos].filter((url): url is string => Boolean(url)),
            video_urls: video ? [video] : [],
            created_at: row.created_at,
          };
      }));
      const answerItems: StoryAnswerQueueItem[] = answers.map((row) => ({
        id: row.id,
        target_type: 'story_answer',
        moderation_status: 'pending_review',
        owner: { id: row.author_id, username: row.author_username },
        body: row.body,
        story_id: row.story_id,
        categories: row.categories ?? [],
        created_at: row.created_at,
      }));
      return { items: [...storyItems, ...answerItems], count: count + answerCount };
    },

    async review(user, storyId, action, note) {
      await requireAdmin(user);
      const result = await repository.applyDecision(storyId, user.id, action, note);
      if (!result) return false;
      await removeFiles(result.files);
      if (action === 'approve') announceMentions(result.author_id, storyId, await stickers.mentionIds(storyId));
      return true;
    },

    async reportTarget(viewerId, storyId) {
      const row = await repository.getStory(viewerId, storyId);
      if (!row || row.author_id === viewerId || !(await canSee(viewerId, row, { activeOnly: false }))) return null;
      return {
        target_user_id: row.author_id,
        snapshot: {
          story_id: row.id,
          author_username: row.author_username,
          kind: row.kind,
          text: overlayText(row.overlays ?? []).slice(0, 500),
          story_created_at: row.created_at,
        },
      };
    },

    async reportPreviewUrls(storyId) {
      const row = await repository.getStory(storyId, storyId);
      if (!row) return [];
      const url = await sign(row.kind === 'video' ? row.thumb_key ?? row.poster_key : row.thumb_key ?? row.display_key);
      return url ? [url] : [];
    },

    async listCloseFriends(user) {
      const rows = await repository.listCloseFriends(user.id);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      return {
        users: rows.map((row) => ({
          id: row.id,
          username: row.username,
          avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
          added_at: row.added_at,
        })),
        count: rows.length,
        max: MAX_CLOSE_FRIENDS,
      };
    },

    async addCloseFriend(user, params) {
      const { userId } = closeFriendParamsSchema.parse(params);
      if (userId === user.id) throw new AppError(400, 'BAD_REQUEST', 'You cannot add yourself.');
      if (await repository.countCloseFriends(user.id) >= MAX_CLOSE_FRIENDS) {
        throw new AppError(409, 'CLOSE_FRIENDS_LIMIT', `At most ${MAX_CLOSE_FRIENDS} close friends.`);
      }
      if (!(await repository.addCloseFriend(user.id, userId))) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    },

    async removeCloseFriend(user, params) {
      const { userId } = closeFriendParamsSchema.parse(params);
      await repository.removeCloseFriend(user.id, userId);
    },

    async votePoll(user, params, body) {
      const { id } = storyParamsSchema.parse(params);
      const { option } = pollVoteSchema.parse(body);
      const row = await loadVisible(user.id, id, true);
      const poll = storyPoll(row.overlays);
      if (!poll) throw STICKER_NOT_FOUND();
      if (row.author_id === user.id) throw new AppError(400, 'VALIDATION_ERROR', 'You cannot vote in your own poll.');
      if (option >= poll.options.length) throw new AppError(400, 'VALIDATION_ERROR', 'This answer does not exist.');
      await guard(() => repository.assertCanAct(user.id));
      if (!(await stickers.votePoll(id, user.id, option))) throw new AppError(409, 'ALREADY_VOTED', 'You already voted in this poll.');
      return { my_vote: option };
    },

    async answerQuiz(user, params, body) {
      const { option } = quizAnswerSchema.parse(body);
      const { quiz } = await respond(user, params, 'quiz', option);
      return { my_answer: option, correct: quiz!.correct };
    },

    async voteSlider(user, params, body) {
      const { value } = sliderVoteSchema.parse(body);
      const { row } = await respond(user, params, 'slider', value);
      // The average including this answer (the row was read before it was stored).
      const count = row.slider_count ?? 0;
      const average = Math.round((((row.slider_average ?? 0) * count) + value) / (count + 1));
      return { my_value: value, average };
    },

    async listResponses(user, params, query) {
      const { id } = storyParamsSchema.parse(params);
      const { cursor, sticker } = responsesQuerySchema.parse(query ?? {});
      const row = await loadOwn(user.id, id);
      if (sticker === 'quiz' ? !storyQuiz(row.overlays) : !storySlider(row.overlays)) throw STICKER_NOT_FOUND();
      const rows = await stickers.listResponses(id, sticker, decodeOptionalCursor(cursor), STORY_STICKER_PAGE_SIZE + 1);
      const visible = rows.slice(0, STORY_STICKER_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((responder) => responder.avatar_path));
      const last = visible[visible.length - 1];
      return {
        responders: visible.map((responder): StickerResponder => ({
          id: responder.id,
          username: responder.username,
          avatar_url: responder.avatar_path ? avatars.get(responder.avatar_path) ?? null : null,
          value: responder.value,
          answered_at: responder.answered_at,
        })),
        next_cursor: rows.length > STORY_STICKER_PAGE_SIZE && last ? encodeCursor({ t: last.answered_at, id: last.id }) : null,
      };
    },

    async listPollVoters(user, params, query) {
      const { id } = storyParamsSchema.parse(params);
      const { cursor } = cursorQuerySchema.parse(query ?? {});
      const row = await loadOwn(user.id, id);
      const poll = storyPoll(row.overlays);
      if (!poll) throw STICKER_NOT_FOUND();
      const rows = await stickers.listPollVoters(id, decodeOptionalCursor(cursor), STORY_STICKER_PAGE_SIZE + 1);
      const visible = rows.slice(0, STORY_STICKER_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((voter) => voter.avatar_path));
      const counts = pollCounts(poll, row.poll_counts);
      const last = visible[visible.length - 1];
      return {
        voters: visible.map((voter) => ({
          id: voter.id,
          username: voter.username,
          avatar_url: voter.avatar_path ? avatars.get(voter.avatar_path) ?? null : null,
          option: voter.option,
          voted_at: voter.voted_at,
        })),
        counts,
        total: counts.reduce((sum, value) => sum + value, 0),
        next_cursor: rows.length > STORY_STICKER_PAGE_SIZE && last ? encodeCursor({ t: last.voted_at, id: last.id }) : null,
      };
    },

    async answerQuestion(user, params, body) {
      const { id } = storyParamsSchema.parse(params);
      const input = questionAnswerSchema.parse(body);
      const row = await loadVisible(user.id, id, true);
      if (!hasQuestion(row.overlays)) throw STICKER_NOT_FOUND();
      if (row.author_id === user.id) throw new AppError(400, 'VALIDATION_ERROR', 'You cannot answer your own question.');
      if ((row.my_answer_count ?? 0) >= MAX_ANSWERS_PER_STORY) {
        throw new AppError(429, 'ANSWER_LIMIT', `At most ${MAX_ANSWERS_PER_STORY} answers per story.`);
      }
      await guard(() => repository.assertCanAct(user.id));
      let outcome: ModerationOutcome;
      try {
        outcome = await moderation.moderateText(input.body);
      } catch {
        outcome = { decision: 'pending_review', provider: 'unavailable', flagged: false, categories: [], scores: null, error: 'Moderation could not run', attempts: 0 };
      }
      const answer = await stickers.addAnswer(id, user.id, input.body, outcome);
      if (answer.status === 'published') notify({ type: 'story_answer', actorId: user.id, recipientId: row.author_id, storyId: id });
      return { answer };
    },

    async listAnswers(user, params, query) {
      const { id } = storyParamsSchema.parse(params);
      const { cursor } = cursorQuerySchema.parse(query ?? {});
      const row = await loadOwn(user.id, id);
      if (!hasQuestion(row.overlays)) throw STICKER_NOT_FOUND();
      const rows = await stickers.listAnswers(id, user.id, decodeOptionalCursor(cursor), STORY_STICKER_PAGE_SIZE + 1);
      const visible = rows.slice(0, STORY_STICKER_PAGE_SIZE);
      const avatars = await signAvatars(visible.map((answer) => answer.author_avatar_path));
      const last = visible[visible.length - 1];
      return {
        answers: visible.map((answer) => ({
          id: answer.id,
          body: answer.body,
          author: {
            id: answer.author_id,
            username: answer.author_username,
            avatar_url: answer.author_avatar_path ? avatars.get(answer.author_avatar_path) ?? null : null,
          },
          created_at: answer.created_at,
        })),
        answer_count: row.answer_count ?? 0,
        next_cursor: rows.length > STORY_STICKER_PAGE_SIZE && last ? encodeCursor({ t: last.created_at, id: last.id }) : null,
      };
    },

    async deleteAnswer(user, params) {
      const { id, answerId } = answerParamsSchema.parse(params);
      await loadOwn(user.id, id);
      if (!(await stickers.deleteAnswer(id, answerId))) throw new AppError(404, 'ANSWER_NOT_FOUND', 'Answer not found.');
    },

    async reviewAnswer(user, answerId, action, note) {
      await requireAdmin(user);
      const result = await stickers.applyAnswerDecision(answerId, user.id, action, note);
      if (!result) return false;
      if (action === 'approve') notify({ type: 'story_answer', actorId: result.author_id, recipientId: result.story_author_id, storyId: result.story_id });
      return true;
    },

    async removeAsAdmin(adminId, storyId, note) {
      const files = await repository.removeStory(storyId, adminId, note);
      if (!files) return false;
      await removeFiles(files);
      return true;
    },
  };
}
