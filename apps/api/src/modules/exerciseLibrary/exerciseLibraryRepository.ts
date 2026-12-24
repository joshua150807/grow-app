import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import {
  EQUIPMENT_GROUPS,
  LIBRARY_PAGE_SIZE,
  MUSCLE_GROUPS,
  WEIGHTED_LOAD_TYPES,
  POPULAR_DAYS,
  type EquipmentGroup,
  type LibraryListQuery,
} from './exerciseLibrarySchemas.js';

type Queryable = Pick<pg.Pool, 'query'>;

export type LibraryRow = {
  id: string;
  system_key: string;
  name: string;
  category: string;
  load_type: string;
  main_muscle: string | null;
  supporting_muscles: string[];
  equipment: string[];
  goals: string[];
  difficulty: string | null;
  is_home: boolean;
  is_gym: boolean;
  image_key: string | null;
  video_key: string | null;
  execution_instructions: string | null;
  common_mistakes: string | null;
  safety_notes: string | null;
  is_favorite: boolean;
};

/** Only the system catalog (no private exercises) and only active entries. */
const VISIBLE = `e.scope = 'system' and e.status = 'active'`;

const SELECT = (userParam: string) => `
  select e.id::text as id, e.system_key, e.name, e.category, e.load_type, e.main_muscle, e.supporting_muscles,
         e.equipment, e.goals, e.difficulty, e.is_home, e.is_gym, e.image_key, e.video_key,
         e.execution_instructions, e.common_mistakes, e.safety_notes,
         exists (select 1 from public.training_exercise_favorites_v2 f where f.user_id = ${userParam} and f.exercise_id = e.id) as is_favorite
    from public.training_exercises_v2 e`;

export function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

export function equipmentGroupSql(group: EquipmentGroup, bind: (value: unknown) => string): string {
  const definition = EQUIPMENT_GROUPS[group];
  if (definition.none) {
    return `not (e.equipment && ${bind([...definition.none])}::text[]) and e.load_type <> all(${bind(WEIGHTED_LOAD_TYPES)}::text[])`;
  }
  return `e.equipment && ${bind([...definition.any!])}::text[]`;
}

export function createExerciseLibraryRepository(db: Queryable = getPgPool()) {
  return {
    async list(userId: string, query: LibraryListQuery): Promise<{ rows: LibraryRow[]; hasMore: boolean }> {
      const values: unknown[] = [userId];
      const bind = (value: unknown) => {
        values.push(value);
        return `$${values.length}`;
      };
      const filters = [VISIBLE];
      if (query.q) filters.push(`e.name ilike ${bind(`%${escapeLike(query.q)}%`)} escape '\\'`);
      if (query.muscle_group) filters.push(`e.main_muscle = any(${bind([...MUSCLE_GROUPS[query.muscle_group].muscles])}::text[])`);
      if (query.equipment_group) filters.push(equipmentGroupSql(query.equipment_group, bind));
      if (query.goal) filters.push(`${bind(query.goal)}::text = any(e.goals)`);
      if (query.favorites) filters.push(`exists (select 1 from public.training_exercise_favorites_v2 f where f.user_id = $1 and f.exercise_id = e.id)`);
      let order = 'lower(e.name), e.id';
      if (query.ids) {
        const ids = bind(query.ids);
        filters.push(`e.id = any(${ids}::uuid[])`);
        order = `array_position(${ids}::uuid[], e.id)`;
      }
      const result = await db.query<LibraryRow>(
        `${SELECT('$1')} where ${filters.join(' and ')} order by ${order} limit ${bind(LIBRARY_PAGE_SIZE + 1)} offset ${bind(query.offset)}`,
        values,
      );
      return { rows: result.rows.slice(0, LIBRARY_PAGE_SIZE), hasMore: result.rows.length > LIBRARY_PAGE_SIZE };
    },

    async find(userId: string, exerciseId: string): Promise<LibraryRow | null> {
      const result = await db.query<LibraryRow>(`${SELECT('$1')} where ${VISIBLE} and e.id = $2 limit 1`, [userId, exerciseId]);
      return result.rows[0] ?? null;
    },

    /** Same main muscle first, then same muscle group; never the exercise itself. */
    async similar(userId: string, row: LibraryRow, muscles: string[], limit = 6): Promise<LibraryRow[]> {
      if (!row.main_muscle) {
        const result = await db.query<LibraryRow>(
          `${SELECT('$1')} where ${VISIBLE} and e.id <> $2 and e.category = $3 order by lower(e.name) limit $4`,
          [userId, row.id, row.category, limit],
        );
        return result.rows;
      }
      const result = await db.query<LibraryRow>(
        `${SELECT('$1')} where ${VISIBLE} and e.id <> $2 and e.main_muscle = any($3::text[])
          order by (e.main_muscle = $4) desc, (e.category = $5) desc, lower(e.name) limit $6`,
        [userId, row.id, muscles, row.main_muscle, row.category, limit],
      );
      return result.rows;
    },

    /** Most trained exercises (all users) in the last 30 days. */
    async popular(userId: string, limit: number): Promise<LibraryRow[]> {
      const result = await db.query<LibraryRow>(
        `with usage as (
           select s.exercise_id, count(*) as uses
             from public.training_session_exercises_v2 s
            where s.created_at >= now() - make_interval(days => $2)
            group by s.exercise_id
         )
         ${SELECT('$1')} join usage u on u.exercise_id = e.id
          where ${VISIBLE}
          order by u.uses desc, lower(e.name)
          limit $3`,
        [userId, POPULAR_DAYS, limit],
      );
      return result.rows;
    },

    async bySystemKeys(userId: string, keys: string[]): Promise<LibraryRow[]> {
      if (!keys.length) return [];
      const result = await db.query<LibraryRow>(
        `${SELECT('$1')} where ${VISIBLE} and e.system_key = any($2::text[]) order by array_position($2::text[], e.system_key)`,
        [userId, keys],
      );
      return result.rows;
    },

    /** Counts per main muscle, equipment set and goal for the group tiles. */
    async catalogFacts(): Promise<Array<{ main_muscle: string | null; equipment: string[]; goals: string[]; load_type: string }>> {
      const result = await db.query(`select e.main_muscle, e.equipment, e.goals, e.load_type from public.training_exercises_v2 e where ${VISIBLE}`);
      return result.rows as Array<{ main_muscle: string | null; equipment: string[]; goals: string[]; load_type: string }>;
    },

    async favoriteCount(userId: string): Promise<number> {
      const result = await db.query<{ n: string }>(
        `select count(*)::text as n from public.training_exercise_favorites_v2 f
           join public.training_exercises_v2 e on e.id = f.exercise_id
          where f.user_id = $1 and ${VISIBLE}`,
        [userId],
      );
      return Number(result.rows[0]?.n ?? 0);
    },

    /** Returns false when the exercise is not a visible system exercise. */
    async addFavorite(userId: string, exerciseId: string): Promise<boolean> {
      const result = await db.query(
        `insert into public.training_exercise_favorites_v2 (user_id, exercise_id)
         select $1, e.id from public.training_exercises_v2 e where e.id = $2 and ${VISIBLE}
         on conflict (user_id, exercise_id) do nothing
         returning exercise_id`,
        [userId, exerciseId],
      );
      if (result.rowCount) return true;
      const exists = await db.query(`select 1 from public.training_exercises_v2 e where e.id = $1 and ${VISIBLE}`, [exerciseId]);
      return Boolean(exists.rowCount);
    },

    async removeFavorite(userId: string, exerciseId: string): Promise<void> {
      await db.query(`delete from public.training_exercise_favorites_v2 where user_id = $1 and exercise_id = $2`, [userId, exerciseId]);
    },

    /** Every visible system exercise with its media keys (checklist and folder upload). */
    async listMedia(): Promise<Array<{ system_key: string; name: string; category: string; main_muscle: string | null; equipment: string[]; image_key: string | null; video_key: string | null }>> {
      const result = await db.query(
        `select e.system_key, e.name, e.category, e.main_muscle, e.equipment, e.image_key, e.video_key
           from public.training_exercises_v2 e where ${VISIBLE} order by lower(e.name)`,
      );
      return result.rows;
    },

    async findMedia(systemKey: string): Promise<{ image_key: string | null; video_key: string | null } | null> {
      const result = await db.query<{ image_key: string | null; video_key: string | null }>(
        `select image_key, video_key from public.training_exercises_v2 where scope = 'system' and system_key = $1`,
        [systemKey],
      );
      return result.rows[0] ?? null;
    },

    async setMedia(systemKey: string, media: { image_key?: string | null; video_key?: string | null }): Promise<boolean> {
      const sets: string[] = [];
      const values: unknown[] = [systemKey];
      if (media.image_key !== undefined) { values.push(media.image_key); sets.push(`image_key = $${values.length}`); }
      if (media.video_key !== undefined) { values.push(media.video_key); sets.push(`video_key = $${values.length}`); }
      if (!sets.length) return false;
      const result = await db.query(
        `update public.training_exercises_v2 set ${sets.join(', ')}, updated_at = now() where scope = 'system' and system_key = $1`,
        values,
      );
      return Boolean(result.rowCount);
    },
  };
}

export type ExerciseLibraryRepository = ReturnType<typeof createExerciseLibraryRepository>;
