import { z } from 'zod';
import type { AuthUser } from '../../auth/types.js';
import { AppError } from '../../errors/appError.js';
import { findBlockedTerms } from '../moderation/wordFilter.js';
import { createAvatarUrlSigner, type AvatarUrlSigner } from './avatarUrls.js';
import { throwCommunityDbError, type CommunityErrorContext } from './communityErrors.js';
import { clientMessageIdSchema, uuidSchema } from './communitySchemas.js';
import { MESSAGE_MAX_LENGTH } from './conversationSchemas.js';
import { createNoteRepository, type NoteRepository, type NoteRow } from './noteRepository.js';

export const NOTE_MAX_LENGTH = 60;
export const NOTE_LIKERS_LIMIT = 50;

// Links of any kind (scheme, www. or a host with a common top level domain).
const LINK_PATTERN = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|de|net|org|io|app|me|ly|gg|co|info|eu|at|ch|xyz|link|shop|online|site|tv)\b)/i;

export const setNoteSchema = z.object({
  // Line breaks and runs of spaces become one space (the bubble shows one or two short lines).
  text: z.string().transform((value) => value.replace(/\s+/g, ' ').trim()).pipe(z.string().min(1).max(NOTE_MAX_LENGTH)),
}).strict();

export const noteParamsSchema = z.object({ id: uuidSchema }).strict();

export const noteLikeSchema = z.object({ liked: z.boolean() }).strict();

export const noteReplySchema = z.object({
  client_message_id: clientMessageIdSchema,
  body: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
}).strict();

export type NoteUserView = { id: string; username: string | null; avatar_url: string | null };

export type NoteView = {
  id: string;
  user: NoteUserView;
  text: string;
  created_at: string;
  expires_at: string;
  liked_by_me: boolean;
};

/** Own note: likes are only visible to the author (like on Instagram). */
export type OwnNoteView = NoteView & {
  like_count: number;
  likers: Array<NoteUserView & { liked_at: string }>;
};

export type NoteService = {
  list(user: AuthUser): Promise<{ mine: OwnNoteView | null; notes: NoteView[] }>;
  setMine(user: AuthUser, body: unknown): Promise<{ note: OwnNoteView }>;
  deleteMine(user: AuthUser): Promise<{ deleted: boolean }>;
  like(user: AuthUser, params: unknown, body: unknown): Promise<{ liked: boolean; note_user_id: string; first_like: boolean }>;
  reply(user: AuthUser, params: unknown, body: unknown): Promise<{ conversation_id: string; message_id: string; inserted: boolean }>;
  /** Report target (null: the reporter cannot see it or it is their own). */
  reportTarget(reporterId: string, noteId: string): Promise<{ target_user_id: string; snapshot: Record<string, unknown> } | null>;
  removeAsAdmin(adminId: string, noteId: string, note: string | null): Promise<boolean>;
};

const NOTE_NOT_FOUND = () => new AppError(404, 'NOTE_NOT_FOUND', 'This note is no longer available.');

const CONTEXT: CommunityErrorContext = {
  notFound: { code: 'NOTE_NOT_FOUND', message: 'This note is no longer available.' },
};

async function guard<T>(operation: () => Promise<T>, context: CommunityErrorContext = CONTEXT): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throwCommunityDbError(error, context);
  }
}

/** Word filter and no links; the reason stays generic (no list of blocked words). */
export function assertNoteTextAllowed(text: string): void {
  if (LINK_PATTERN.test(text)) {
    throw new AppError(422, 'NOTE_NOT_ALLOWED', 'Links are not allowed in notes.');
  }
  if (findBlockedTerms(text).length > 0) {
    throw new AppError(422, 'NOTE_NOT_ALLOWED', 'This note contains words that are not allowed.');
  }
}

export function createNoteService(
  repository: NoteRepository = createNoteRepository(),
  signAvatars: AvatarUrlSigner = createAvatarUrlSigner(),
): NoteService {
  function toView(row: NoteRow, avatars: Map<string, string>): NoteView {
    return {
      id: row.id,
      user: {
        id: row.user_id,
        username: row.username,
        avatar_url: row.avatar_path ? avatars.get(row.avatar_path) ?? null : null,
      },
      text: row.body,
      created_at: row.created_at,
      expires_at: row.expires_at,
      liked_by_me: row.liked_by_me,
    };
  }

  async function ownView(userId: string, row: NoteRow, avatars?: Map<string, string>): Promise<OwnNoteView> {
    const likers = await repository.listLikers(row.id, userId, NOTE_LIKERS_LIMIT);
    const signed = await signAvatars([
      ...(avatars ? [] : [row.avatar_path]),
      ...likers.map((liker) => liker.avatar_path),
    ]);
    const all = new Map([...(avatars ?? []), ...signed]);
    return {
      ...toView(row, all),
      liked_by_me: false,
      like_count: row.like_count,
      likers: likers.map((liker) => ({
        id: liker.user_id,
        username: liker.username,
        avatar_url: liker.avatar_path ? all.get(liker.avatar_path) ?? null : null,
        liked_at: liker.liked_at,
      })),
    };
  }

  return {
    async list(user) {
      const rows = await repository.listVisible(user.id);
      const avatars = await signAvatars(rows.map((row) => row.avatar_path));
      const own = rows.find((row) => row.user_id === user.id) ?? null;
      return {
        mine: own ? await ownView(user.id, own, avatars) : null,
        notes: rows.filter((row) => row.user_id !== user.id).map((row) => toView(row, avatars)),
      };
    },

    async setMine(user, body) {
      const { text } = setNoteSchema.parse(body);
      assertNoteTextAllowed(text);
      const noteId = await guard(() => repository.setNote(user.id, text));
      const row = await repository.getVisible(user.id, noteId);
      if (!row) throw NOTE_NOT_FOUND();
      return { note: await ownView(user.id, row) };
    },

    async deleteMine(user) {
      return { deleted: await guard(() => repository.deleteNote(user.id)) };
    },

    async like(user, params, body) {
      const { id } = noteParamsSchema.parse(params);
      const { liked } = noteLikeSchema.parse(body);
      const result = await guard(() => repository.setLike(user.id, id, liked));
      return { liked, note_user_id: result.note_user_id, first_like: result.first_like };
    },

    async reply(user, params, body) {
      const { id } = noteParamsSchema.parse(params);
      const input = noteReplySchema.parse(body);
      const result = await guard(() => repository.reply(user.id, id, input.client_message_id, input.body), {
        ...CONTEXT,
        conflict: { code: 'MESSAGE_CONFLICT', message: 'This client message id was already used.' },
      });
      return { conversation_id: result.conversation_id, message_id: result.message_id, inserted: result.inserted };
    },

    async reportTarget(reporterId, noteId) {
      const visible = await repository.getVisible(reporterId, noteId);
      if (!visible || visible.user_id === reporterId) return null;
      return {
        target_user_id: visible.user_id,
        snapshot: { note_body: visible.body, note_created_at: visible.created_at },
      };
    },

    async removeAsAdmin(adminId, noteId, note) {
      const existing = await repository.getForReport(noteId);
      if (!existing) return false;
      if (existing.removed) return true;
      return repository.remove(adminId, noteId, note);
    },
  };
}
