import { describe, expect, it } from 'vitest';
import { checkTrainingPlausibility, deepWorkPoints, type TrainingSessionLike } from '../src/modules/growPoints/plausibility.js';

const NOW = new Date('2026-12-07T18:00:00Z');

function session(overrides: Partial<TrainingSessionLike> = {}, setGapSeconds = 120, setCount = 8): TrainingSessionLike {
  const start = new Date('2026-12-07T17:00:00Z').getTime();
  const sets = Array.from({ length: setCount }, (_, index) => ({
    completedAt: new Date(start + 60_000 + index * setGapSeconds * 1000).toISOString(),
  }));
  return {
    status: 'completed',
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(start + 45 * 60_000).toISOString(),
    pausedDurationSeconds: 0,
    exercises: [{ sets: sets.slice(0, 4) }, { sets: sets.slice(4) }],
    ...overrides,
  };
}

describe('training plausibility', () => {
  it('accepts a real workout', () => {
    expect(checkTrainingPlausibility(session(), NOW)).toEqual({ ok: true });
  });

  it.each([
    ['incomplete session', session({ status: 'incomplete' }), 'not_completed'],
    ['no timing (old client)', session({ startedAt: null, endedAt: null }), 'no_timing'],
    ['too short', session({ endedAt: '2026-12-07T17:10:00Z' }), 'too_short'],
    ['mostly paused', session({ pausedDurationSeconds: 40 * 60 }), 'too_short'],
    ['ended in the future', session({ startedAt: '2026-12-07T18:00:00Z', endedAt: '2026-12-07T19:00:00Z' }), 'ended_in_future'],
    ['too old', session({ startedAt: '2026-12-01T10:00:00Z', endedAt: '2026-12-01T11:00:00Z' }), 'too_old'],
    ['too few sets', session({}, 120, 3), 'too_few_sets'],
    ['sets clicked through in seconds', session({}, 3), 'sets_too_fast'],
  ])('rejects %s', (_label, value, reason) => {
    expect(checkTrainingPlausibility(value, NOW)).toEqual({ ok: false, reason });
  });

  it('rejects sets that are mostly ticked off at once even with one long gap', () => {
    const value = session();
    const base = Date.parse(value.exercises[0]!.sets[0]!.completedAt);
    value.exercises = [{
      sets: [0, 5, 10, 15, 20, 25, 600].map((offset) => ({ completedAt: new Date(base + offset * 1000).toISOString() })),
    }];
    expect(checkTrainingPlausibility(value, NOW)).toEqual({ ok: false, reason: 'sets_too_fast' });
  });
});

describe('deep work points', () => {
  it('awards one point per 10 minutes from 15 minutes on, capped per session', () => {
    expect(deepWorkPoints({ durationSeconds: 25 * 60, completedAt: NOW.toISOString() }, NOW)).toEqual({ points: 2 });
    expect(deepWorkPoints({ durationSeconds: 5 * 3600, completedAt: NOW.toISOString() }, NOW)).toEqual({ points: 12 });
  });

  it('awards nothing for short, future or old sessions', () => {
    expect(deepWorkPoints({ durationSeconds: 14 * 60, completedAt: NOW.toISOString() }, NOW)).toEqual({ points: 0, reason: 'too_short' });
    expect(deepWorkPoints({ durationSeconds: 3600, completedAt: '2026-12-07T20:00:00Z' }, NOW)).toEqual({ points: 0, reason: 'ended_in_future' });
    expect(deepWorkPoints({ durationSeconds: 3600, completedAt: '2026-12-01T20:00:00Z' }, NOW)).toEqual({ points: 0, reason: 'too_old' });
  });
});
