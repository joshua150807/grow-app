import { supabase } from "../../../../services/supabaseClient";
import { getCurrentUserId } from '../../../../services/authUser';
import { assertOnline } from '../../../../lib/offline/offlineGuard';

const CATEGORY_MAP = ['monthly', 'yearly', 'lifetime'];

export async function getGoals(categoryIndex) {
  const userId = await getCurrentUserId();
  if (!userId) return [];

  const { data, error } = await supabase
    .from('goals')
    .select('*')
    .eq('user_id', userId)
    .eq('category', CATEGORY_MAP[categoryIndex])
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data;
}

export async function addGoal(name, categoryIndex, deadline) {
  assertOnline();
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Nicht eingeloggt');

  const { data, error } = await supabase
    .from('goals')
    .insert({
      user_id: userId,
      name,
      category: CATEGORY_MAP[categoryIndex],
      deadline: deadline || null,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function toggleGoal(id, completed) {
  assertOnline();
  const { data, error } = await supabase
    .from('goals')
    .update({
      completed,
      completed_at: completed ? new Date().toISOString() : null,
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateGoal(id, name, deadline) {
  assertOnline();
  const { data, error } = await supabase
    .from('goals')
    .update({
      name,
      deadline: deadline || null,
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteGoal(id) {
  assertOnline();
  const { error } = await supabase
    .from('goals')
    .delete()
    .eq('id', id);

  if (error) throw error;
}