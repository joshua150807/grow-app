import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const migrationUrl = new URL(
  '../../../supabase/migrations/20261130120000_restrict_videos_read_policy.sql',
  import.meta.url,
);

async function migration() {
  return (await readFile(migrationUrl, 'utf8')).toLowerCase();
}

describe('videos read policy migration', () => {
  it('removes the public read-all policy', async () => {
    const sql = await migration();
    expect(sql).toContain('drop policy if exists "anyone can read videos" on public.videos');
    expect(sql).not.toMatch(/using\s*\(\s*true\s*\)/);
  });

  it('limits public reads to active videos and keeps admin/ceo access', async () => {
    const sql = await migration();
    expect(sql).toMatch(/create policy "active videos are readable"[\s\S]*for select[\s\S]*to anon, authenticated[\s\S]*using \(is_active = true\)/);
    expect(sql).toMatch(/create policy "admins can read all videos"[\s\S]*for select[\s\S]*to authenticated/);
    expect(sql).toContain("p.role in ('admin', 'ceo')");
    expect(sql).toContain('p.id = auth.uid()');
  });

  it('adds no write policies, keeps RLS and touches no other table', async () => {
    const sql = await migration();
    expect(sql).not.toMatch(/for (insert|update|delete|all)/);
    expect(sql).not.toContain('disable row level security');
    expect(sql).not.toMatch(/\b(grant|revoke)\b/);
    expect(sql).not.toMatch(/\bon public\.(?!videos\b)/);
  });
});
