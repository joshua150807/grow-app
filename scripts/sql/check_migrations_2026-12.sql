-- Read-only: zeigt, welche Migrationen von claude/social-profile-dev (ab 18.12.2026)
-- und die Brief-Migration schon in der Datenbank sind. Im Supabase SQL Editor ausführen.
-- ok = false heißt: diese Migration (in der Reihenfolge der Liste) noch einspielen.
with checks(migration, ok) as (values
  ('20261218120000_community_presence',            to_regclass('public.community_presence') is not null),
  ('20261219120000_community_message_reactions',   to_regclass('public.community_message_reactions') is not null),
  ('20261220120000_community_message_edits_pins',  to_regclass('public.community_pinned_messages') is not null),
  ('20261220130000_community_admin_succession',    coalesce(pg_get_functiondef(to_regprocedure('public.community_promote_owner_after_member_delete()')) like '%member.role = ''admin''%', false)),
  ('20261221120000_community_chat_states',         to_regclass('public.community_chat_states') is not null),
  ('20261222120000_community_chat_images',         to_regclass('public.community_message_images') is not null),
  ('20261223120000_community_voice_messages',      to_regclass('public.community_message_voice') is not null),
  ('20261224120000_community_chat_gifs',           to_regclass('public.community_message_gifs') is not null),
  ('20261225120000_community_notes',               to_regclass('public.community_notes') is not null),
  ('20261226120000_community_message_permission',  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'community_user_settings' and column_name = 'message_permission')),
  ('20261227120000_community_people_suggestions',  to_regclass('public.community_suggestion_dismissals') is not null),
  ('20261228120000_social_saved_posts_discover',   to_regclass('public.social_saved_posts') is not null),
  ('20261229120000_community_challenges',          to_regclass('public.community_challenges') is not null),
  ('20261230120000_community_challenge_chat',      exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'community_challenges' and column_name = 'start_announced_at')),
  ('20261231120000_community_challenge_results',   exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'community_challenges' and column_name = 'results_at')),
  ('20270101120000_add_leitfragen_letters',        to_regclass('public.leitfragen_letters') is not null),
  ('20270102120000_social_profile_showcase_reposts', to_regclass('public.social_video_reposts') is not null and to_regclass('public.social_profile_showcase_items') is not null),
  ('20270105120000_social_story_sticker_responses', to_regclass('public.story_sticker_responses') is not null),
  ('20270103120000_social_post_location',          exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'posts' and column_name = 'location_name')),
  ('20270104120000_social_story_photo_stickers',   to_regclass('public.story_photo_stickers') is not null),
  ('20270105120000_social_profile_showcase_reposts', to_regclass('public.social_video_reposts') is not null)
)
select migration, ok from checks order by migration;
