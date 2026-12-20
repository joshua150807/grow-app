-- Training V2 exercise library (Übungsbibliothek), 19.12.2026.
--
-- 1. training_exercises_v2 gets `goals` (Muskelaufbau, Kraft, Dehnung & Mobilität, Rehabilitation)
--    and slots for a picture and a technique video in R2 (`image_key`, `video_key`, keys under
--    `exercises/`, signed by the API; the files come later).
-- 2. The 110 existing system exercises (90 from the A2 catalog, 20 from the Grow plan templates)
--    get goals, difficulty and technique texts (steps, common mistakes, safety note); the update
--    skips exercises that do not exist. `version` stays unchanged: names, muscles and load types do not change, so
--    plans, sessions and their snapshots are unaffected.
-- 3. 65 new system exercises (regeneration, mobility, rehab and missing variants). Same UUIDv5
--    namespace as A2 (c4283e2a-b750-48c6-a890-71cede7c2d0b, name = system_key). Only muscles and
--    equipment of the existing taxonomy, so older app versions understand every value.
-- 4. Backend-only table training_exercise_favorites_v2 (hearts in the library).
--
-- Rollback: docs/training/rollback_training_v2_exercise_library.sql

alter table public.training_exercises_v2
  add column if not exists goals text[] not null default '{}',
  add column if not exists image_key text,
  add column if not exists video_key text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.training_exercises_v2'::regclass
                 and conname = 'training_exercises_v2_goals_check') then
    alter table public.training_exercises_v2
      add constraint training_exercises_v2_goals_check check (
        public.is_training_v2_clean_text_array(goals)
        and goals <@ array['muscle_building', 'strength', 'mobility', 'rehab']::text[]
      );
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.training_exercises_v2'::regclass
                 and conname = 'training_exercises_v2_media_keys_check') then
    alter table public.training_exercises_v2
      add constraint training_exercises_v2_media_keys_check check (
        (image_key is null or (image_key ~ '^exercises/[A-Za-z0-9_./-]+$' and image_key !~ '\.\.' and char_length(image_key) <= 300))
        and (video_key is null or (video_key ~ '^exercises/[A-Za-z0-9_./-]+$' and video_key !~ '\.\.' and char_length(video_key) <= 300))
      );
  end if;
end;
$$;

create index if not exists training_exercises_v2_goals_idx
  on public.training_exercises_v2 using gin (goals)
  where scope = 'system' and status = 'active';

-- No temporary tables: the Supabase SQL editor does not reliably keep them between the
-- statements of one script, so the data sits directly in the statements (like the Grow plan
-- migration 20260730120000).
do $$
begin
  if exists (
    select 1
    from (values
      ('cde5aa7f-dc04-507d-a1f3-82da6d70e47f', 'incline_push_up'),
      ('64a0134b-4fbe-5e94-afc9-676b09954772', 'decline_push_up'),
      ('ec68a46c-0985-5134-8e49-f71178d943d9', 'cable_crossover'),
      ('454daf43-9ed0-5920-9cc6-4f7856fde9b1', 'dumbbell_floor_press'),
      ('c99c88bf-e03b-576a-b475-6b165c2cf0c0', 'dumbbell_shrug'),
      ('1f7878b3-e926-5250-913f-b3cf73f46e08', 'barbell_shrug'),
      ('4430844d-bd20-5d18-89fa-4c3b2538a9b5', 'superman_hold'),
      ('c301d3da-f49e-5361-8539-6d3d902794e0', 'bird_dog'),
      ('3a5efe4c-7cb9-50e8-a6dc-637c78ebd1bf', 'dumbbell_pullover'),
      ('1123d33e-90ad-5255-a0e6-a744541dfce9', 'neutral_grip_lat_pulldown'),
      ('8daa4d5f-d620-5f98-9a4e-8463a1c9b9b0', 'arnold_press'),
      ('2263dc4c-ecd7-5bb1-a3f8-0d3582573c16', 'dumbbell_front_raise'),
      ('3b83d6c7-8384-5f31-b14a-a93296c9b6fd', 'pike_push_up'),
      ('e8549540-63be-50dd-b546-a77b76d4a3b8', 'cable_external_rotation'),
      ('efd42b9a-1e8e-52db-8500-cbc2031ec000', 'side_lying_external_rotation'),
      ('ccf6709b-bfee-5b75-855a-978970810fc0', 'prone_ytw_raise'),
      ('804dec22-8799-5198-9ad8-d768f7a5a729', 'dumbbell_concentration_curl'),
      ('c614ba97-c3d0-5558-aa3b-c4f6e94047c6', 'ez_bar_preacher_curl'),
      ('5a463405-d37c-5d7f-9202-6d847988bace', 'bench_dip'),
      ('3be45a10-c8e3-5ea4-8be8-3472d00ec590', 'diamond_push_up'),
      ('ebf25710-2610-5b9e-9494-680aa398b2e5', 'cable_rope_hammer_curl'),
      ('d7673256-dd08-5e1f-86ef-0e268eaa6f5e', 'dumbbell_wrist_curl'),
      ('b5d6f327-8a84-5cf2-874a-0080b6869841', 'crunch'),
      ('5a4566d2-4478-5295-88ce-c858cd55a7cb', 'dead_bug'),
      ('ff83b4f5-337d-5ba3-afa1-46b9f9ad97e3', 'reverse_crunch'),
      ('84d335a1-ecd5-5393-bfc5-17a1ad01ae64', 'russian_twist'),
      ('d0b105be-6d21-59be-a3ba-0fc65d6a90f8', 'hollow_body_hold'),
      ('0a5509a8-7c5b-5bd9-8b6b-f799cecdfca9', 'cable_pallof_press'),
      ('a54d9bdc-edb2-5786-a8bb-98e4d07be08d', 'mountain_climber'),
      ('b44b2d6e-afee-544e-b4f0-a8ca9c8a0f99', 'mcgill_curl_up'),
      ('fa395b26-999b-595e-8012-8cb43897a735', 'copenhagen_plank'),
      ('9f36ba10-f6a9-5130-a4ad-60a14ba83e86', 'bodyweight_squat'),
      ('5dd18a70-088d-5dcd-bfa9-79698ad02f9e', 'reverse_lunge'),
      ('f0a616e7-4e88-501e-ab2c-aefa77168400', 'wall_sit'),
      ('3b3901b6-a799-571d-8267-4df15fffbd6f', 'single_leg_calf_raise'),
      ('9c599974-eca7-53d8-8111-5a024a24fc86', 'dumbbell_sumo_squat'),
      ('9ed3e506-d6d3-5d79-9cf8-d7a7a601bdc8', 'step_down'),
      ('012c06e3-9eeb-58b8-99ee-679e16c63d44', 'cable_pull_through'),
      ('6f187f14-1f7b-5227-8ecf-252123cb55f5', 'cable_glute_kickback'),
      ('a9ebd6d6-5c2a-5278-8826-9243e45334f4', 'single_leg_glute_bridge'),
      ('a6dc0b94-9f3b-55c6-8f79-0009e934f622', 'clamshell'),
      ('86a8a879-24fd-5dce-9d92-409d3c6c96a1', 'side_lying_hip_abduction'),
      ('2ebdb43b-497d-57d4-b919-01196b424309', 'eccentric_heel_drop'),
      ('4b07d99e-399c-56f3-8b3e-ff7d2bfbf1c9', 'walking'),
      ('e2761bd4-c9f7-5b4d-85f2-5be96171af9b', 'jumping_jack'),
      ('6071bc1a-d973-5b6d-ab83-66b82aa264f5', 'burpee'),
      ('6bbfc4db-b150-5343-8803-50dd147440b8', 'worlds_greatest_stretch'),
      ('09b7ff7b-d0f1-528f-9fda-ecdc43fd6707', 'hip_circles'),
      ('bd33dc7f-aca5-5901-ab1c-9a75f211fa68', 'arm_circles'),
      ('919c36ea-964a-522e-968f-231f678f362e', 'thread_the_needle'),
      ('51ee0434-ed18-5385-9849-8f58b5b10056', 'scapular_push_up'),
      ('8a298261-c40f-5782-8412-61be05d0dcce', 'neck_mobility'),
      ('4634952f-081c-5205-bfc1-44fafac0d45f', 'wrist_mobility'),
      ('e9bfea7b-201d-5044-af95-0ede03a8209a', 'single_leg_balance'),
      ('53f3d34f-14d9-569d-8e29-02e30f228765', 'diaphragmatic_breathing'),
      ('8ca0d3d2-505e-5d68-94cb-25cacf85edb1', 'legs_up_the_wall'),
      ('ec6e500c-44ff-5126-9d1f-7017d5794575', 'childs_pose'),
      ('57f03958-71f0-5b2e-80d8-1420a0969313', 'cobra_stretch'),
      ('213fc4d4-7778-5f16-a272-17cb6605f427', 'pigeon_stretch'),
      ('f086980e-17cd-5a5a-84ad-951e771bdddd', 'couch_stretch'),
      ('c0936f30-9ed8-5c1c-9545-02b27947c7f9', 'triceps_stretch'),
      ('43bf55f2-60c1-5ee6-8c2e-d6222acedcfd', 'cross_body_shoulder_stretch'),
      ('3b87858d-5ae0-5ec3-978d-81f669bd6476', 'upper_trap_stretch'),
      ('0edbd2fd-8f1b-577b-8686-ac31a794e054', 'forearm_stretch'),
      ('61b1dee7-2fd7-59cf-a358-f51a04b4c0f1', 'supine_spinal_twist')
    ) as expected(id, system_key)
    join public.training_exercises_v2 exercise on exercise.system_key = expected.system_key
    where exercise.id <> expected.id::uuid
  ) then
    raise exception 'exercise library: system_key is already assigned to a different id' using errcode = '55000';
  end if;
end;
$$;

insert into public.training_exercises_v2 (
  id, scope, owner_user_id, system_key, status, category, load_type, name,
  main_muscle, supporting_muscles, is_home, is_gym, is_bodyweight, equipment
)
select v.id::uuid, 'system', null, v.system_key, 'active', v.category, v.load_type, v.name,
  v.main_muscle, v.supporting_muscles::text[], v.is_home, v.is_gym, v.is_bodyweight, v.equipment::text[]
from (values
  ('cde5aa7f-dc04-507d-a1f3-82da6d70e47f','incline_push_up','Liegestütz erhöht','strength','bodyweight_only','chest','{triceps,front_delts}','{bench}',true,true,true),
  ('64a0134b-4fbe-5e94-afc9-676b09954772','decline_push_up','Liegestütz mit erhöhten Füßen','strength','bodyweight_only','chest','{front_delts,triceps}','{bench}',true,true,true),
  ('ec68a46c-0985-5134-8e49-f71178d943d9','cable_crossover','Cable Crossover','strength','total_weight','chest','{front_delts}','{cable}',false,true,false),
  ('454daf43-9ed0-5920-9cc6-4f7856fde9b1','dumbbell_floor_press','Bodendrücken mit Kurzhanteln','strength','per_hand','chest','{triceps,front_delts}','{dumbbell,mat}',true,true,false),
  ('c99c88bf-e03b-576a-b475-6b165c2cf0c0','dumbbell_shrug','Schulterheben mit Kurzhanteln','strength','per_hand','traps','{forearms}','{dumbbell}',true,true,false),
  ('1f7878b3-e926-5250-913f-b3cf73f46e08','barbell_shrug','Schulterheben mit Langhantel','strength','total_weight','traps','{forearms}','{barbell}',false,true,false),
  ('4430844d-bd20-5d18-89fa-4c3b2538a9b5','superman_hold','Superman','strength','no_weight_tracking','lower_back','{glutes,upper_back}','{mat}',true,true,true),
  ('c301d3da-f49e-5361-8539-6d3d902794e0','bird_dog','Bird Dog','strength','no_weight_tracking','lower_back','{glutes,abs}','{mat}',true,true,true),
  ('3a5efe4c-7cb9-50e8-a6dc-637c78ebd1bf','dumbbell_pullover','Überzüge mit Kurzhantel','strength','total_weight','lats','{chest,triceps}','{dumbbell,bench}',true,true,false),
  ('1123d33e-90ad-5255-a0e6-a744541dfce9','neutral_grip_lat_pulldown','Latzug mit engem Griff','strength','total_weight','lats','{biceps,upper_back}','{cable}',false,true,false),
  ('8daa4d5f-d620-5f98-9a4e-8463a1c9b9b0','arnold_press','Arnold Press','strength','per_hand','front_delts','{side_delts,triceps}','{dumbbell,bench}',true,true,false),
  ('2263dc4c-ecd7-5bb1-a3f8-0d3582573c16','dumbbell_front_raise','Frontheben mit Kurzhanteln','strength','per_hand','front_delts','{}','{dumbbell}',true,true,false),
  ('3b83d6c7-8384-5f31-b14a-a93296c9b6fd','pike_push_up','Pike Push-up','strength','bodyweight_only','front_delts','{triceps,side_delts}','{}',true,true,true),
  ('e8549540-63be-50dd-b546-a77b76d4a3b8','cable_external_rotation','Außenrotation am Kabelzug','strength','per_side','rear_delts','{upper_back}','{cable}',false,true,false),
  ('efd42b9a-1e8e-52db-8500-cbc2031ec000','side_lying_external_rotation','Außenrotation seitlich liegend','strength','per_hand','rear_delts','{}','{dumbbell,mat}',true,true,false),
  ('ccf6709b-bfee-5b75-855a-978970810fc0','prone_ytw_raise','Y-T-W-Heben bäuchlings','strength','no_weight_tracking','rear_delts','{upper_back,traps}','{mat}',true,true,true),
  ('804dec22-8799-5198-9ad8-d768f7a5a729','dumbbell_concentration_curl','Konzentrationscurls','strength','per_side','biceps','{}','{dumbbell,bench}',true,true,false),
  ('c614ba97-c3d0-5558-aa3b-c4f6e94047c6','ez_bar_preacher_curl','Scottcurls mit SZ-Stange','strength','total_weight','biceps','{forearms}','{ez_bar,bench}',false,true,false),
  ('5a463405-d37c-5d7f-9202-6d847988bace','bench_dip','Dips an der Bank','strength','bodyweight_only','triceps','{chest,front_delts}','{bench}',true,true,true),
  ('3be45a10-c8e3-5ea4-8be8-3472d00ec590','diamond_push_up','Enge Liegestütze','strength','bodyweight_only','triceps','{chest,front_delts}','{}',true,true,true),
  ('ebf25710-2610-5b9e-9494-680aa398b2e5','cable_rope_hammer_curl','Hammercurls am Kabelzug','strength','total_weight','biceps','{forearms}','{cable}',false,true,false),
  ('d7673256-dd08-5e1f-86ef-0e268eaa6f5e','dumbbell_wrist_curl','Unterarmcurls mit Kurzhanteln','strength','per_hand','forearms','{}','{dumbbell,bench}',true,true,false),
  ('b5d6f327-8a84-5cf2-874a-0080b6869841','crunch','Crunch','strength','no_weight_tracking','abs','{}','{mat}',true,true,true),
  ('5a4566d2-4478-5295-88ce-c858cd55a7cb','dead_bug','Dead Bug','strength','no_weight_tracking','abs','{obliques,hip_flexors}','{mat}',true,true,true),
  ('ff83b4f5-337d-5ba3-afa1-46b9f9ad97e3','reverse_crunch','Reverse Crunch','strength','no_weight_tracking','abs','{hip_flexors}','{mat}',true,true,true),
  ('84d335a1-ecd5-5393-bfc5-17a1ad01ae64','russian_twist','Russian Twist','strength','total_weight','obliques','{abs}','{mat}',true,true,false),
  ('d0b105be-6d21-59be-a3ba-0fc65d6a90f8','hollow_body_hold','Hollow Hold','strength','no_weight_tracking','abs','{hip_flexors}','{mat}',true,true,true),
  ('0a5509a8-7c5b-5bd9-8b6b-f799cecdfca9','cable_pallof_press','Pallof Press','strength','per_side','obliques','{abs}','{cable}',false,true,false),
  ('a54d9bdc-edb2-5786-a8bb-98e4d07be08d','mountain_climber','Mountain Climber','cardio','no_weight_tracking','abs','{hip_flexors,front_delts}','{}',true,true,true),
  ('b44b2d6e-afee-544e-b4f0-a8ca9c8a0f99','mcgill_curl_up','McGill Curl-up','strength','no_weight_tracking','abs','{}','{mat}',true,true,true),
  ('fa395b26-999b-595e-8012-8cb43897a735','copenhagen_plank','Copenhagen Plank','strength','no_weight_tracking','adductors','{obliques}','{bench}',true,true,true),
  ('9f36ba10-f6a9-5130-a4ad-60a14ba83e86','bodyweight_squat','Kniebeuge ohne Gewicht','strength','bodyweight_only','quadriceps','{glutes,hamstrings}','{}',true,true,true),
  ('5dd18a70-088d-5dcd-bfa9-79698ad02f9e','reverse_lunge','Ausfallschritt rückwärts','strength','bodyweight_only','quadriceps','{glutes,hamstrings}','{}',true,true,true),
  ('f0a616e7-4e88-501e-ab2c-aefa77168400','wall_sit','Wandsitzen','strength','no_weight_tracking','quadriceps','{glutes}','{}',true,true,true),
  ('3b3901b6-a799-571d-8267-4df15fffbd6f','single_leg_calf_raise','Einbeiniges Wadenheben','strength','bodyweight_only','calves','{}','{}',true,true,true),
  ('9c599974-eca7-53d8-8111-5a024a24fc86','dumbbell_sumo_squat','Sumo-Kniebeuge mit Kurzhantel','strength','total_weight','adductors','{glutes,quadriceps}','{dumbbell}',true,true,false),
  ('9ed3e506-d6d3-5d79-9cf8-d7a7a601bdc8','step_down','Step-down','strength','bodyweight_only','quadriceps','{glutes}','{plyo_box}',true,true,true),
  ('012c06e3-9eeb-58b8-99ee-679e16c63d44','cable_pull_through','Pull-through am Kabelzug','strength','total_weight','glutes','{hamstrings}','{cable}',false,true,false),
  ('6f187f14-1f7b-5227-8ecf-252123cb55f5','cable_glute_kickback','Kickbacks am Kabelzug','strength','per_side','glutes','{hamstrings}','{cable}',false,true,false),
  ('a9ebd6d6-5c2a-5278-8826-9243e45334f4','single_leg_glute_bridge','Einbeinige Glute Bridge','strength','bodyweight_only','glutes','{hamstrings}','{mat}',true,true,true),
  ('a6dc0b94-9f3b-55c6-8f79-0009e934f622','clamshell','Clamshell','strength','no_weight_tracking','abductors','{glutes}','{mat}',true,true,true),
  ('86a8a879-24fd-5dce-9d92-409d3c6c96a1','side_lying_hip_abduction','Beinheben seitlich liegend','strength','no_weight_tracking','abductors','{glutes}','{mat}',true,true,true),
  ('2ebdb43b-497d-57d4-b919-01196b424309','eccentric_heel_drop','Exzentrisches Fersenabsenken','strength','bodyweight_only','calves','{}','{}',true,true,true),
  ('4b07d99e-399c-56f3-8b3e-ff7d2bfbf1c9','walking','Spazierengehen','cardio','no_weight_tracking',null,'{}','{}',true,false,true),
  ('e2761bd4-c9f7-5b4d-85f2-5be96171af9b','jumping_jack','Hampelmann','cardio','no_weight_tracking',null,'{}','{}',true,true,true),
  ('6071bc1a-d973-5b6d-ab83-66b82aa264f5','burpee','Burpee','cardio','no_weight_tracking',null,'{}','{}',true,true,true),
  ('6bbfc4db-b150-5343-8803-50dd147440b8','worlds_greatest_stretch','World''s Greatest Stretch','mobility','no_weight_tracking',null,'{}','{}',true,true,false),
  ('09b7ff7b-d0f1-528f-9fda-ecdc43fd6707','hip_circles','Hüftkreisen','mobility','no_weight_tracking',null,'{}','{}',true,true,false),
  ('bd33dc7f-aca5-5901-ab1c-9a75f211fa68','arm_circles','Armkreisen','mobility','no_weight_tracking',null,'{}','{}',true,true,false),
  ('919c36ea-964a-522e-968f-231f678f362e','thread_the_needle','Thread the Needle','mobility','no_weight_tracking',null,'{}','{mat}',true,true,false),
  ('51ee0434-ed18-5385-9849-8f58b5b10056','scapular_push_up','Schulterblatt-Liegestütz','strength','bodyweight_only','upper_back','{chest}','{}',true,true,true),
  ('8a298261-c40f-5782-8412-61be05d0dcce','neck_mobility','Nackenmobilisation','mobility','no_weight_tracking',null,'{}','{}',true,true,false),
  ('4634952f-081c-5205-bfc1-44fafac0d45f','wrist_mobility','Handgelenk-Mobilisation','mobility','no_weight_tracking',null,'{}','{}',true,true,false),
  ('e9bfea7b-201d-5044-af95-0ede03a8209a','single_leg_balance','Einbeinstand','mobility','no_weight_tracking',null,'{}','{}',true,true,false),
  ('53f3d34f-14d9-569d-8e29-02e30f228765','diaphragmatic_breathing','Bauchatmung','mobility','no_weight_tracking',null,'{}','{mat}',true,true,false),
  ('8ca0d3d2-505e-5d68-94cb-25cacf85edb1','legs_up_the_wall','Beine an der Wand','mobility','no_weight_tracking',null,'{}','{mat}',true,true,false),
  ('ec6e500c-44ff-5126-9d1f-7017d5794575','childs_pose','Kindhaltung','stretching','no_weight_tracking','lats','{lower_back}','{mat}',true,true,false),
  ('57f03958-71f0-5b2e-80d8-1420a0969313','cobra_stretch','Kobra','stretching','no_weight_tracking','abs','{hip_flexors}','{mat}',true,true,false),
  ('213fc4d4-7778-5f16-a272-17cb6605f427','pigeon_stretch','Taube','stretching','no_weight_tracking','glutes','{hip_flexors}','{mat}',true,true,false),
  ('f086980e-17cd-5a5a-84ad-951e771bdddd','couch_stretch','Couch Stretch','stretching','no_weight_tracking','quadriceps','{hip_flexors}','{mat}',true,true,false),
  ('c0936f30-9ed8-5c1c-9545-02b27947c7f9','triceps_stretch','Trizepsdehnung','stretching','no_weight_tracking','triceps','{}','{}',true,true,false),
  ('43bf55f2-60c1-5ee6-8c2e-d6222acedcfd','cross_body_shoulder_stretch','Schulterdehnung vor dem Körper','stretching','no_weight_tracking','rear_delts','{}','{}',true,true,false),
  ('3b87858d-5ae0-5ec3-978d-81f669bd6476','upper_trap_stretch','Nackendehnung','stretching','no_weight_tracking','traps','{}','{}',true,true,false),
  ('0edbd2fd-8f1b-577b-8686-ac31a794e054','forearm_stretch','Unterarmdehnung','stretching','no_weight_tracking','forearms','{}','{}',true,true,false),
  ('61b1dee7-2fd7-59cf-a358-f51a04b4c0f1','supine_spinal_twist','Liegende Drehdehnung','stretching','no_weight_tracking','obliques','{lower_back,glutes}','{mat}',true,true,false)
) as v(id, system_key, name, category, load_type, main_muscle, supporting_muscles, equipment, is_home, is_gym, is_bodyweight)
on conflict (id) do update
  set status = 'active', updated_at = now()
  where training_exercises_v2.status = 'unpublished';  -- re-applied after the rollback

update public.training_exercises_v2 exercise
set goals = content.goals::text[],
    difficulty = content.difficulty,
    execution_instructions = content.execution_instructions,
    common_mistakes = content.common_mistakes,
    safety_notes = content.safety_notes,
    updated_at = now()
from (values
  ('barbell_back_squat','{muscle_building,strength}','intermediate','Stange auf dem oberen Rücken ablegen, Füße schulterbreit, Zehen leicht nach außen.
Tief einatmen, Bauch fest anspannen und die Hüfte nach hinten unten bewegen.
Knie zeigen in Richtung der Zehen; so tief gehen, wie du den Rücken gerade halten kannst.
Über die ganze Fußsohle kraftvoll nach oben drücken und oben ausatmen.','Knie fallen nach innen.
Fersen heben sich vom Boden.
Der untere Rücken rundet sich am tiefsten Punkt.','Immer im Rack mit eingestellten Sicherheitsablagen trainieren.'),
  ('barbell_front_squat','{muscle_building,strength}','advanced','Stange vorne auf den Schultern ablegen, Ellbogen hoch und nach vorne.
Oberkörper aufrecht halten und gerade nach unten sitzen.
Bis mindestens parallel absenken, Ellbogen bleiben oben.
Aus den Beinen hochdrücken, ohne nach vorne zu kippen.','Ellbogen sinken ab, die Stange rollt nach vorne.
Gewicht verlagert sich auf die Zehen.','Lass die Stange im Notfall nach vorne fallen und tritt zurück; Sicherheitsablagen einstellen.'),
  ('goblet_squat','{muscle_building}','beginner','Kurzhantel senkrecht vor der Brust halten, Füße etwas weiter als schulterbreit.
Brust aufrecht, Hüfte nach hinten unten absenken.
Ellbogen innen an den Knien vorbeiführen, Fersen bleiben am Boden.
Kraftvoll nach oben drücken.','Oberkörper kippt nach vorne.
Zu schnelles Absenken ohne Kontrolle.','Gut geeignet, um die Kniebeuge zu lernen. Bei Knieschmerzen nur bis zur schmerzfreien Tiefe gehen.'),
  ('smith_machine_squat','{muscle_building}','beginner','Stange auf dem oberen Rücken, Füße leicht vor der Stange platzieren.
Stange entriegeln, kontrolliert absenken.
Bis die Oberschenkel etwa parallel sind, Knie Richtung Zehen.
Hochdrücken und oben wieder einhaken.','Füße zu weit hinten, dadurch Druck auf die Knie.
Stange nicht gesichert vor dem Aussteigen.','Sicherheitsstopper auf eine Höhe knapp unter deinem tiefsten Punkt einstellen.'),
  ('hack_squat_machine','{muscle_building}','beginner','Rücken und Schultern fest an die Polster legen, Füße schulterbreit auf der Plattform.
Sicherung lösen und langsam nach unten gehen.
Knie zeigen Richtung Zehen, Rücken bleibt am Polster.
Über die Fersen hochdrücken, Knie oben nicht ganz durchstrecken.','Knie schnappen oben durch.
Gesäß löst sich am tiefsten Punkt vom Polster.','Vor dem Aussteigen immer die Sicherung einlegen.'),
  ('leg_press','{muscle_building}','beginner','Rücken flach ans Polster, Füße hüftbreit mittig auf der Plattform.
Sicherung lösen und die Plattform kontrolliert zu dir absenken.
Bis die Knie etwa 90 Grad gebeugt sind, Gesäß bleibt unten.
Plattform wegdrücken, Knie oben leicht gebeugt lassen.','Knie oben komplett durchgestreckt.
Becken rollt unten vom Polster ab.','Nie mit gestreckten, blockierten Knien arbeiten; das Gewicht immer mit der Sicherung ablegen.'),
  ('dumbbell_bulgarian_split_squat','{muscle_building}','intermediate','Hinteren Fuß auf eine Bank legen, vorderer Fuß gut einen großen Schritt davor.
Kurzhanteln seitlich halten, Oberkörper leicht nach vorne geneigt.
Senkrecht nach unten gehen, bis das hintere Knie fast den Boden berührt.
Über die vordere Ferse hochdrücken. Alle Wiederholungen, dann Seite wechseln.','Vorderer Fuß zu nah an der Bank.
Vorderes Knie knickt nach innen.','Erst ohne Gewicht üben, bis das Gleichgewicht sicher ist.'),
  ('dumbbell_walking_lunge','{muscle_building}','intermediate','Aufrecht stehen, Kurzhanteln seitlich halten.
Großen Schritt nach vorne machen und beide Knie beugen.
Hinteres Knie kurz über dem Boden, vorderes Knie über dem Fuß.
Über das vordere Bein hochdrücken und direkt den nächsten Schritt setzen.','Zu kurze Schritte, dadurch rutscht das Knie weit über die Zehen.
Oberkörper fällt nach vorne.','Auf genug Platz und rutschfesten Boden achten.'),
  ('dumbbell_step_up','{muscle_building}','intermediate','Vor eine stabile Box stellen, Kurzhanteln seitlich halten.
Einen Fuß ganz auf die Box setzen.
Über das obere Bein hochdrücken, ohne mit dem hinteren Fuß abzustoßen.
Kontrolliert wieder absteigen.','Mit dem unteren Bein abfedern.
Knie des oberen Beins kippt nach innen.','Box-Höhe so wählen, dass das Knie oben nicht höher als die Hüfte ist.'),
  ('leg_extension','{muscle_building}','beginner','Rücken an die Lehne, Knie auf Höhe des Drehpunkts, Polster über den Knöcheln.
Beine kontrolliert strecken, oben kurz anspannen.
Langsam wieder absenken.','Mit Schwung arbeiten.
Gesäß hebt sich vom Sitz.','Bei Knieproblemen nur im schmerzfreien Bereich und mit leichtem Gewicht trainieren.'),
  ('conventional_deadlift','{muscle_building,strength}','advanced','Füße hüftbreit, Stange über der Fußmitte, schulterbreit greifen.
Hüfte senken, Brust raus, Rücken gerade, Stange an die Schienbeine.
Tief einatmen, Bauch anspannen und die Stange am Körper entlang nach oben ziehen.
Oben Hüfte und Knie strecken, dann kontrolliert gleichen Weg zurück.','Runder Rücken beim Anheben.
Stange entfernt sich vom Körper.
Oben ins Hohlkreuz lehnen.','Bei Rückenschmerzen sofort abbrechen; Technik mit leichtem Gewicht lernen.'),
  ('sumo_deadlift','{muscle_building,strength}','advanced','Weiter Stand, Zehen nach außen, Hände innen zwischen den Beinen.
Knie nach außen drücken, Hüfte senken, Rücken gerade.
Boden wegdrücken und die Stange senkrecht hochziehen.
Oben Hüfte strecken, kontrolliert absetzen.','Knie fallen nach innen.
Hüfte schießt zuerst hoch.','Hüftbeweglichkeit vorher aufwärmen; bei Leistenschmerzen Stand enger wählen.'),
  ('trap_bar_deadlift','{muscle_building,strength}','intermediate','In die Mitte der Trap Bar stellen, Griffe seitlich fassen.
Hüfte senken, Rücken gerade, Blick nach vorne.
Aus den Beinen hochdrücken, bis du aufrecht stehst.
Kontrolliert wieder absenken.','Schultern hängen nach vorne.
Rücken rundet sich unten.','Gute Alternative zum klassischen Kreuzheben, weil der Rücken weniger belastet wird.'),
  ('barbell_romanian_deadlift','{muscle_building,strength}','intermediate','Stange schulterbreit halten, Knie leicht gebeugt.
Hüfte nach hinten schieben, Stange nah an den Beinen nach unten gleiten lassen.
Bis du eine deutliche Dehnung hinten im Oberschenkel spürst, Rücken bleibt gerade.
Hüfte nach vorne schieben und aufrichten.','Knie werden zu stark gebeugt (wird zur Kniebeuge).
Rücken rundet sich am tiefsten Punkt.','Nur so tief gehen, wie der Rücken gerade bleibt.'),
  ('dumbbell_romanian_deadlift','{muscle_building}','beginner','Kurzhanteln vor den Oberschenkeln, Knie leicht gebeugt.
Hüfte nach hinten schieben, Hanteln an den Beinen entlang absenken.
Dehnung im hinteren Oberschenkel spüren, Rücken gerade.
Hüfte nach vorne bringen und aufrichten.','Hanteln entfernen sich vom Körper.
Blick nach oben, dadurch Hohlkreuz im Nacken.','Langsam absenken; die Dehnung soll deutlich, aber nicht schmerzhaft sein.'),
  ('barbell_good_morning','{muscle_building,strength}','advanced','Stange auf dem oberen Rücken wie bei der Kniebeuge.
Knie leicht beugen, Hüfte nach hinten schieben, Oberkörper nach vorne neigen.
Bis der Oberkörper fast waagerecht ist, Rücken gerade.
Über die Hüfte wieder aufrichten.','Zu schweres Gewicht.
Runder Rücken.','Mit sehr leichtem Gewicht beginnen; nicht für Rückenschmerz-Phasen geeignet.'),
  ('barbell_hip_thrust','{muscle_building,strength}','intermediate','Oberer Rücken an einer Bank, Stange gepolstert über der Hüfte.
Füße hüftbreit, Knie etwa 90 Grad.
Hüfte nach oben drücken, bis Oberkörper und Oberschenkel eine Linie bilden.
Oben das Gesäß fest anspannen, dann kontrolliert absenken.','Hohlkreuz statt Hüftstreckung.
Füße zu weit weg, dadurch arbeiten die Beinbeuger mehr.','Ein Polster für die Stange schützt die Hüftknochen.'),
  ('smith_machine_hip_thrust','{muscle_building}','beginner','Oberer Rücken an der Bank, Stange der Multipresse über der Hüfte.
Füße hüftbreit, Stange entriegeln.
Hüfte hochdrücken, oben das Gesäß anspannen.
Kontrolliert absenken.','Kinn zur Decke, dadurch Hohlkreuz.
Zu schnelles Absenken.','Polster verwenden und die Stopper niedrig einstellen.'),
  ('bodyweight_glute_bridge','{muscle_building,rehab}','beginner','Auf den Rücken legen, Knie gebeugt, Füße hüftbreit.
Bauch leicht anspannen und das Becken nach oben drücken.
Oben kurz halten und das Gesäß anspannen.
Langsam Wirbel für Wirbel absenken.','Hohlkreuz statt Gesäßarbeit.
Knie fallen nach außen oder innen.','Sehr gelenkschonend; gut geeignet nach Rücken- oder Knieproblemen (in Absprache mit Arzt oder Physio).'),
  ('lying_leg_curl','{muscle_building}','beginner','Bäuchlings auf die Maschine, Polster über den Fersen, Knie knapp über der Bank.
Fersen Richtung Gesäß ziehen.
Oben kurz halten, langsam zurück.','Hüfte hebt sich von der Bank.
Schwung aus dem Rücken.','Bewegung langsam ausführen, besonders beim Absenken.'),
  ('seated_leg_curl','{muscle_building}','beginner','Hinsetzen, Knie am Drehpunkt, Oberschenkelpolster fest.
Unterschenkel nach unten hinten ziehen.
Kurz halten und langsam zurück.','Gewicht schlägt oben an.
Oberkörper lehnt sich nach hinten.','Oberschenkelpolster gut fixieren, damit die Knie stabil bleiben.'),
  ('back_extension','{muscle_building}','beginner','Hüfte knapp über dem Polster, Füße fest fixiert.
Oberkörper mit geradem Rücken nach unten neigen.
Über Gesäß und unteren Rücken bis zur Linie mit den Beinen aufrichten.','Überstrecken ins Hohlkreuz.
Schwung holen.','Oben nicht über die gerade Linie hinausgehen.'),
  ('standing_calf_raise_machine','{muscle_building}','beginner','Schultern unter die Polster, Fußballen auf die Kante.
Fersen langsam unter die Kante absenken.
So hoch wie möglich auf die Zehen drücken und kurz halten.','Kleine, schnelle Wippbewegungen.
Knie beugen sich mit.','Volle Bewegung und kurze Pause unten schonen die Achillessehne.'),
  ('seated_calf_raise_machine','{muscle_building}','beginner','Hinsetzen, Polster auf die Oberschenkel, Fußballen auf die Kante.
Fersen absenken, bis die Wade gedehnt ist.
Fersen hochdrücken, oben halten.','Zu kleine Bewegung.
Hüpfen am tiefsten Punkt.','Langsam absenken und unten kurz pausieren.'),
  ('hip_abduction_machine','{muscle_building}','beginner','Hinsetzen, Polster außen an den Knien.
Beine kontrolliert nach außen drücken.
Kurz halten, langsam zurück.','Mit Schwung arbeiten.
Gewicht knallt zurück.','Mit leichtem Gewicht beginnen; die Bewegung ist klein.'),
  ('hip_adduction_machine','{muscle_building}','beginner','Hinsetzen, Polster innen an den Knien.
Beine kontrolliert zusammendrücken.
Langsam wieder öffnen.','Zu große Startposition (zu weit geöffnet).
Ruckartige Bewegung.','Startweite nur so groß wählen, wie es sich angenehm anfühlt.'),
  ('barbell_bench_press','{muscle_building,strength}','intermediate','Auf die Bank legen, Augen unter der Stange, Füße fest am Boden.
Schulterblätter zusammen und nach unten ziehen, etwas breiter als schulterbreit greifen.
Stange kontrolliert zur unteren Brust absenken, Ellbogen etwa 45 Grad vom Körper.
Stange nach oben drücken, bis die Arme gestreckt sind.','Stange prallt von der Brust ab.
Gesäß hebt sich von der Bank.
Ellbogen zeigen ganz zur Seite.','Bei schwerem Gewicht immer mit Sicherungspartner oder Sicherheitsablagen trainieren.'),
  ('incline_barbell_bench_press','{muscle_building,strength}','intermediate','Bank auf etwa 30 Grad stellen, Schulterblätter zurückziehen.
Stange etwas breiter als schulterbreit greifen und ausheben.
Zur oberen Brust absenken.
Nach oben drücken.','Bank zu steil, dann arbeiten vor allem die Schultern.
Rücken wird stark überstreckt.','Mit Partner oder Sicherheitsablagen trainieren.'),
  ('close_grip_bench_press','{muscle_building,strength}','intermediate','Schulterbreit greifen, Ellbogen nah am Körper.
Stange zur unteren Brust absenken.
Mit dem Trizeps nach oben drücken.','Griff zu eng, dadurch Druck auf die Handgelenke.
Ellbogen gehen nach außen.','Handgelenke gerade halten; bei Beschwerden Griff minimal breiter wählen.'),
  ('dumbbell_bench_press','{muscle_building}','beginner','Mit Kurzhanteln auf die Bank legen, Hanteln auf Brusthöhe.
Schulterblätter zurückziehen, Füße fest am Boden.
Hanteln nach oben drücken, oben nicht aneinanderschlagen.
Langsam bis auf Brusthöhe absenken.','Hanteln zu tief absenken.
Handgelenke knicken ab.','Hanteln beim Ablegen zuerst auf die Oberschenkel bringen, nicht seitlich fallen lassen.'),
  ('incline_dumbbell_bench_press','{muscle_building}','beginner','Bank auf 30 Grad, Hanteln auf Höhe der oberen Brust.
Nach oben drücken, leicht zueinander.
Kontrolliert absenken.','Bank zu steil.
Ellbogen ganz zur Seite.','Gewicht so wählen, dass du jede Wiederholung kontrolliert absenken kannst.'),
  ('dumbbell_fly','{muscle_building}','intermediate','Auf der Bank liegen, Hanteln über der Brust, Ellbogen leicht gebeugt.
Arme im Bogen seitlich absenken, bis die Brust gedehnt ist.
Im gleichen Bogen wieder zusammenführen.','Arme werden gestreckt, dadurch Druck auf die Ellbogen.
Zu tief absenken.','Leichtes Gewicht wählen; die Schulter darf nicht schmerzen.'),
  ('chest_press_machine','{muscle_building}','beginner','Sitz so einstellen, dass die Griffe auf Brusthöhe sind.
Rücken an die Lehne, Schulterblätter zurück.
Griffe nach vorne drücken, Arme fast strecken.
Langsam zurückführen.','Schultern ziehen nach vorne.
Gewicht schlägt hinten an.','Gute Übung für Einsteiger, weil die Bewegung geführt ist.'),
  ('pec_deck','{muscle_building}','beginner','Sitz auf Brusthöhe der Griffe einstellen.
Arme leicht gebeugt im Bogen vor der Brust zusammenführen.
Kurz anspannen und langsam öffnen.','Zu weite Öffnung nach hinten.
Kopf schiebt nach vorne.','Nur so weit öffnen, wie die Schulter sich gut anfühlt.'),
  ('push_up','{muscle_building}','beginner','Hände etwas breiter als schulterbreit, Körper bildet eine gerade Linie.
Bauch und Gesäß anspannen.
Brust bis knapp über den Boden absenken, Ellbogen etwa 45 Grad.
Kraftvoll nach oben drücken.','Hüfte hängt durch.
Nur halbe Bewegung.','Zu schwer? Hände erhöht auf eine Bank stellen oder auf den Knien beginnen.'),
  ('parallel_bar_dip','{muscle_building,strength}','intermediate','Am Barren abstützen, Arme gestreckt, Schultern tief.
Ellbogen beugen und den Körper absenken, bis die Oberarme etwa waagerecht sind.
Nach oben drücken, bis die Arme gestreckt sind.','Zu tief absenken.
Schultern ziehen zu den Ohren.','Bei Schulterschmerzen nicht weiter als bis zur Waagerechten gehen.'),
  ('barbell_overhead_press','{muscle_building,strength}','intermediate','Stange vorne auf Schulterhöhe, schulterbreit greifen.
Bauch und Gesäß anspannen.
Stange gerade nach oben drücken, Kopf kurz nach hinten nehmen.
Oben Kopf unter die Stange bringen, dann kontrolliert absenken.','Starkes Hohlkreuz.
Stange wandert nach vorne.','Gesäß angespannt halten, um den unteren Rücken zu schützen.'),
  ('dumbbell_shoulder_press','{muscle_building}','beginner','Aufrecht sitzen, Hanteln auf Schulterhöhe.
Nach oben drücken, bis die Arme fast gestreckt sind.
Langsam auf Schulterhöhe absenken.','Rücken löst sich von der Lehne.
Hanteln schlagen oben zusammen.','Bei Schulterbeschwerden Hände leicht nach innen drehen (neutraler Griff).'),
  ('shoulder_press_machine','{muscle_building}','beginner','Sitz so einstellen, dass die Griffe auf Schulterhöhe sind.
Griffe nach oben drücken.
Kontrolliert zurückführen.','Ellbogen ganz durchdrücken.
Schwung aus den Beinen.','Geführte Bewegung, gut für den Einstieg.'),
  ('dumbbell_lateral_raise','{muscle_building}','beginner','Aufrecht stehen, Hanteln seitlich, Ellbogen leicht gebeugt.
Arme seitlich bis auf Schulterhöhe heben.
Langsam absenken.','Schwung mit dem Oberkörper.
Schultern ziehen zu den Ohren.','Leichtes Gewicht; die Bewegung kommt aus der Schulter, nicht aus dem Schwung.'),
  ('cable_lateral_raise','{muscle_building}','beginner','Seitlich neben den Kabelzug stellen, Griff unten mit der entfernten Hand.
Arm seitlich bis Schulterhöhe heben.
Langsam zurück. Danach Seite wechseln.','Oberkörper lehnt sich weg.
Ellbogen gestreckt und verkrampft.','Gleichmäßiger Zug schont die Schulter, Gewicht trotzdem leicht wählen.'),
  ('reverse_pec_deck','{muscle_building,rehab}','beginner','Mit der Brust zur Lehne sitzen, Griffe auf Schulterhöhe.
Arme im Bogen nach hinten führen, Schulterblätter zusammen.
Langsam zurück.','Schultern ziehen hoch.
Schwung aus dem Rücken.','Gut für die Haltung und als Ausgleich zu viel Brusttraining.'),
  ('dumbbell_rear_delt_fly','{muscle_building}','beginner','Oberkörper mit geradem Rücken weit nach vorne neigen.
Hanteln mit leicht gebeugten Armen seitlich nach oben führen.
Langsam absenken.','Rücken rundet sich.
Zu schweres Gewicht mit Schwung.','Kann auch sitzend mit aufgestütztem Oberkörper gemacht werden, um den Rücken zu entlasten.'),
  ('cable_face_pull','{muscle_building,rehab}','beginner','Seil am Kabelzug auf Augenhöhe, mit beiden Händen fassen.
Seil Richtung Gesicht ziehen, Ellbogen hoch und nach außen.
Hände enden neben den Ohren, kurz halten, langsam zurück.','Ellbogen zu tief.
Oberkörper lehnt sich weit zurück.','Sehr gut für Schultergesundheit und Haltung.'),
  ('pull_up','{muscle_building,strength}','intermediate','Stange etwas breiter als schulterbreit im Obergriff fassen.
Schultern nach unten ziehen, Bauch anspannen.
Hochziehen, bis das Kinn über der Stange ist.
Kontrolliert ganz nach unten lassen.','Schwung aus den Beinen.
Nur halbe Wiederholungen.','Noch zu schwer? Mit Band, Maschine oder nur dem langsamen Absenken beginnen.'),
  ('chin_up','{muscle_building,strength}','intermediate','Stange schulterbreit im Untergriff fassen.
Schultern nach unten ziehen.
Hochziehen, bis das Kinn über der Stange ist.
Langsam ablassen.','Kopf zur Stange strecken statt den Körper hochzuziehen.
Unten nicht ganz strecken.','Bei Ellbogenbeschwerden Untergriff durch neutralen Griff ersetzen.'),
  ('lat_pulldown','{muscle_building}','beginner','Knie unter die Polster, Stange etwas breiter als schulterbreit fassen.
Brust raus, leicht zurücklehnen.
Stange zur oberen Brust ziehen, Ellbogen nach unten.
Langsam nach oben zurück.','Stange hinter den Kopf ziehen.
Starkes Zurücklehnen mit Schwung.','Immer vor den Kopf ziehen, das schont die Schultern.'),
  ('bent_over_barbell_row','{muscle_building,strength}','intermediate','Stange schulterbreit, Oberkörper etwa 45 Grad nach vorne, Rücken gerade.
Stange zum Bauchnabel ziehen, Ellbogen nah am Körper.
Oben Schulterblätter zusammen, langsam absenken.','Runder Rücken.
Oberkörper richtet sich mit jedem Zug auf.','Bei Rückenbeschwerden lieber brustgestütztes Rudern wählen.'),
  ('one_arm_dumbbell_row','{muscle_building}','beginner','Eine Hand und ein Knie auf der Bank, Rücken gerade.
Hantel mit dem freien Arm Richtung Hüfte ziehen.
Langsam absenken, danach Seite wechseln.','Oberkörper dreht mit.
Hantel wird zur Brust statt zur Hüfte gezogen.','Rücken gerade halten, die Bank stützt den Oberkörper.'),
  ('seated_cable_row','{muscle_building}','beginner','Aufrecht sitzen, Füße an den Stützen, Griff mit gestreckten Armen.
Griff zum Bauch ziehen, Schulterblätter zusammen.
Langsam nach vorne zurück, ohne den Rücken zu runden.','Schwung durch Zurücklehnen.
Schultern ziehen zu den Ohren.','Oberkörper bleibt ruhig, die Arbeit macht der Rücken.'),
  ('chest_supported_row_machine','{muscle_building,rehab}','beginner','Brust fest an das Polster, Griffe fassen.
Griffe nach hinten ziehen, Ellbogen nah am Körper.
Kurz halten, langsam zurück.','Brust löst sich vom Polster.
Bewegung zu klein.','Sehr rückenschonend durch die Brustauflage.'),
  ('straight_arm_cable_pulldown','{muscle_building}','beginner','Vor dem Kabelzug stehen, Stange oben mit gestreckten Armen fassen.
Oberkörper leicht nach vorne, Arme im Bogen bis zu den Oberschenkeln ziehen.
Langsam wieder nach oben führen.','Ellbogen beugen sich stark.
Schwung aus dem Oberkörper.','Leichtes Gewicht, sauberer Bogen.'),
  ('inverted_row','{muscle_building}','beginner','Unter eine Stange auf Hüfthöhe legen, schulterbreit greifen.
Körper gerade wie ein Brett.
Brust zur Stange ziehen, kurz halten, langsam ablassen.','Hüfte hängt durch.
Kinn zur Stange strecken.','Je aufrechter der Körper, desto leichter wird die Übung.'),
  ('barbell_biceps_curl','{muscle_building}','beginner','Aufrecht stehen, Stange schulterbreit im Untergriff.
Ellbogen am Körper, Stange zur Brust beugen.
Langsam absenken.','Schwung aus dem Rücken.
Ellbogen wandern nach vorne.','Bei Handgelenkbeschwerden die SZ-Stange nutzen.'),
  ('dumbbell_biceps_curl','{muscle_building}','beginner','Hanteln seitlich, Handflächen nach vorne.
Hanteln zur Schulter beugen, Ellbogen bleiben am Körper.
Langsam absenken.','Schwung holen.
Nicht ganz absenken.','Gewicht so wählen, dass der Oberkörper ruhig bleibt.'),
  ('dumbbell_hammer_curl','{muscle_building}','beginner','Hanteln seitlich, Handflächen zeigen zueinander.
Hanteln zur Schulter beugen.
Langsam absenken.','Ellbogen schwingen nach vorne.
Handgelenke knicken ab.','Schonend für die Handgelenke durch den neutralen Griff.'),
  ('cable_biceps_curl','{muscle_building}','beginner','Vor dem Kabelzug stehen, Stange unten im Untergriff.
Zur Brust beugen, Ellbogen fest.
Langsam zurück.','Oberkörper lehnt sich zurück.
Ellbogen gehen nach vorne.','Gleichmäßige Spannung über die ganze Bewegung.'),
  ('cable_triceps_pushdown','{muscle_building}','beginner','Vor dem Kabelzug stehen, Seil oder Stange oben fassen.
Ellbogen am Körper, Unterarme nach unten strecken.
Langsam bis auf etwa 90 Grad zurückführen.','Ellbogen bewegen sich nach vorne.
Schultern drücken mit.','Nur die Unterarme bewegen sich.'),
  ('overhead_cable_triceps_extension','{muscle_building}','beginner','Mit dem Rücken zum Kabelzug, Seil über dem Kopf.
Arme nach vorne oben strecken.
Langsam hinter den Kopf zurückführen.','Ellbogen öffnen sich weit.
Hohlkreuz.','Bei Schulterproblemen lieber Trizepsdrücken nach unten wählen.'),
  ('ez_bar_skull_crusher','{muscle_building}','intermediate','Auf der Bank liegen, SZ-Stange über der Brust.
Ellbogen beugen und die Stange Richtung Stirn absenken.
Mit dem Trizeps wieder nach oben strecken.','Ellbogen öffnen sich.
Zu schnell absenken.','Langsam und kontrolliert, der Kopf liegt direkt unter der Stange.'),
  ('dumbbell_overhead_triceps_extension','{muscle_building}','beginner','Kurzhantel mit beiden Händen über den Kopf halten.
Hantel hinter den Kopf absenken, Ellbogen zeigen nach vorne.
Nach oben strecken.','Ellbogen öffnen sich zur Seite.
Hohlkreuz.','Bauch anspannen, damit der untere Rücken stabil bleibt.'),
  ('hanging_leg_raise','{muscle_building}','intermediate','An der Stange hängen, Schultern aktiv.
Beine kontrolliert nach oben heben, Becken leicht einrollen.
Langsam absenken, ohne zu schwingen.','Schwung aus dem ganzen Körper.
Nur die Hüftbeuger arbeiten (Beine hoch ohne Einrollen).','Leichtere Variante: Knie zur Brust ziehen.'),
  ('cable_crunch','{muscle_building}','beginner','Vor dem Kabelzug knien, Seil neben dem Kopf halten.
Oberkörper einrollen, Ellbogen Richtung Knie.
Langsam wieder aufrollen.','Mit den Armen ziehen.
Hüfte bewegt sich statt der Wirbelsäule.','Die Bewegung kommt aus dem Bauch, die Hüfte bleibt ruhig.'),
  ('front_plank','{muscle_building,rehab}','beginner','Auf den Unterarmen abstützen, Ellbogen unter den Schultern.
Körper bildet eine gerade Linie von Kopf bis Ferse.
Bauch und Gesäß anspannen und ruhig weiteratmen.','Hüfte hängt durch.
Gesäß zu hoch.
Luft anhalten.','Lieber kürzer und sauber halten als lang mit Hohlkreuz.'),
  ('side_plank','{muscle_building,rehab}','beginner','Seitlich auf einen Unterarm stützen, Ellbogen unter der Schulter.
Hüfte heben, bis der Körper eine Linie bildet.
Halten, dann Seite wechseln.','Hüfte sinkt ab.
Oberkörper kippt nach vorne.','Leichtere Variante: unteres Knie am Boden lassen.'),
  ('cable_woodchop','{muscle_building}','intermediate','Seitlich zum Kabelzug, Griff oben mit beiden Händen.
Griff diagonal nach unten zur anderen Hüfte ziehen, Rumpf dreht mit.
Kontrolliert zurück, danach Seite wechseln.','Nur mit den Armen ziehen.
Unterer Rücken verdreht sich ruckartig.','Drehung aus dem Oberkörper und der Hüfte, nicht aus dem unteren Rücken.'),
  ('kettlebell_swing','{muscle_building,strength}','intermediate','Kettlebell vor dir, Füße schulterbreit.
Hüfte nach hinten, Kettlebell zwischen den Beinen nach hinten schwingen.
Hüfte explosiv nach vorne strecken, die Kettlebell schwingt bis Brusthöhe.
Mit dem Rückschwung direkt die nächste Wiederholung beginnen.','Kniebeuge statt Hüftbewegung.
Mit den Armen hochheben.','Rücken immer gerade; zuerst die Hüftbewegung ohne Gewicht üben.'),
  ('dumbbell_farmer_carry','{strength}','beginner','Schwere Kurzhanteln seitlich halten.
Aufrecht und mit kurzen Schritten gehen.
Schultern tief, Bauch fest.','Oberkörper neigt sich zur Seite.
Schultern ziehen hoch.','Hanteln kontrolliert absetzen, nicht fallen lassen.'),
  ('landmine_press','{muscle_building}','intermediate','Ende der Langhantel auf Schulterhöhe mit einer Hand halten.
Schräg nach vorne oben drücken.
Langsam zurück, danach Seite wechseln.','Oberkörper dreht weg.
Hohlkreuz.','Schulterfreundliche Alternative zum Drücken über Kopf.'),
  ('landmine_row','{muscle_building}','intermediate','Über der Stange stehen, Oberkörper nach vorne, Rücken gerade.
Stange mit beiden Händen zur Brust ziehen.
Langsam absenken.','Runder Rücken.
Oberkörper richtet sich auf.','Rücken gerade halten, Gewicht langsam steigern.'),
  ('treadmill_run','{}','beginner','Langsam im Gehtempo starten.
Tempo steigern, aufrecht laufen, Arme locker.
Zum Schluss einige Minuten langsam auslaufen.','Am Geländer festhalten.
Zu große Schritte.','Clip der Notabschaltung an der Kleidung befestigen.'),
  ('incline_treadmill_walk','{rehab}','beginner','Steigung einstellen (z. B. 8 bis 12 Prozent), Tempo zügig gehen.
Aufrecht gehen, nicht festhalten.
Gleichmäßig weiteratmen.','Am Geländer hängen.
Zu hohes Tempo.','Gelenkschonendes Ausdauertraining, gut für Regenerationstage.'),
  ('stationary_bike','{rehab}','beginner','Sattelhöhe so einstellen, dass das Knie unten leicht gebeugt ist.
Mit niedrigem Widerstand einfahren.
Widerstand und Trittfrequenz nach Plan anpassen.','Sattel zu niedrig.
Rücken stark gerundet.','Sehr gelenkschonend, ideal zum Aufwärmen und für lockere Einheiten.'),
  ('rowing_ergometer','{}','beginner','Füße fixieren, Griff mit gestreckten Armen.
Zuerst Beine strecken, dann Oberkörper leicht zurück, dann Arme ziehen.
In umgekehrter Reihenfolge zurück.','Nur mit den Armen ziehen.
Runder Rücken.','Die Kraft kommt zu etwa zwei Dritteln aus den Beinen.'),
  ('elliptical_trainer','{rehab}','beginner','Auf die Pedale stellen, Griffe locker halten.
Gleichmäßig treten, aufrecht bleiben.
Widerstand nach Plan anpassen.','Nach vorne lehnen.
Auf den Zehen stehen.','Gelenkschonend, gut für Regeneration und Ausdauer.'),
  ('stair_climber','{}','intermediate','Aufrecht auf die Stufen stellen.
Gleichmäßig steigen, ganzer Fuß auf der Stufe.
Tempo nach Plan anpassen.','Stark am Geländer abstützen.
Nur auf den Zehen steigen.','Mit langsamer Stufe beginnen.'),
  ('cat_cow','{mobility,rehab}','beginner','Vierfüßlerstand, Hände unter den Schultern, Knie unter der Hüfte.
Ausatmen und den Rücken rund machen, Kinn zur Brust.
Einatmen, Brust nach vorne, Rücken sanft ins Hohlkreuz.
Langsam im Atemrhythmus wechseln.','Zu schnelle Bewegung.
Nur der Nacken bewegt sich.','Sanfte Mobilisation der ganzen Wirbelsäule; nur im schmerzfreien Bereich.'),
  ('thoracic_rotation','{mobility,rehab}','beginner','Vierfüßlerstand, eine Hand an den Hinterkopf.
Ellbogen nach unten zur anderen Hand drehen.
Dann weit nach oben aufdrehen und dem Ellbogen nachschauen.
Wiederholungen, dann Seite wechseln.','Hüfte dreht mit.
Zu schnelle Bewegung.','Gut gegen Verspannungen vom vielen Sitzen.'),
  ('shoulder_wall_slide','{mobility,rehab}','beginner','Mit Rücken, Kopf und Armen an die Wand stellen, Ellbogen 90 Grad.
Arme an der Wand nach oben schieben.
Langsam wieder herunterziehen, Schulterblätter nach unten.','Unterer Rücken löst sich von der Wand.
Arme verlieren den Wandkontakt.','Nur so weit nach oben, wie die Arme die Wand berühren.'),
  ('hip_90_90_switch','{mobility}','beginner','Aufrecht sitzen, beide Beine 90 Grad gebeugt zur gleichen Seite.
Knie langsam zur anderen Seite drehen.
Aufrecht bleiben und gleichmäßig wechseln.','Mit dem Oberkörper ausgleichen.
Ruckartige Bewegung.','Bei Bedarf mit den Händen hinter dem Körper abstützen.'),
  ('ankle_dorsiflexion_mobilization','{mobility,rehab}','beginner','Vor eine Wand knien, vorderer Fuß eine Handbreit entfernt.
Knie Richtung Wand schieben, Ferse bleibt am Boden.
Kurz halten, zurück, dann Seite wechseln.','Ferse hebt sich.
Knie knickt nach innen.','Hilft bei tiefen Kniebeugen und nach Sprunggelenk-Verletzungen (nach Freigabe).'),
  ('deep_squat_mobility_hold','{mobility}','beginner','Füße schulterbreit, tief in die Hocke gehen.
Ellbogen drücken die Knie sanft nach außen.
Ruhig atmen und die Position halten.','Fersen heben sich.
Rücken rundet stark.','Bei Bedarf an einem Türrahmen festhalten oder die Fersen leicht erhöhen.'),
  ('hamstring_stretch','{mobility}','beginner','Auf den Rücken legen, ein Bein gestreckt nach oben.
Mit den Händen oder einem Handtuch sanft ziehen.
30 Sekunden halten, dann Seite wechseln.','Nachfedern.
Unteres Bein hebt sich.','Dehnen soll ziehen, nicht schmerzen.'),
  ('quadriceps_stretch','{mobility}','beginner','Stehend einen Fuß zum Gesäß ziehen.
Knie zeigen nach unten, Hüfte leicht nach vorne.
30 Sekunden halten, dann wechseln.','Hohlkreuz.
Knie geht nach außen.','Zum Ausbalancieren an einer Wand festhalten.'),
  ('hip_flexor_stretch','{mobility,rehab}','beginner','Im Ausfallschritt knien, hinteres Knie auf einer Matte.
Gesäß anspannen und die Hüfte nach vorne schieben.
30 Sekunden halten, dann wechseln.','Hohlkreuz statt Hüftstreckung.
Vorderes Knie weit über den Zehen.','Sehr gut bei viel Sitzen.'),
  ('calf_stretch','{mobility}','beginner','An eine Wand stützen, ein Bein gestreckt nach hinten.
Ferse am Boden, Hüfte nach vorne.
30 Sekunden halten, dann wechseln.','Ferse hebt sich.
Fuß zeigt nach außen.','Mit gebeugtem hinteren Knie dehnst du die tiefe Wadenmuskulatur.'),
  ('chest_doorway_stretch','{mobility}','beginner','Unterarme in einen Türrahmen legen, Ellbogen auf Schulterhöhe.
Langsam einen Schritt nach vorne gehen.
30 Sekunden halten.','Ellbogen zu hoch.
Hohlkreuz.','Bei Kribbeln in den Armen die Position lockern.'),
  ('lat_stretch','{mobility}','beginner','An einem Türrahmen oder einer Stange festhalten.
Gesäß nach hinten schieben, Arme gestreckt.
30 Sekunden halten.','Schultern ziehen hoch.
Zu starkes Ziehen.','Langsam in die Dehnung gehen.'),
  ('glute_stretch','{mobility}','beginner','Auf dem Rücken liegen, einen Knöchel über das andere Knie legen.
Das untere Bein zur Brust ziehen.
30 Sekunden halten, dann wechseln.','Kopf hebt sich.
Zu starkes Ziehen.','Bei Knieschmerzen den Fuß weiter vom Knie entfernt ablegen.'),
  ('adductor_stretch','{mobility}','beginner','Breit hinstellen oder sitzen, Fußsohlen zusammen (Schmetterling).
Knie sanft nach unten sinken lassen.
30 Sekunden halten.','Mit den Händen auf die Knie drücken.
Runder Rücken.','Die Dehnung soll sanft bleiben.'),
  ('close_grip_lat_pulldown','{muscle_building}','beginner','Engen Griff (V-Griff oder enger Untergriff) greifen, Oberschenkel unter die Polster klemmen.
Brust leicht anheben, Schultern nach unten ziehen.
Griff zur oberen Brust ziehen, Ellbogen eng am Körper nach unten führen.
Kontrolliert nach oben lassen, bis die Arme fast gestreckt sind.','Mit dem Oberkörper weit nach hinten lehnen und Schwung holen.
Schultern ziehen zu den Ohren hoch.','Gewicht so wählen, dass du ohne Schwung bis zur Brust ziehen kannst.'),
  ('shoulder_press','{muscle_building,strength}','intermediate','Aufrecht sitzen oder stehen, Gewicht (Kurzhanteln, Stange oder Maschine) auf Schulterhöhe.
Bauch und Gesäß anspannen, Rippen unten halten.
Gewicht senkrecht über den Kopf drücken, bis die Arme fast gestreckt sind.
Kontrolliert zurück auf Schulterhöhe senken.','Starkes Hohlkreuz beim Drücken.
Ellbogen zeigen weit nach hinten statt leicht nach vorne.
Gewicht wird mit Schwung aus den Beinen gedrückt.','Bei Schulterbeschwerden mit leichtem Gewicht und neutralem Griff (Handflächen zueinander) beginnen.'),
  ('preacher_curl_machine','{muscle_building}','beginner','Sitz so einstellen, dass die Oberarme flach auf dem Polster liegen.
Griffe im Untergriff fassen.
Gewicht nach oben curlen, Oberarme bleiben auf dem Polster.
Langsam absenken, ohne die Ellbogen ganz zu überstrecken.','Unten ganz durchstrecken und das Gewicht fallen lassen.
Schultern heben sich vom Polster.','Den unteren Teil der Bewegung langsam machen; dort ist die Sehne am stärksten belastet.'),
  ('triceps_pushdown','{muscle_building}','beginner','Vor den Kabelzug stellen, Stange oder Seil oben greifen.
Ellbogen seitlich am Körper fixieren.
Griff nach unten drücken, bis die Arme gestreckt sind.
Langsam zurück, bis die Unterarme etwa waagerecht sind.','Ellbogen wandern nach vorne.
Oberkörper drückt mit.','Ellbogen nicht ruckartig durchstrecken.'),
  ('calf_raise','{muscle_building}','beginner','Fußballen auf die Kante oder Plattform stellen, Fersen frei.
Fersen langsam unter die Kante absenken, bis die Waden gedehnt sind.
So hoch wie möglich auf die Zehenspitzen drücken.
Oben kurz halten, dann kontrolliert absenken.','Kurze, wippende Wiederholungen.
Knie beugen und mit den Beinen mitdrücken.','Bei Achillessehnen-Beschwerden langsam und ohne Zusatzgewicht beginnen.'),
  ('ab_crunch_machine','{muscle_building}','beginner','Sitz einstellen, Griffe oder Polster an der Brust bzw. über den Schultern.
Bauch anspannen und den Oberkörper nach vorne unten einrollen.
Kurz halten und die Bauchmuskeln fest anspannen.
Langsam zurückrollen, ohne das Gewicht abzulegen.','Mit den Armen ziehen statt mit dem Bauch.
Gewicht fällt zurück.','Lieber leichter und langsam; bei Rückenschmerzen abbrechen.'),
  ('incline_bench_press','{muscle_building,strength}','intermediate','Bank auf etwa 30 Grad stellen, Schulterblätter zusammen und nach unten.
Gewicht (Stange, Kurzhanteln oder Multipresse) über der oberen Brust halten.
Kontrolliert zur oberen Brust absenken, Ellbogen etwa 45 Grad vom Körper.
Nach oben drücken, ohne die Schultern nach vorne zu schieben.','Bank zu steil, dadurch arbeitet vor allem die Schulter.
Po hebt von der Bank ab.','Mit Langhantel Sicherheitsablagen nutzen oder einen Spotter mitnehmen.'),
  ('t_bar_row','{muscle_building,strength}','intermediate','Über die Stange stellen, Hüfte nach hinten, Rücken gerade, Oberkörper etwa 45 Grad nach vorne.
Griff fassen, Bauch anspannen.
Gewicht zur unteren Brust ziehen, Schulterblätter zusammenführen.
Kontrolliert absenken, Rücken bleibt gerade.','Rücken rundet sich.
Oberkörper richtet sich mit jeder Wiederholung weiter auf.','Bei Problemen im unteren Rücken eine Variante mit Brustauflage wählen.'),
  ('lateral_raise','{muscle_building}','beginner','Aufrecht stehen, Gewicht (Kurzhanteln, Kabel oder Maschine) seitlich am Körper.
Ellbogen leicht gebeugt, Arme seitlich bis auf Schulterhöhe heben.
Kurz halten, Daumen leicht nach vorne unten.
Langsam absenken.','Schwung aus dem Oberkörper.
Schultern ziehen zu den Ohren.
Arme über Schulterhöhe heben.','Leichtes Gewicht reicht; die seitliche Schulter ist ein kleiner Muskel.'),
  ('hammer_curl','{muscle_building}','beginner','Aufrecht stehen, Kurzhanteln mit den Handflächen zueinander halten.
Ellbogen am Körper lassen und die Hanteln nach oben curlen.
Oben kurz halten.
Langsam absenken.','Oberkörper schwingt mit.
Ellbogen wandern nach vorne.','Schont das Handgelenk eher als klassische Curls.'),
  ('overhead_triceps_extension','{muscle_building}','beginner','Gewicht (Kurzhantel, Kabel oder Stange) über den Kopf halten, Oberarme neben den Ohren.
Bauch anspannen, kein Hohlkreuz.
Gewicht hinter den Kopf absenken, Oberarme bleiben ruhig.
Arme wieder strecken.','Ellbogen gehen weit auseinander.
Hohlkreuz beim Strecken.','Bei Schulter- oder Ellbogenbeschwerden die Bewegung verkürzen oder Pushdowns wählen.'),
  ('back_extension_machine','{muscle_building,rehab}','beginner','Sitz und Polster einstellen, Rückenpolster auf Höhe der Schulterblätter.
Bauch leicht anspannen, Kopf in Verlängerung der Wirbelsäule.
Oberkörper kontrolliert nach hinten strecken bis in die aufrechte Position.
Langsam nach vorne zurück.','Weit ins Hohlkreuz überstrecken.
Schwung holen.','Langsam und ohne Schmerz; leichtes Gewicht stärkt den unteren Rücken.'),
  ('shrug','{muscle_building}','beginner','Aufrecht stehen, Gewicht (Kurzhanteln, Stange oder Maschine) mit gestreckten Armen halten.
Schultern gerade nach oben Richtung Ohren ziehen.
Oben kurz halten.
Langsam absenken.','Schultern kreisen.
Arme beugen und mitziehen.','Kopf ruhig halten; kein Ruck im Nacken.'),
  ('butterfly_fly','{muscle_building}','beginner','Sitz so einstellen, dass die Griffe auf Brusthöhe sind.
Arme leicht gebeugt, Brust raus, Schultern hinten.
Griffe vor der Brust zusammenführen.
Langsam öffnen, bis die Brust gedehnt ist.','Zu weit öffnen, Schultern rollen nach vorne.
Gewicht schlägt zurück.','Nur so weit öffnen, wie die Schulter es angenehm zulässt.'),
  ('mid_grip_row_machine','{muscle_building}','beginner','Brust an das Polster, Griffe mittelbreit fassen.
Schultern nach unten, Brust bleibt am Polster.
Griffe zum Körper ziehen, Schulterblätter zusammen.
Kontrolliert nach vorne lassen.','Brust löst sich vom Polster.
Schultern ziehen nach oben.','Gute Ruder-Variante, wenn der untere Rücken geschont werden soll.'),
  ('medium_grip_row','{muscle_building}','intermediate','Mittelbreiten Griff fassen (Kabel, Stange oder Maschine), Rücken gerade.
Bauch anspannen, Schultern nach unten.
Zum Bauch ziehen, Ellbogen nah am Körper, Schulterblätter zusammen.
Langsam zurück, bis die Arme fast gestreckt sind.','Oberkörper schwingt vor und zurück.
Rücken rundet sich.','Gewicht so wählen, dass der Oberkörper ruhig bleibt.'),
  ('cable_fly','{muscle_building}','beginner','Zwischen die Kabelzüge stellen, Griffe auf Schulterhöhe, kleiner Schritt nach vorne.
Arme leicht gebeugt öffnen, Brust raus.
Griffe im Bogen vor der Brust zusammenführen.
Langsam öffnen.','Arme werden gebeugt wie beim Drücken.
Oberkörper beugt sich weit vor.','Nur so weit öffnen, wie die Schulter es angenehm zulässt.'),
  ('cable_curl','{muscle_building}','beginner','Vor den Kabelzug stellen, Stange oder Griffe unten im Untergriff.
Ellbogen am Körper fixieren.
Nach oben curlen, bis die Bizepse voll angespannt sind.
Langsam absenken.','Ellbogen wandern nach vorne.
Oberkörper lehnt nach hinten.','Gleichmäßige Spannung über die ganze Bewegung; gut für Einsteiger.'),
  ('dip','{muscle_building,strength}','intermediate','An den Barren stützen, Arme gestreckt, Schultern nach unten.
Oberkörper leicht nach vorne, Ellbogen nach hinten beugen.
Absenken, bis die Oberarme etwa waagerecht sind.
Wieder hochdrücken.','Zu tief absenken, Schultern rollen nach vorne.
Schultern ziehen zu den Ohren.','Bei Schulterbeschwerden nur bis zur schmerzfreien Tiefe; mit Unterstützung (Band, Maschine) beginnen.'),
  ('hip_thrust','{muscle_building,strength}','intermediate','Oberen Rücken an die Bankkante lehnen, Gewicht (Stange, Kurzhantel oder Maschine) auf der Hüfte.
Füße hüftbreit, Knie etwa 90 Grad, wenn die Hüfte oben ist.
Hüfte nach oben drücken, bis Oberkörper und Oberschenkel eine Linie bilden; Gesäß fest anspannen.
Kontrolliert absenken.','Hohlkreuz oben statt Hüftstreckung.
Füße zu weit vorne, dadurch arbeiten die Beinbeuger.','Mit Langhantel ein Polster um die Stange nutzen.'),
  ('incline_push_up','{muscle_building,rehab}','beginner','Hände auf eine Bank oder Erhöhung, etwas breiter als schulterbreit.
Körper gerade, Bauch fest.
Brust zur Kante absenken.
Wieder hochdrücken.','Hüfte hängt durch.
Ellbogen ganz zur Seite.','Je höher die Hände, desto leichter. Guter Einstieg in Liegestütze.'),
  ('decline_push_up','{muscle_building}','intermediate','Füße auf eine Bank, Hände am Boden.
Körper gerade halten.
Brust zum Boden absenken.
Hochdrücken.','Hüfte knickt ein.
Kopf hängt.','Schwerer als normale Liegestütze; Schultern gut aufwärmen.'),
  ('cable_crossover','{muscle_building}','beginner','Zwischen zwei Kabelzüge stellen, Griffe oben, kleiner Schritt nach vorne.
Arme leicht gebeugt im Bogen vor dem Körper zusammenführen.
Kurz anspannen, langsam öffnen.','Arme werden gebeugt und gestreckt wie beim Drücken.
Oberkörper schwingt mit.','Nur so weit öffnen, wie die Schulter es angenehm zulässt.'),
  ('dumbbell_floor_press','{muscle_building,rehab}','beginner','Auf den Rücken legen, Knie gebeugt, Hanteln über der Brust.
Hanteln absenken, bis die Oberarme den Boden berühren.
Wieder hochdrücken.','Ellbogen knallen auf den Boden.
Hanteln driften nach außen.','Schulterschonend, weil der Boden die Bewegung begrenzt.'),
  ('dumbbell_shrug','{muscle_building}','beginner','Aufrecht stehen, Hanteln seitlich.
Schultern gerade nach oben zu den Ohren ziehen.
Kurz halten, langsam absenken.','Schultern kreisen.
Kopf schiebt nach vorne.','Gerade hoch und runter, nicht kreisen.'),
  ('barbell_shrug','{muscle_building,strength}','beginner','Stange schulterbreit vor dem Körper halten.
Schultern nach oben ziehen.
Langsam absenken.','Mit den Armen ziehen.
Ruckartige Bewegung.','Gerade Haltung, Stange nah am Körper.'),
  ('superman_hold','{muscle_building,rehab}','beginner','Bäuchlings liegen, Arme nach vorne.
Arme und Beine leicht vom Boden heben.
Kurz halten, Blick zum Boden, ablegen.','Kopf in den Nacken.
Zu hoch heben.','Kleine Bewegung reicht; nicht ins starke Hohlkreuz gehen.'),
  ('bird_dog','{muscle_building,rehab}','beginner','Vierfüßlerstand, Rücken gerade.
Gegenüberliegenden Arm und Bein strecken.
Kurz halten, zurück, Seite wechseln.','Hüfte dreht auf.
Hohlkreuz.','Klassische Übung für einen stabilen unteren Rücken.'),
  ('dumbbell_pullover','{muscle_building}','intermediate','Quer oder längs auf der Bank liegen, Hantel mit beiden Händen über der Brust.
Arme leicht gebeugt hinter den Kopf absenken.
Im Bogen zurück über die Brust führen.','Arme beugen sich stark.
Zu tief absenken.','Nur so weit hinter den Kopf, wie die Schulter es zulässt.'),
  ('neutral_grip_lat_pulldown','{muscle_building}','beginner','Engen Griff einhängen, Knie unter die Polster.
Griff zur Brust ziehen, Ellbogen nach unten.
Langsam zurück.','Schwung aus dem Oberkörper.
Schultern ziehen hoch.','Neutraler Griff schont Schultern und Ellbogen.'),
  ('arnold_press','{muscle_building}','intermediate','Sitzend, Hanteln vor dem Gesicht, Handflächen zu dir.
Beim Hochdrücken die Hände nach außen drehen.
Beim Absenken zurückdrehen.','Hohlkreuz.
Zu schnelle Drehung.','Leichter als normales Schulterdrücken beginnen.'),
  ('dumbbell_front_raise','{muscle_building}','beginner','Aufrecht stehen, Hanteln vor den Oberschenkeln.
Arme gestreckt nach vorne bis Schulterhöhe heben.
Langsam absenken.','Schwung aus dem Rücken.
Höher als Schulterhöhe.','Leichtes Gewicht; abwechselnd oder beidarmig.'),
  ('pike_push_up','{muscle_building}','intermediate','Aus dem Liegestütz die Hüfte hoch schieben (umgedrehtes V).
Kopf zwischen den Händen Richtung Boden absenken.
Wieder hochdrücken.','Hüfte sinkt ab.
Ellbogen gehen weit nach außen.','Schulterübung ohne Geräte; langsam steigern.'),
  ('cable_external_rotation','{rehab}','beginner','Seitlich zum Kabelzug, Griff auf Ellbogenhöhe mit der entfernten Hand.
Ellbogen 90 Grad gebeugt am Körper (Handtuch dazwischen).
Unterarm nach außen drehen, langsam zurück.','Ellbogen löst sich vom Körper.
Zu schweres Gewicht.','Für die Rotatorenmanschette: sehr leicht, langsam, viele Wiederholungen.'),
  ('side_lying_external_rotation','{rehab}','beginner','Seitlich liegen, oberer Ellbogen 90 Grad am Körper, leichte Hantel.
Unterarm nach oben drehen.
Langsam zurück, dann Seite wechseln.','Schwung holen.
Ellbogen hebt sich ab.','Gewicht sehr leicht wählen (0,5 bis 2 kg).'),
  ('prone_ytw_raise','{muscle_building,rehab}','beginner','Bäuchlings liegen, Stirn auf einem Handtuch.
Arme nacheinander als Y, T und W leicht anheben.
Schulterblätter jeweils nach hinten unten ziehen.','Kopf heben.
Schultern ziehen zu den Ohren.','Gut für Haltung und Schultergesundheit.'),
  ('dumbbell_concentration_curl','{muscle_building}','beginner','Sitzend, Ellbogen innen am Oberschenkel abstützen.
Hantel zur Schulter beugen.
Langsam absenken, dann Seite wechseln.','Oberkörper schwingt.
Nicht ganz absenken.','Ruhige, saubere Bewegung.'),
  ('ez_bar_preacher_curl','{muscle_building}','beginner','Oberarme auf das Pult legen, SZ-Stange im Untergriff.
Stange zur Schulter beugen.
Langsam fast ganz strecken.','Arme unten ruckartig strecken.
Gesäß hebt sich.','Unten nicht ganz durchstrecken, das schützt die Ellbogen.'),
  ('bench_dip','{muscle_building}','beginner','Hände hinter dir auf eine Bank, Beine nach vorne.
Ellbogen nach hinten beugen und absenken.
Wieder hochdrücken.','Zu tief absenken.
Ellbogen gehen nach außen.','Bei Schulterbeschwerden nur kleine Bewegung.'),
  ('diamond_push_up','{muscle_building}','intermediate','Hände eng unter der Brust, Daumen und Zeigefinger bilden eine Raute.
Körper gerade absenken, Ellbogen nah am Körper.
Hochdrücken.','Ellbogen zur Seite.
Hüfte hängt.','Leichter auf den Knien.'),
  ('cable_rope_hammer_curl','{muscle_building}','beginner','Seil unten einhängen, neutral greifen.
Zur Schulter beugen, Ellbogen fest.
Langsam zurück.','Ellbogen gehen nach vorne.
Schwung.','Gleichmäßige Spannung.'),
  ('dumbbell_wrist_curl','{muscle_building,rehab}','beginner','Unterarme auf den Oberschenkeln, Handgelenke über den Knien.
Hanteln nur mit dem Handgelenk nach oben beugen.
Langsam absenken.','Unterarme heben sich.
Zu schweres Gewicht.','Leichtes Gewicht, viele langsame Wiederholungen.'),
  ('crunch','{muscle_building}','beginner','Auf dem Rücken, Knie gebeugt, Hände an den Schläfen.
Oberkörper einrollen, bis die Schulterblätter abheben.
Langsam ablegen.','Am Kopf ziehen.
Schwung holen.','Nacken locker lassen, Blick zur Decke.'),
  ('dead_bug','{muscle_building,rehab}','beginner','Auf dem Rücken, Arme zur Decke, Knie 90 Grad angehoben.
Unteren Rücken fest an den Boden drücken.
Gegenüberliegenden Arm und Bein langsam strecken.
Zurück und Seite wechseln.','Unterer Rücken hebt sich ab.
Zu schnelle Bewegung.','Sehr rückenfreundliche Bauchübung.'),
  ('reverse_crunch','{muscle_building}','beginner','Auf dem Rücken, Knie angezogen, Arme neben dem Körper.
Becken einrollen und die Knie Richtung Brust bringen.
Langsam ablegen.','Schwung aus den Beinen.
Becken fällt ab.','Kontrolliert ablegen, besonders am Ende.'),
  ('russian_twist','{muscle_building}','intermediate','Sitzend, Oberkörper leicht zurück, Füße am Boden oder angehoben.
Oberkörper abwechselnd zu beiden Seiten drehen.
Optional mit Gewicht in den Händen.','Runder Rücken.
Nur die Arme bewegen.','Bei Rückenbeschwerden Füße am Boden lassen und ohne Gewicht üben.'),
  ('hollow_body_hold','{muscle_building}','intermediate','Auf dem Rücken, unteren Rücken an den Boden drücken.
Schultern und gestreckte Beine leicht anheben.
Position halten und ruhig atmen.','Hohlkreuz.
Luft anhalten.','Leichter mit gebeugten Knien.'),
  ('cable_pallof_press','{muscle_building,rehab}','beginner','Seitlich zum Kabelzug, Griff mit beiden Händen vor der Brust.
Arme gerade nach vorne drücken, ohne dich zu drehen.
Kurz halten, zurück, Seite wechseln.','Oberkörper dreht mit.
Zu schweres Gewicht.','Trainiert die Stabilität gegen Drehung, schont die Wirbelsäule.'),
  ('mountain_climber','{muscle_building}','beginner','Liegestützposition, Hände unter den Schultern.
Knie abwechselnd zügig zur Brust ziehen.
Hüfte bleibt tief und ruhig.','Hüfte zu hoch.
Schultern weit vor den Händen.','Tempo langsam beginnen.'),
  ('mcgill_curl_up','{rehab}','beginner','Auf dem Rücken, ein Bein gestreckt, ein Bein gebeugt, Hände unter dem unteren Rücken.
Kopf und Schultern nur wenige Zentimeter anheben.
Kurz halten, ablegen.','Kinn zur Brust ziehen.
Zu hoch kommen.','Schonende Bauchübung, wird oft in der Rückenreha genutzt.'),
  ('copenhagen_plank','{muscle_building,rehab}','advanced','Seitstütz, oberes Bein auf einer Bank (Knie oder Fuß).
Hüfte heben, bis der Körper eine Linie bildet.
Halten, dann Seite wechseln.','Hüfte sinkt ab.
Zu lange halten am Anfang.','Mit dem Knie auf der Bank beginnen; schützt vor Leistenverletzungen.'),
  ('bodyweight_squat','{muscle_building,rehab}','beginner','Füße schulterbreit, Arme nach vorne.
Hüfte nach hinten unten absenken.
Knie Richtung Zehen, Fersen am Boden.
Hochdrücken.','Knie fallen nach innen.
Fersen heben sich.','Grundübung für Anfänger und Reha (Tiefe schmerzfrei wählen).'),
  ('reverse_lunge','{muscle_building}','beginner','Aufrecht stehen.
Großen Schritt nach hinten, beide Knie beugen.
Über das vordere Bein zurück in den Stand.','Vorderes Knie knickt ein.
Oberkörper fällt nach vorne.','Kniefreundlicher als der Ausfallschritt nach vorne.'),
  ('wall_sit','{muscle_building,rehab}','beginner','Rücken an die Wand, Füße etwas vor dem Körper.
Herunterrutschen, bis die Knie etwa 90 Grad gebeugt sind.
Position halten.','Knie über den Zehen.
Hände auf den Oberschenkeln abstützen.','Halte-Übung, die oft in der Knie-Reha eingesetzt wird; Winkel schmerzfrei wählen.'),
  ('single_leg_calf_raise','{muscle_building,rehab}','beginner','Auf einer Stufe auf einem Bein stehen, festhalten.
Ferse langsam absenken.
Hoch auf die Zehen drücken.','Zu schnell.
Knie beugt sich.','Langsames Absenken (3 Sekunden) stärkt die Achillessehne.'),
  ('dumbbell_sumo_squat','{muscle_building}','beginner','Weiter Stand, Zehen nach außen, Hantel zwischen den Beinen.
Gerade nach unten gehen, Knie nach außen.
Hochdrücken.','Knie fallen nach innen.
Runder Rücken.','Stand nur so breit, wie es in der Leiste angenehm ist.'),
  ('step_down','{rehab}','beginner','Auf eine niedrige Stufe stellen.
Ein Bein langsam nach unten führen, bis die Ferse den Boden antippt.
Wieder hochdrücken, Knie bleibt über dem Fuß.','Knie knickt nach innen.
Hüfte kippt ab.','Kontrolle vor Höhe: mit 10 bis 15 cm beginnen.'),
  ('cable_pull_through','{muscle_building}','beginner','Mit dem Rücken zum Kabelzug, Seil zwischen den Beinen.
Hüfte nach hinten schieben, Rücken gerade.
Hüfte nach vorne strecken, Gesäß anspannen.','Mit den Armen ziehen.
Runder Rücken.','Gut, um die Hüftbewegung für Kreuzheben zu lernen.'),
  ('cable_glute_kickback','{muscle_building}','beginner','Manschette am Fuß, vor dem Kabelzug abstützen.
Bein gestreckt nach hinten drücken.
Langsam zurück, dann Seite wechseln.','Hohlkreuz.
Schwung holen.','Bewegung kommt aus der Hüfte, nicht aus dem Rücken.'),
  ('single_leg_glute_bridge','{muscle_building,rehab}','intermediate','Auf dem Rücken, ein Bein gebeugt, das andere gestreckt.
Becken über das gebeugte Bein hochdrücken.
Langsam ablegen, Seite wechseln.','Becken kippt zur Seite.
Hohlkreuz.','Hüfte bleibt waagerecht.'),
  ('clamshell','{rehab}','beginner','Seitlich liegen, Knie gebeugt, Fersen zusammen.
Oberes Knie öffnen, Fersen bleiben zusammen.
Langsam schließen, Seite wechseln.','Becken rollt nach hinten.
Zu schnell.','Stärkt die seitliche Hüfte, oft genutzt bei Knie- und Hüftproblemen.'),
  ('side_lying_hip_abduction','{rehab}','beginner','Seitlich liegen, unteres Bein gebeugt.
Oberes Bein gestreckt leicht nach hinten oben heben.
Langsam absenken.','Bein nach vorne heben.
Becken kippt.','Kleine, saubere Bewegung reicht.'),
  ('eccentric_heel_drop','{rehab}','beginner','Mit beiden Füßen auf eine Stufe, hoch auf die Zehen.
Ein Bein lösen und auf dem anderen langsam die Ferse unter die Kante absenken.
Mit beiden Beinen wieder hochkommen.','Zu schnelles Absenken.
Mit Schmerz über 3 von 10 trainieren.','Bekannte Übung bei Achillessehnen-Beschwerden; mit Arzt oder Physio abstimmen.'),
  ('walking','{rehab}','beginner','Bequemes Schuhwerk, lockeres Tempo.
Aufrecht gehen, Arme locker mitschwingen.
20 bis 45 Minuten, gern draußen.','Zu schnelles Tempo am Ruhetag.','Aktive Regeneration: fördert die Durchblutung ohne zusätzliche Belastung.'),
  ('jumping_jack','{}','beginner','Aufrecht stehen.
Beine grätschen und Arme über den Kopf führen.
Zurück in die Ausgangsposition, locker federn.','Harte Landung.
Arme nur halb.','Leise landen; gut zum Aufwärmen.'),
  ('burpee','{strength}','intermediate','Aus dem Stand in die Hocke, Hände auf den Boden.
Beine in den Liegestütz springen.
Füße zurück zu den Händen, hochspringen.','Hohlkreuz im Liegestütz.
Harte Landung.','Leichter ohne Sprung und ohne Liegestütz.'),
  ('worlds_greatest_stretch','{mobility}','beginner','Großer Ausfallschritt nach vorne, Hände innen neben dem vorderen Fuß.
Ellbogen Richtung Boden absenken.
Dann den Arm zur Decke aufdrehen.
Einige Wiederholungen, dann Seite wechseln.','Hinteres Knie stark gebeugt.
Zu schnell.','Ideal als Aufwärmen für den ganzen Körper.'),
  ('hip_circles','{mobility,rehab}','beginner','Hüftbreit stehen, Hände an der Hüfte.
Becken langsam in großen Kreisen bewegen.
Richtung wechseln.','Oberkörper bewegt sich mit.','Sanfte Mobilisation zum Aufwärmen oder nach langem Sitzen.'),
  ('arm_circles','{mobility,rehab}','beginner','Aufrecht stehen, Arme seitlich.
Erst kleine, dann größere Kreise vorwärts.
Dann rückwärts.','Schultern ziehen hoch.','Gutes Aufwärmen vor Oberkörpertraining.'),
  ('thread_the_needle','{mobility,rehab}','beginner','Vierfüßlerstand.
Einen Arm unter dem Körper zur anderen Seite durchschieben, Schulter Richtung Boden.
Kurz halten, zurück und den Arm zur Decke öffnen.','Hüfte schiebt zur Seite.','Löst Verspannungen zwischen den Schulterblättern.'),
  ('scapular_push_up','{rehab}','beginner','Liegestützposition, Arme gestreckt.
Nur die Schulterblätter zusammenführen (Brust sinkt leicht).
Dann auseinander drücken (oberer Rücken wird rund).','Arme beugen sich.
Hüfte hängt.','Stärkt die Muskeln um das Schulterblatt.'),
  ('neck_mobility','{mobility,rehab}','beginner','Aufrecht sitzen oder stehen.
Kopf langsam zu beiden Seiten drehen, dann neigen.
Kinn sanft nach hinten schieben (Doppelkinn) und lösen.','Kopf kreisen lassen.
Ruckartige Bewegungen.','Nur im schmerzfreien Bereich; bei Schwindel abbrechen.'),
  ('wrist_mobility','{mobility,rehab}','beginner','Im Vierfüßlerstand oder an einem Tisch.
Handgelenke vor und zurück, dann seitlich bewegen.
Mit sanftem Gewicht nach vorne und hinten verlagern.','Zu viel Druck.','Gut vor Liegestützen und Drückübungen.'),
  ('single_leg_balance','{rehab}','beginner','Auf einem Bein stehen, Knie leicht gebeugt.
30 Sekunden halten, dann wechseln.
Steigerung: Augen schließen oder auf weicher Unterlage.','Hüfte kippt ab.
Knie überstreckt.','Wichtig nach Sprunggelenk- oder Knieverletzungen; in der Nähe einer Wand üben.'),
  ('diaphragmatic_breathing','{mobility,rehab}','beginner','Auf den Rücken legen, Knie gebeugt, eine Hand auf dem Bauch.
Durch die Nase einatmen, der Bauch hebt sich.
Langsam durch den Mund ausatmen, länger als die Einatmung.
5 bis 10 Minuten.','Brust hebt sich statt Bauch.
Zu schnell atmen.','Beruhigt das Nervensystem und hilft bei der Regeneration.'),
  ('legs_up_the_wall','{mobility,rehab}','beginner','Gesäß nah an die Wand, Beine gestreckt an der Wand nach oben.
Arme locker, ruhig atmen.
3 bis 10 Minuten liegen bleiben.','Unterer Rücken hebt sich ab.','Entspannt die Beine nach langen Läufen oder Tagen im Stehen.'),
  ('childs_pose','{mobility,rehab}','beginner','Kniend auf die Fersen setzen.
Oberkörper nach vorne ablegen, Arme lang nach vorne.
Ruhig atmen, 30 bis 60 Sekunden.','Gesäß hebt sich stark.','Sanfte Entspannung für Rücken und Schultern.'),
  ('cobra_stretch','{mobility}','beginner','Bäuchlings liegen, Hände neben der Brust.
Oberkörper sanft hochdrücken, Hüfte bleibt am Boden.
Kurz halten, ablegen.','Schultern zu den Ohren.
Zu weit hochdrücken.','Nur so hoch, wie es im unteren Rücken angenehm ist.'),
  ('pigeon_stretch','{mobility}','intermediate','Ein Bein vorne angewinkelt quer legen, das andere lang nach hinten.
Hüfte gerade nach unten sinken lassen.
30 bis 60 Sekunden halten, dann wechseln.','Hüfte kippt zur Seite.
Druck auf das Knie.','Bei Kniebeschwerden lieber die Gesäßdehnung im Liegen.'),
  ('couch_stretch','{mobility}','intermediate','Hinteres Knie an der Wand oder einem Sofa, Fuß nach oben an der Wand.
Vorderer Fuß vorne aufgestellt.
Oberkörper aufrichten, Gesäß anspannen, halten.','Hohlkreuz.
Zu schnell in die Dehnung.','Intensive Dehnung; Knie gut polstern.'),
  ('triceps_stretch','{mobility}','beginner','Einen Arm hinter den Kopf führen, Hand zwischen die Schulterblätter.
Mit der anderen Hand den Ellbogen sanft ziehen.
30 Sekunden halten, wechseln.','Kopf nach vorne drücken.','Sanft ziehen.'),
  ('cross_body_shoulder_stretch','{mobility}','beginner','Einen Arm gestreckt vor dem Körper zur anderen Seite führen.
Mit dem anderen Arm sanft heranziehen.
30 Sekunden halten, wechseln.','Schulter zieht hoch.','Schulter tief lassen.'),
  ('upper_trap_stretch','{mobility,rehab}','beginner','Aufrecht sitzen, eine Hand unter das Gesäß.
Kopf zur anderen Seite neigen, Ohr Richtung Schulter.
30 Sekunden halten, wechseln.','Mit der Hand stark am Kopf ziehen.','Sanft halten, bei Ausstrahlung in den Arm abbrechen.'),
  ('forearm_stretch','{mobility,rehab}','beginner','Arm gestreckt nach vorne, Handfläche nach oben.
Finger mit der anderen Hand sanft nach unten ziehen.
Dann Handrücken nach oben und wiederholen.','Ellbogen gebeugt.','Gut nach viel Greifen oder Arbeit am Computer.'),
  ('supine_spinal_twist','{mobility,rehab}','beginner','Auf dem Rücken, Arme seitlich.
Beide Knie gebeugt zu einer Seite ablegen.
Schultern bleiben am Boden, halten, dann wechseln.','Schulter hebt sich stark.','Entspannt den unteren Rücken.')
) as content(system_key, goals, difficulty, execution_instructions, common_mistakes, safety_notes)
where exercise.scope = 'system'
  and exercise.system_key = content.system_key
  and (exercise.goals, exercise.difficulty, exercise.execution_instructions, exercise.common_mistakes, exercise.safety_notes)
      is distinct from
      (content.goals::text[], content.difficulty, content.execution_instructions, content.common_mistakes, content.safety_notes);

create table if not exists public.training_exercise_favorites_v2 (
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id uuid not null references public.training_exercises_v2(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

create index if not exists training_exercise_favorites_v2_exercise_idx
  on public.training_exercise_favorites_v2 (exercise_id);

-- Backend-only: the app reaches favorites only through /v1/training/library.
alter table public.training_exercise_favorites_v2 enable row level security;
revoke all on table public.training_exercise_favorites_v2 from public, anon, authenticated;
grant all on table public.training_exercise_favorites_v2 to service_role;


-- "Beliebte Übungen" counts how often an exercise was trained recently.
create index if not exists training_session_exercises_v2_exercise_created_idx
  on public.training_session_exercises_v2 (exercise_id, created_at desc);
