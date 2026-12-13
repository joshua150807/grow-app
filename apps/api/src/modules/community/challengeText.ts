import type { ChallengeMetric } from './challengeRepository.js';

// C3: German texts for challenge pushes (the app formats the chat system messages itself).

export function formatNumber(value: number): string {
  return String(Math.max(0, Math.round(value))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatMetricValue(metric: ChallengeMetric, value: number): string {
  const number = Math.max(0, Math.round(value));
  if (metric === 'deep_work_minutes') {
    if (number < 60) return `${number} Min.`;
    const rest = number % 60;
    return rest ? `${Math.floor(number / 60)} Std. ${rest} Min.` : `${Math.floor(number / 60)} Std.`;
  }
  if (metric === 'training_sessions') return number === 1 ? '1 Training' : `${number} Trainings`;
  return `${formatNumber(number)} Schritte`;
}

/** "Dir fehlen heute noch 2.000 Schritte für „10k Woche“." */
export function reminderText(metric: ChallengeMetric, missing: number, title: string): string {
  return `Dir fehlen heute noch ${formatMetricValue(metric, missing)} für „${title}“.`;
}
