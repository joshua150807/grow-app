import { readFile } from 'node:fs/promises';
import { Pool, type PoolClient } from 'pg';

const expectedDatabaseName = 'grow_api_integration_test';
const expectedPort = '55432';

/** Social-Profil migrations in deploy order (applied by setupSocialDatabase). */
export const SOCIAL_MIGRATIONS = [
  '20261207120000_social_follows.sql',
  '20261208120000_social_media_moderation.sql',
  '20261209120000_social_posts.sql',
  '20261210120000_social_post_shares_reports.sql',
  '20261211120000_social_stories_videos.sql',
  '20261212120000_social_story_interactions.sql',
  '20261213120000_social_message_requests.sql',
  '20261214120000_social_tags_mentions.sql',
  '20261215120000_social_close_friends.sql',
  '20261216120000_social_story_stickers.sql',
  '20270103120000_social_post_location.sql',
  '20270104120000_social_story_photo_stickers.sql',
  '20270105120000_social_story_sticker_responses.sql',
  '20270110120000_social_music.sql',
] as const;

/** Later community migrations (after Social-Profil), applied by setupSocialDatabase. */
export const LATER_COMMUNITY_MIGRATIONS = [
  '20261217130000_community_scheduled_messages.sql',
  '20261217140000_community_group_profiles.sql',
  '20261218120000_community_presence.sql',
  '20261219120000_community_message_reactions.sql',
  '20261220120000_community_message_edits_pins.sql',
  '20261220130000_community_admin_succession.sql',
  '20261221120000_community_chat_states.sql',
  '20261222120000_community_chat_images.sql',
  '20261223120000_community_voice_messages.sql',
  '20261224120000_community_chat_gifs.sql',
  '20261225120000_community_notes.sql',
  '20261226120000_community_message_permission.sql',
  '20261227120000_community_people_suggestions.sql',
  '20261228120000_social_saved_posts_discover.sql',
  '20261229120000_community_challenges.sql',
  '20261230120000_community_challenge_chat.sql',
  '20261231120000_community_challenge_results.sql',
  '20270105120000_social_profile_showcase_reposts.sql',
] as const;

/** Community migrations in deploy order. Tests apply the real files. */
export const COMMUNITY_MIGRATIONS = [
  '20261201120000_community_foundation.sql',
  '20261202120000_community_conversations.sql',
  '20261203120000_community_groups.sql',
  '20261204120000_community_reports.sql',
  '20261205120000_community_push_tokens.sql',
] as const;

export function guardedCommunityDatabaseUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (!value || process.env.ALLOW_INTEGRATION_DB_RESET !== 'true') {
    throw new Error('Guarded local integration database configuration is required.');
  }
  const url = new URL(value);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (url.hostname !== '127.0.0.1' || url.port !== expectedPort || database !== expectedDatabaseName) {
    throw new Error('Community integration tests only allow the guarded local test database.');
  }
  if (process.env.DATABASE_URL && process.env.DATABASE_URL === value) {
    throw new Error('TEST_DATABASE_URL must not equal DATABASE_URL.');
  }
  return value;
}

export async function inRole<T>(
  pool: Pool,
  role: 'anon' | 'authenticated' | 'service_role',
  userId: string | null,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${role}`);
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    const result = await operation(client);
    await client.query('rollback');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

const TEARDOWN_SQL = `
  do $$
  declare fn record;
  begin
    for fn in
      select p.oid::regprocedure as signature
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and (p.proname like 'community\\_%' or p.proname like 'social\\_%')
    loop
      execute 'drop function if exists ' || fn.signature || ' cascade';
    end loop;
  end $$;
  drop table if exists public.story_photo_stickers cascade;
  drop table if exists public.story_sticker_responses cascade;
  drop table if exists public.story_poll_votes, public.story_question_answers, public.story_mentions cascade;
  drop table if exists public.close_friends, public.social_mentions, public.post_tags cascade;
  drop table if exists public.story_likes, public.highlight_stories, public.highlights, public.story_views, public.stories cascade;
  drop table if exists public.social_video_reposts, public.social_profile_showcase_items cascade;
  drop table if exists public.follows, public.social_profile_settings cascade;
  drop table if exists public.post_comments, public.post_likes, public.post_media, public.posts cascade;
  drop table if exists public.music_tracks cascade;
  drop table if exists public.moderation_checks, public.social_media_uploads cascade;
  drop table if exists public.community_challenge_participants, public.community_challenges cascade;
  drop table if exists public.community_suggestion_dismissals, public.social_saved_posts cascade;
  drop table if exists public.community_message_note_quotes, public.community_note_likes, public.community_notes cascade;
  drop table if exists public.community_message_gifs, public.community_voice_plays, public.community_message_voice cascade;
  drop table if exists public.community_message_images, public.community_chat_states cascade;
  drop table if exists public.community_member_preferences, public.community_pinned_messages, public.community_message_edits cascade;
  drop table if exists public.community_hidden_messages, public.community_message_reactions cascade;
  drop table if exists public.community_presence, public.community_user_settings cascade;
  drop table if exists public.community_group_profiles, public.community_scheduled_messages cascade;
  drop table if exists public.push_tokens, public.content_reports cascade;
  drop table if exists public.messages, public.conversation_members, public.conversations cascade;
  drop function if exists public.set_community_conversation_updated_at() cascade;
  drop table if exists public.user_blocks, public.friendships, public.community_suspensions,
    public.community_consents cascade;
  drop table if exists public.videos, public.profiles cascade;
  drop table if exists auth.users cascade;
`;

/**
 * Builds the minimal Supabase surface the community migrations need (auth schema, roles,
 * auth.uid(), profiles and videos stubs matching the production columns from the T0 preflight)
 * and applies the real community migrations.
 */
export async function setupCommunityDatabase(pool: Pool): Promise<void> {
  await pool.query(TEARDOWN_SQL);
  await pool.query(`
    create schema if not exists auth;
    do $$ begin
      if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
        create publication supabase_realtime;
      end if;
    end $$;
    do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
    create table auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.profiles (
      id uuid primary key references auth.users(id) on delete cascade,
      username text not null unique,
      grow_points integer default 0,
      created_at timestamptz default now(),
      updated_at timestamptz default now(),
      role text default 'user',
      recovery_email text,
      bio text not null default '',
      avatar_path text
    );
    create table public.videos (
      id uuid primary key default gen_random_uuid(),
      title text,
      video_url text,
      thumbnail_url text,
      is_active boolean not null default true
    );
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant select on public.profiles, public.videos to authenticated;
    grant all on public.profiles, public.videos to service_role;
  `);

  for (const migration of COMMUNITY_MIGRATIONS) {
    const sql = await readFile(new URL(`../../../../supabase/migrations/${migration}`, import.meta.url), 'utf8');
    await pool.query(sql);
  }
}

/** Community surface plus the real Social-Profil migrations. */
export async function setupSocialDatabase(pool: Pool): Promise<void> {
  await setupCommunityDatabase(pool);
  for (const migration of [...SOCIAL_MIGRATIONS, ...LATER_COMMUNITY_MIGRATIONS]) {
    const sql = await readFile(new URL(`../../../../supabase/migrations/${migration}`, import.meta.url), 'utf8');
    await pool.query(sql);
  }
}

export async function teardownCommunityDatabase(pool: Pool): Promise<void> {
  await pool.query(TEARDOWN_SQL);
}

export async function resetCommunityData(pool: Pool): Promise<void> {
  await pool.query(`truncate public.push_tokens, public.content_reports, public.messages, public.conversation_members, public.conversations, public.user_blocks, public.friendships, public.community_suspensions,
    public.community_consents, public.videos, public.profiles, auth.users cascade`);
}

export async function createUser(pool: Pool, id: string, username: string, options: { consent?: boolean } = {}): Promise<void> {
  await pool.query('insert into auth.users (id) values ($1)', [id]);
  await pool.query('insert into public.profiles (id, username) values ($1, $2)', [id, username]);
  if (options.consent !== false) {
    await pool.query(`insert into public.community_consents (user_id, terms_version) values ($1, '2026-12-v1')`, [id]);
  }
}

export function createPool(): Pool {
  return new Pool({ connectionString: guardedCommunityDatabaseUrl() });
}
