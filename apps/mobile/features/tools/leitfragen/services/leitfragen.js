import { supabase } from '../../../../services/supabaseClient';
import { getCurrentUserId } from '../../../../services/authUser';
import { ApiError, requestApiV1 } from '../../../../services/apiClient';
import { emitGrowPointsAward } from '../../../gamification/services/growPointsEvents';

// Leitfragen laufen über das Backend (/v1): Es speichert die Antwort, prüft sie und vergibt Grow Points.
// Ist das Backend nicht erreichbar (oder lehnt die Anfrage aus technischen Gründen ab), speichert die App
// wie bisher direkt in Supabase – dann nur ohne Punkte. Antworten gehen so nie verloren.

function shouldUseDirectFallback(error) {
  if (!(error instanceof ApiError)) return true;
  // Sitzung abgelaufen oder gedrosselt: nicht am Backend vorbei schreiben, später erneut versuchen.
  return error.status !== 401 && error.status !== 429;
}

async function getAnswersDirect() {
  const userId = await getCurrentUserId();
  if (!userId) return [];

  const { data, error } = await supabase
    .from('leitfragen_answers')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

async function upsertAnswerDirect({ questionKey, answer }) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Nicht eingeloggt');

  const { data, error } = await supabase
    .from('leitfragen_answers')
    .upsert({
      user_id: userId,
      question_key: questionKey,
      answer,
      updated_at: new Date().toISOString(),
    }, {
      onConflict: 'user_id,question_key',
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getLeitfragenAnswers() {
  try {
    return await requestApiV1('/v1/leitfragen/answers', { method: 'GET' }, (payload) => {
      if (!Array.isArray(payload?.answers)) {
        throw new ApiError('Leitfragen returned an invalid response.', { code: 'LEITFRAGEN_INVALID_RESPONSE' });
      }
      return payload.answers;
    });
  } catch (error) {
    if (!shouldUseDirectFallback(error)) throw error;
    return getAnswersDirect();
  }
}

export async function upsertLeitfragenAnswer({ questionKey, answer }) {
  try {
    const result = await requestApiV1(
      `/v1/leitfragen/answers/${encodeURIComponent(questionKey)}`,
      { method: 'PUT', body: { answer } },
      (payload) => {
        if (!payload?.answer || typeof payload.answer.question_key !== 'string') {
          throw new ApiError('Leitfragen returned an invalid response.', { code: 'LEITFRAGEN_INVALID_RESPONSE' });
        }
        return payload;
      },
    );
    emitGrowPointsAward(result.growPoints, { label: 'Leitfrage' });
    if (result.areaBonus?.awarded) {
      emitGrowPointsAward(result.areaBonus, { label: 'Lebensbereich abgeschlossen' });
    }
    return result.answer;
  } catch (error) {
    if (!shouldUseDirectFallback(error)) throw error;
    return upsertAnswerDirect({ questionKey, answer });
  }
}
