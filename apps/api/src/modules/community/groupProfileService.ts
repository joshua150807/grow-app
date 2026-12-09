import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { getPgPool } from '../../db/client.js';
import { AppError } from '../../errors/appError.js';
import { getSupabaseAdminClient } from '../../integrations/supabase/adminClient.js';
import { conversationParamsSchema } from './conversationSchemas.js';

// Group pictures share the private profile-avatars bucket (same signer, same limits) under
// groups/<conversation_id>/<uuid>.<ext>; reads are signed URLs only.
const BUCKET = 'profile-avatars';
export const GROUP_AVATAR_MAX_BYTES = 5_242_880;
const UPLOAD_EXPIRES_IN_SECONDS = 7_200;
export const GROUP_DESCRIPTION_MAX_LENGTH = 300;

const EXTENSION_BY_MIME_TYPE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
type GroupAvatarMimeType = keyof typeof EXTENSION_BY_MIME_TYPE;

const groupTitleSchema = z.string().trim().min(1).max(50);

/** PATCH /conversations/:id — title (as before) and/or description; at least one. */
export const updateGroupSchema = z.object({
  title: groupTitleSchema.optional(),
  // Empty text removes the description.
  description: z.string().trim().max(GROUP_DESCRIPTION_MAX_LENGTH).nullable().optional()
    .transform((value) => (value === '' ? null : value)),
}).strict().refine((value) => value.title !== undefined || value.description !== undefined, {
  message: 'Nothing to update.',
});

export const groupAvatarUploadSchema = z.object({
  mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp']),
}).strict();

const GROUP_AVATAR_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i;
export const groupAvatarConfirmSchema = z.object({ path: z.string().max(200) }).strict();

export function isGroupAvatarPath(conversationId: string, path: string): boolean {
  const segments = path.split('/');
  return segments.length === 3
    && segments[0] === 'groups'
    && segments[1] === conversationId
    && GROUP_AVATAR_FILE.test(segments[2] ?? '');
}

export type GroupAccess = { type: 'direct' | 'group'; role: 'owner' | 'member' } | null;

export type GroupProfileRepository = {
  /** The caller's active membership in the conversation, or null. */
  getAccess(userId: string, conversationId: string): Promise<GroupAccess>;
  setDescription(userId: string, conversationId: string, description: string | null): Promise<void>;
  /** Sets the picture path and returns the previous one. */
  setAvatarPath(userId: string, conversationId: string, path: string | null): Promise<string | null>;
};

export function createGroupProfileRepository(pool: () => Pick<pg.Pool, 'query'> = getPgPool): GroupProfileRepository {
  return {
    async getAccess(userId, conversationId) {
      const result = await pool().query<{ type: 'direct' | 'group'; role: 'owner' | 'member' }>(`
        select conversation.type, member.role
        from public.conversation_members as member
        join public.conversations as conversation on conversation.id = member.conversation_id
        where member.user_id = $1 and member.conversation_id = $2 and member.left_at is null
      `, [userId, conversationId]);
      return result.rows[0] ?? null;
    },

    async setDescription(userId, conversationId, description) {
      await pool().query(`
        insert into public.community_group_profiles (conversation_id, description, updated_by)
        values ($1, $2, $3)
        on conflict (conversation_id) do update
          set description = excluded.description, updated_by = excluded.updated_by, updated_at = now()
      `, [conversationId, description, userId]);
    },

    async setAvatarPath(userId, conversationId, path) {
      const result = await pool().query<{ previous: string | null }>(`
        with previous as (
          select avatar_path from public.community_group_profiles where conversation_id = $1 for update
        ), upsert as (
          insert into public.community_group_profiles (conversation_id, avatar_path, updated_by)
          values ($1, $2, $3)
          on conflict (conversation_id) do update
            set avatar_path = excluded.avatar_path, updated_by = excluded.updated_by, updated_at = now()
        )
        select (select avatar_path from previous) as previous
      `, [conversationId, path, userId]);
      return result.rows[0]?.previous ?? null;
    },
  };
}

export type GroupAvatarStorage = {
  createSignedUpload(conversationId: string, mimeType: GroupAvatarMimeType): Promise<{ path: string; token: string }>;
  /** Throws an AppError when the object is missing, too large or not an image. */
  verify(path: string): Promise<void>;
  remove(path: string): Promise<void>;
};

export function createGroupAvatarStorage(supabase?: SupabaseClient): GroupAvatarStorage {
  const bucket = () => (supabase ?? getSupabaseAdminClient()).storage.from(BUCKET);
  return {
    async createSignedUpload(conversationId, mimeType) {
      const path = `groups/${conversationId}/${randomUUID()}.${EXTENSION_BY_MIME_TYPE[mimeType]}`;
      const { data, error } = await bucket().createSignedUploadUrl(path, { upsert: false });
      if (error || !data?.token) throw error ?? new Error('Group avatar upload token was not returned.');
      return { path, token: data.token };
    },

    async verify(path) {
      const folder = path.slice(0, path.lastIndexOf('/'));
      const filename = path.slice(path.lastIndexOf('/') + 1);
      const { data, error } = await bucket().list(folder, { limit: 2, search: filename });
      if (error) throw error;
      const object = data?.find((candidate) => candidate.name === filename);
      if (!object) throw new AppError(404, 'AVATAR_UPLOAD_NOT_FOUND', 'Avatar upload was not found.');
      const metadata = (object.metadata ?? null) as Record<string, unknown> | null;
      const size = typeof metadata?.size === 'number' ? metadata.size : null;
      const mime = typeof metadata?.mimetype === 'string' ? metadata.mimetype : null;
      if ((size !== null && size > GROUP_AVATAR_MAX_BYTES) || (mime !== null && !(mime in EXTENSION_BY_MIME_TYPE))) {
        await bucket().remove([path]).catch(() => undefined);
        throw new AppError(400, 'VALIDATION_ERROR', 'Avatar upload is invalid.');
      }
    },

    async remove(path) {
      const { error } = await bucket().remove([path]);
      if (error) throw error;
    },
  };
}

export type GroupProfileService = {
  /** Owner-only: sets or clears the description. */
  setDescription(user: AuthUser, params: unknown, description: string | null): Promise<void>;
  createAvatarUpload(user: AuthUser, params: unknown, body: unknown): Promise<{
    path: string; token: string; mime_type: GroupAvatarMimeType; expires_in: number;
  }>;
  confirmAvatar(user: AuthUser, params: unknown, body: unknown): Promise<void>;
  deleteAvatar(user: AuthUser, params: unknown): Promise<void>;
};

type Warn = (context: Record<string, unknown>, message: string) => void;

export function createGroupProfileService(
  repository: GroupProfileRepository = createGroupProfileRepository(),
  storage: GroupAvatarStorage = createGroupAvatarStorage(),
  warn: Warn = (context, message) => console.warn(message, context),
): GroupProfileService {
  // The service role bypasses RLS, so the owner check happens here.
  async function requireOwner(userId: string, params: unknown): Promise<string> {
    const { id } = conversationParamsSchema.parse(params);
    const access = await repository.getAccess(userId, id);
    if (!access || access.type !== 'group') {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }
    if (access.role !== 'owner') {
      throw new AppError(403, 'CONVERSATION_FORBIDDEN', 'Only the group owner can do this.');
    }
    return id;
  }

  async function cleanup(path: string | null, conversationId: string, keep: string | null) {
    if (!path || path === keep || !isGroupAvatarPath(conversationId, path)) return;
    try {
      await storage.remove(path);
    } catch {
      warn({ event: 'group_avatar_cleanup_failed', category: 'storage_error' }, 'Previous group avatar could not be deleted');
    }
  }

  return {
    async setDescription(user, params, description) {
      const id = await requireOwner(user.id, params);
      await repository.setDescription(user.id, id, description);
    },

    async createAvatarUpload(user, params, body) {
      const { mime_type: mimeType } = groupAvatarUploadSchema.parse(body);
      const id = await requireOwner(user.id, params);
      const upload = await storage.createSignedUpload(id, mimeType);
      return { ...upload, mime_type: mimeType, expires_in: UPLOAD_EXPIRES_IN_SECONDS };
    },

    async confirmAvatar(user, params, body) {
      const { path } = groupAvatarConfirmSchema.parse(body);
      const id = await requireOwner(user.id, params);
      if (!isGroupAvatarPath(id, path)) throw new AppError(400, 'VALIDATION_ERROR', 'Avatar path is invalid.');
      await storage.verify(path);
      const previous = await repository.setAvatarPath(user.id, id, path);
      await cleanup(previous, id, path);
    },

    async deleteAvatar(user, params) {
      const id = await requireOwner(user.id, params);
      const previous = await repository.setAvatarPath(user.id, id, null);
      await cleanup(previous, id, null);
    },
  };
}
