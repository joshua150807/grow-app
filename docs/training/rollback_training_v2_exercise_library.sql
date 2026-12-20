-- Rollback for 20270112120000_training_v2_exercise_library.sql
--
-- New system exercises may already be used in plans or sessions (foreign keys), so they are not
-- deleted but set to 'unpublished' (hidden everywhere, history stays readable). The technique
-- texts and difficulty of the 110 earlier exercises stay; they are harmless for older apps.
begin;

drop table if exists public.training_exercise_favorites_v2;
drop index if exists public.training_session_exercises_v2_exercise_created_idx;
drop index if exists public.training_exercises_v2_goals_idx;

update public.training_exercises_v2
set status = 'unpublished', updated_at = now()
where scope = 'system' and system_key in (
  'incline_push_up',
  'decline_push_up',
  'cable_crossover',
  'dumbbell_floor_press',
  'dumbbell_shrug',
  'barbell_shrug',
  'superman_hold',
  'bird_dog',
  'dumbbell_pullover',
  'neutral_grip_lat_pulldown',
  'arnold_press',
  'dumbbell_front_raise',
  'pike_push_up',
  'cable_external_rotation',
  'side_lying_external_rotation',
  'prone_ytw_raise',
  'dumbbell_concentration_curl',
  'ez_bar_preacher_curl',
  'bench_dip',
  'diamond_push_up',
  'cable_rope_hammer_curl',
  'dumbbell_wrist_curl',
  'crunch',
  'dead_bug',
  'reverse_crunch',
  'russian_twist',
  'hollow_body_hold',
  'cable_pallof_press',
  'mountain_climber',
  'mcgill_curl_up',
  'copenhagen_plank',
  'bodyweight_squat',
  'reverse_lunge',
  'wall_sit',
  'single_leg_calf_raise',
  'dumbbell_sumo_squat',
  'step_down',
  'cable_pull_through',
  'cable_glute_kickback',
  'single_leg_glute_bridge',
  'clamshell',
  'side_lying_hip_abduction',
  'eccentric_heel_drop',
  'walking',
  'jumping_jack',
  'burpee',
  'worlds_greatest_stretch',
  'hip_circles',
  'arm_circles',
  'thread_the_needle',
  'scapular_push_up',
  'neck_mobility',
  'wrist_mobility',
  'single_leg_balance',
  'diaphragmatic_breathing',
  'legs_up_the_wall',
  'childs_pose',
  'cobra_stretch',
  'pigeon_stretch',
  'couch_stretch',
  'triceps_stretch',
  'cross_body_shoulder_stretch',
  'upper_trap_stretch',
  'forearm_stretch',
  'supine_spinal_twist'
);

alter table public.training_exercises_v2
  drop constraint if exists training_exercises_v2_goals_check,
  drop constraint if exists training_exercises_v2_media_keys_check,
  drop column if exists goals,
  drop column if exists image_key,
  drop column if exists video_key;

commit;
