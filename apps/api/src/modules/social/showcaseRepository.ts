import type pg from 'pg';
import { getPgPool } from '../../db/client.js';
import type { RecommendationType, ShowcaseInput, ShowcaseVisibility } from './showcaseSchemas.js';

type Queryable = Pick<pg.Pool, 'query' | 'connect'>;

export type ShowcaseItemRow = {
  id: string;
  kind: 'goal' | 'achievement' | 'recommendation';
  position: number;
  title: string;
  comment: string;
  recommendation_type: RecommendationType | null;
  link_url: string | null;
};

export type ShowcaseAccessRow = {
  /** The owner blocked the viewer or the viewer blocked the owner. */
  blocked: boolean;
  visibility: ShowcaseVisibility;
  follow_status: 'pending' | 'accepted' | null;
};

export type ShowcaseRepository = {
  /** Null when the profile does not exist. */
  getAccess(viewerId: string, ownerId: string): Promise<ShowcaseAccessRow | null>;
  listItems(ownerId: string): Promise<ShowcaseItemRow[]>;
  replaceItems(ownerId: string, input: ShowcaseInput): Promise<ShowcaseItemRow[]>;
};

const ITEM_COLUMNS = 'id, kind, position, title, comment, recommendation_type, link_url';
const ITEM_ORDER = `order by case kind when 'goal' then 0 when 'achievement' then 1 else 2 end, position`;

export function createShowcaseRepository(db: Queryable | null = null): ShowcaseRepository {
  const pool = () => db ?? getPgPool();

  return {
    async getAccess(viewerId, ownerId) {
      const result = await pool().query<ShowcaseAccessRow>(`
        select
          exists (
            select 1 from public.user_blocks as block
            where (block.blocker_id = $1 and block.blocked_id = profile.id)
               or (block.blocker_id = profile.id and block.blocked_id = $1)
          ) as blocked,
          coalesce(settings.showcase_visibility, 'everyone') as visibility,
          follow.status as follow_status
        from public.profiles as profile
        left join public.social_profile_settings as settings on settings.user_id = profile.id
        left join public.follows as follow on follow.follower_id = $1 and follow.followee_id = profile.id
        where profile.id = $2
      `, [viewerId, ownerId]);
      return result.rows[0] ?? null;
    },

    async listItems(ownerId) {
      const result = await pool().query<ShowcaseItemRow>(
        `select ${ITEM_COLUMNS} from public.social_profile_showcase_items where user_id = $1 ${ITEM_ORDER}`,
        [ownerId],
      );
      return result.rows;
    },

    async replaceItems(ownerId, input) {
      const rows: Array<[string, number, string, string, string | null, string | null]> = [];
      if (input.goal) rows.push(['goal', 0, input.goal.title, input.goal.comment, null, null]);
      input.achievements.forEach((item, index) => rows.push(['achievement', index, item.title, item.comment, null, null]));
      input.recommendations.forEach((item, index) => rows.push(['recommendation', index, item.title, item.comment, item.type, item.link]));

      const client = await pool().connect();
      try {
        await client.query('begin');
        // Serialises concurrent saves of the same person (two devices).
        await client.query('select pg_advisory_xact_lock(hashtextextended($1, 42))', [`showcase:${ownerId}`]);
        await client.query('delete from public.social_profile_showcase_items where user_id = $1', [ownerId]);
        if (rows.length > 0) {
          await client.query(
            `insert into public.social_profile_showcase_items
               (user_id, kind, position, title, comment, recommendation_type, link_url)
             select $1, item.kind, item.position, item.title, item.comment, item.recommendation_type, item.link_url
               from unnest($2::text[], $3::smallint[], $4::text[], $5::text[], $6::text[], $7::text[])
                 as item(kind, position, title, comment, recommendation_type, link_url)`,
            [
              ownerId,
              rows.map((row) => row[0]),
              rows.map((row) => row[1]),
              rows.map((row) => row[2]),
              rows.map((row) => row[3]),
              rows.map((row) => row[4]),
              rows.map((row) => row[5]),
            ],
          );
        }
        const saved = await client.query<ShowcaseItemRow>(
          `select ${ITEM_COLUMNS} from public.social_profile_showcase_items where user_id = $1 ${ITEM_ORDER}`,
          [ownerId],
        );
        await client.query('commit');
        return saved.rows;
      } catch (error) {
        await client.query('rollback').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
