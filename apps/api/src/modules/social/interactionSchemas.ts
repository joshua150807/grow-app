import { z } from 'zod';
import { uuidSchema } from '../community/communitySchemas.js';
import type { Post, PostAuthor } from './postSchemas.js';

export const MAX_COMMENT_LENGTH = 1000;
/** Scope: 30 comments per user per minute. */
export const MAX_COMMENTS_PER_MINUTE = 30;
export const COMMENT_PAGE_SIZE = 30;
export const LIKERS_PAGE_SIZE = 30;
export const FEED_PAGE_SIZE = 10;

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(MAX_COMMENT_LENGTH),
}).strict();

export const commentParamsSchema = z.object({ id: uuidSchema }).strict();

export type Comment = {
  id: string;
  post_id: string;
  author: PostAuthor;
  body: string;
  /** pending_review is only ever returned to the comment's author. */
  status: 'published' | 'pending_review';
  created_at: string;
  can_delete: boolean;
};

export type CommentPage = { comments: Comment[]; comments_enabled: boolean; next_cursor: string | null };
export type LikerPage = { users: PostAuthor[]; next_cursor: string | null };
export type FeedPage = { posts: Post[]; next_cursor: string | null };
