import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL('../../../supabase/migrations/20261204120000_community_reports.sql', import.meta.url);

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).toLowerCase();
}

describe('community reports migration', () => {
  it('is additive', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/\bdrop\s+(table|column|constraint|policy|index|function)\b/);
    expect(sql).not.toMatch(/\btruncate\b/);
    expect(sql).not.toMatch(/\balter\s+table\s+public\.(profiles|messages|conversations)\b/);
  });

  it('keeps reports server-only', async () => {
    const sql = await migration();
    expect(sql).toContain('alter table public.content_reports enable row level security');
    expect(sql).toContain('revoke all on table public.content_reports from anon, authenticated');
    expect(sql).toContain('grant all on table public.content_reports to service_role');
    expect(sql).not.toMatch(/grant\s+[^;]*on table public\.content_reports to authenticated/);
    expect(sql).not.toContain('create policy');
  });

  it('constrains reasons, statuses and one open report per reporter and target', async () => {
    const sql = await migration();
    expect(sql).toContain("reason in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'other')");
    expect(sql).toContain("status in ('open', 'reviewed', 'actioned', 'dismissed')");
    expect(sql).toContain('on public.content_reports (reporter_id, target_type, target_id)\n  where status = \'open\'');
  });

  it('re-checks the admin role from profiles inside the review RPC', async () => {
    const sql = await migration();
    expect(sql).toContain("select 1 from public.profiles where id = input_admin_id and role in ('admin', 'ceo')");
  });

  it('makes both RPCs security definer, service_role only', async () => {
    const sql = await migration();
    const blocks = sql.split('create function ').slice(1);
    expect(blocks).toHaveLength(2);
    for (const block of blocks) {
      const header = block.slice(0, block.indexOf('as $$'));
      expect(header).toContain('security definer');
      expect(header).toContain("set search_path = ''");
    }
    for (const signature of [
      'public.community_create_report(uuid, text, uuid, text, text)',
      'public.community_review_report(uuid, uuid, text, text, text, integer)',
    ]) {
      expect(sql).toContain(`revoke all on function ${signature} from public, anon, authenticated`);
      expect(sql).toContain(`grant execute on function ${signature} to service_role`);
    }
  });
});
