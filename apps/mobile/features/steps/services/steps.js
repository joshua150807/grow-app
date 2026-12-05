import { supabase } from '../../../services/supabaseClient';
import { getCurrentUserId } from '../../../services/authUser';
import { localDateKey, selectStepUpdates } from '../utils/stepBackfill';

/** Stores today's steps (or the given local day). Without a date it behaves exactly as before. */
export async function upsertSteps(steps, dateKey = localDateKey(new Date())) {
  const userId = await getCurrentUserId();
  if (!userId) return;

  const { error } = await supabase
    .from('step_counts')
    .upsert(
      {
        user_id: userId,
        date: dateKey,
        steps,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,date' }
    );

  if (error) throw error;
}

/**
 * Completes past days with pedometer values ([{ dateKey, steps }]). Only days whose new value is higher than the
 * stored one are written, so a stored day never shrinks. Returns the number of written days.
 */
export async function upsertPastSteps(measured) {
  const userId = await getCurrentUserId();
  if (!userId || !Array.isArray(measured) || measured.length === 0) return 0;

  const dates = measured.map((entry) => entry.dateKey);
  const { data: stored, error: readError } = await supabase
    .from('step_counts')
    .select('date, steps')
    .eq('user_id', userId)
    .in('date', dates);
  if (readError) throw readError;

  const updates = selectStepUpdates(measured, stored);
  if (updates.length === 0) return 0;

  const updatedAt = new Date().toISOString();
  const { error } = await supabase
    .from('step_counts')
    .upsert(
      updates.map((row) => ({ user_id: userId, date: row.date, steps: row.steps, updated_at: updatedAt })),
      { onConflict: 'user_id,date' }
    );
  if (error) throw error;
  return updates.length;
}
