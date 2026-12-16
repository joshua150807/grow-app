import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import { callCommunityFunction } from './dbFunctions.js';

type Queryable = Pick<pg.Pool, 'query'>;

/** B7: a current note as the viewer may see it. */
export type NoteRow = {
  id: string;
  user_id: string;
  username: string | null;
  avatar_path: string | null;
  body: string;
  created_at: string;
  expires_at: string;
  like_count: number;
  liked_by_me: boolean;
};

export type NoteLikerRow = {
  user_id: string;
  username: string | null;
  avatar_path: string | null;
  liked_at: string;
};

export type NoteLikeResult = { note_user_id: string; changed: boolean; first_like: boolean };
export type NoteReplyResult = { message_id: string; inserted: boolean; conversation_id: string };

export type NoteRepository = {
  /** Own current note first, then the friends' notes, newest first. */
  listVisible(viewerId: string): Promise<NoteRow[]>;
  listLikers(noteId: string, viewerId: string, limit: number): Promise<NoteLikerRow[]>;
  getVisible(viewerId: string, noteId: string): Promise<NoteRow | null>;
  setNote(userId: string, body: string): Promise<string>;
  deleteNote(userId: string): Promise<boolean>;
  setLike(userId: string, noteId: string, liked: boolean): Promise<NoteLikeResult>;
  reply(userId: string, noteId: string, clientMessageId: string, body: string): Promise<NoteReplyResult>;
  /** Admin removal (report). */
  remove(adminId: string, noteId: string, note: string | null): Promise<boolean>;
  /** Any note by id, for report snapshots (also expired or deleted ones). */
  getForReport(noteId: string): Promise<{ id: string; user_id: string; body: string; created_at: string; removed: boolean } | null>;
};

const NOTE_SELECT = `
  select
    note.id,
    note.user_id,
    profile.username,
    profile.avatar_path,
    note.body,
    note.created_at::text as created_at,
    note.expires_at::text as expires_at,
    (select count(*)::int from public.community_note_likes as l where l.note_id = note.id and l.liked) as like_count,
    exists (
      select 1 from public.community_note_likes as l where l.note_id = note.id and l.user_id = $1 and l.liked
    ) as liked_by_me
  from public.community_notes as note
  left join public.profiles as profile on profile.id = note.user_id
  where note.deleted_at is null
    and note.removed_at is null
    and note.expires_at > now()
    and (
      note.user_id = $1
      or (
        public.community_are_friends($1, note.user_id)
        and not public.community_users_blocked($1, note.user_id)
      )
    )`;

export function createNoteRepository(db: Queryable | null = null): NoteRepository {
  const pool = () => db ?? getPgPool();

  return {
    async listVisible(viewerId) {
      const result = await pool().query<NoteRow>(
        `${NOTE_SELECT}
         order by (note.user_id = $1) desc, note.created_at desc
         limit 100`,
        [viewerId],
      );
      return result.rows;
    },

    async listLikers(noteId, viewerId, limit) {
      const result = await pool().query<NoteLikerRow>(
        `select l.user_id, profile.username, profile.avatar_path, l.updated_at::text as liked_at
         from public.community_note_likes as l
         left join public.profiles as profile on profile.id = l.user_id
         where l.note_id = $1 and l.liked and not public.community_users_blocked($2, l.user_id)
         order by l.updated_at desc
         limit $3`,
        [noteId, viewerId, limit],
      );
      return result.rows;
    },

    async getVisible(viewerId, noteId) {
      const result = await pool().query<NoteRow>(`${NOTE_SELECT} and note.id = $2`, [viewerId, noteId]);
      return result.rows[0] ?? null;
    },

    async setNote(userId, body) {
      return callCommunityFunction<string>(pool(), 'community_set_note', { input_user_id: userId, input_body: body });
    },

    async deleteNote(userId) {
      return callCommunityFunction<boolean>(pool(), 'community_delete_note', { input_user_id: userId });
    },

    async setLike(userId, noteId, liked) {
      return callCommunityFunction<NoteLikeResult>(pool(), 'community_set_note_like', {
        input_user_id: userId,
        input_note_id: noteId,
        input_liked: liked,
      });
    },

    async reply(userId, noteId, clientMessageId, body) {
      return callCommunityFunction<NoteReplyResult>(pool(), 'community_reply_to_note', {
        input_user_id: userId,
        input_note_id: noteId,
        input_client_message_id: clientMessageId,
        input_body: body,
      });
    },

    async remove(adminId, noteId, note) {
      return callCommunityFunction<boolean>(pool(), 'community_remove_note', {
        input_admin_id: adminId,
        input_note_id: noteId,
        input_note: note,
      });
    },

    async getForReport(noteId) {
      const result = await pool().query<{ id: string; user_id: string; body: string; created_at: string; removed: boolean }>(
        `select id, user_id, body, created_at::text as created_at, removed_at is not null as removed
         from public.community_notes where id = $1`,
        [noteId],
      );
      return result.rows[0] ?? null;
    },
  };
}
