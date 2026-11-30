import type pg from 'pg';
import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { getPgPool } from '../../db/client.js';
import { AppError, type AppErrorCode } from '../../errors/appError.js';
import { mapCommunityDbError } from './communityErrors.js';
import { uuidSchema } from './communitySchemas.js';
import { createConversationRepository, type ConversationRepository } from './conversationRepository.js';
import { MESSAGE_MAX_LENGTH } from './conversationSchemas.js';

export const VIDEO_SHARE_MAX_TARGETS = 10;

export type VideoRow = {
  id: string;
  title: string | null;
  video_url: string | null;
  thumbnail_url: string | null;
};

export type VideoRepository = {
  findActiveVideo(videoId: string): Promise<VideoRow | null>;
};

type Queryable = Pick<pg.Pool, 'query'>;

export function createVideoRepository(db: Queryable | null = null): VideoRepository {
  return {
    async findActiveVideo(videoId) {
      const result = await (db ?? getPgPool()).query<VideoRow>(`
        select id, title, video_url, thumbnail_url
        from public.videos
        where id = $1 and is_active is true
      `, [videoId]);
      return result.rows[0] ?? null;
    },
  };
}

const targetSchema = z.union([
  z.object({ conversation_id: uuidSchema }).strict(),
  z.object({ user_id: uuidSchema }).strict(),
]);

export const videoShareRequestSchema = z.object({
  video_id: uuidSchema,
  client_share_id: z.string().trim().min(8).max(100).regex(/^[A-Za-z0-9_-]+$/),
  body: z.string().trim().max(MESSAGE_MAX_LENGTH).optional(),
  targets: z.array(targetSchema).min(1).max(VIDEO_SHARE_MAX_TARGETS),
}).strict();

export const videoParamsSchema = z.object({ id: uuidSchema }).strict();

type Target = z.infer<typeof targetSchema>;

export type VideoShareResult = {
  target: Target;
  status: 'sent' | 'failed';
  conversation_id: string | null;
  message_id: string | null;
  error_code: AppErrorCode | null;
  /** False for idempotent replays (no new message, no push). Not sent to clients. */
  inserted: boolean;
};

export type VideoShareService = {
  getVideo(user: AuthUser, params: unknown): Promise<VideoRow>;
  share(user: AuthUser, body: unknown): Promise<{ results: VideoShareResult[]; sent_count: number }>;
};

type Warn = (context: Record<string, unknown>, message: string) => void;

function targetKey(target: Target) {
  return 'conversation_id' in target ? `c:${target.conversation_id}` : `u:${target.user_id}`;
}

export function createVideoShareService(
  conversations: ConversationRepository = createConversationRepository(),
  videos: VideoRepository = createVideoRepository(),
  warn: Warn = (context, message) => console.warn(message, context),
): VideoShareService {
  async function requireVideo(videoId: string) {
    const video = await videos.findActiveVideo(videoId);
    if (!video) throw new AppError(404, 'VIDEO_NOT_FOUND', 'This video is no longer available.');
    return video;
  }

  return {
    async getVideo(_user, params) {
      const { id } = videoParamsSchema.parse(params);
      return requireVideo(id);
    },

    async share(user, body) {
      const input = videoShareRequestSchema.parse(body);
      await requireVideo(input.video_id);

      const seen = new Set<string>();
      const results: VideoShareResult[] = [];

      // Sequential on purpose: keeps per-target idempotency keys stable and DB caps meaningful.
      for (const [index, target] of input.targets.entries()) {
        const key = targetKey(target);
        if (seen.has(key)) continue;
        seen.add(key);

        let conversationId: string | null = 'conversation_id' in target ? target.conversation_id : null;
        try {
          if (!conversationId) conversationId = await conversations.getOrCreateDirect(user.id, (target as { user_id: string }).user_id);
          const sent = await conversations.sendMessage(user.id, conversationId, {
            client_message_id: `${input.client_share_id}:${index}`,
            kind: 'video_share',
            video_id: input.video_id,
            body: input.body || undefined,
          });
          results.push({
            target,
            status: 'sent',
            conversation_id: conversationId,
            message_id: sent.message_id,
            error_code: null,
            inserted: sent.inserted,
          });
        } catch (error) {
          const mapped = mapCommunityDbError(error, {
            notFound: { code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found.' },
            conflict: { code: 'MESSAGE_CONFLICT', message: 'This share was already used.' },
          });
          if (!(mapped instanceof AppError)) {
            warn({ event: 'community_video_share_failed', category: 'unexpected' }, 'Video share target failed');
          }
          results.push({
            target,
            status: 'failed',
            conversation_id: conversationId,
            message_id: null,
            error_code: mapped instanceof AppError ? mapped.code : 'INTERNAL_ERROR',
            inserted: false,
          });
          // Account-level problems apply to every target; stop early.
          if (mapped instanceof AppError && ['COMMUNITY_SUSPENDED', 'COMMUNITY_TERMS_REQUIRED', 'RATE_LIMITED', 'VIDEO_NOT_FOUND'].includes(mapped.code)) {
            break;
          }
        }
      }

      return { results, sent_count: results.filter((result) => result.status === 'sent').length };
    },
  };
}
