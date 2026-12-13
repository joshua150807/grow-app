import { computeProgress, rankEntries, type Progress } from './challengeProgress.js';
import { challengeRewardPoints } from '../growPoints/growPointRules.js';
import {
  MAX_COUNTED_STEPS_PER_DAY,
  createChallengeRepository,
  type ResultChallengeRow,
  type ChallengeRepository,
  type TickChallengeRow,
  type TickParticipantRow,
} from './challengeRepository.js';
import { reminderText, resultText } from './challengeText.js';
import type { CommunityNotifier } from './communityNotifier.js';
import { createGrowPointsRepository, type GrowPointsRepository } from '../growPoints/growPointsRepository.js';

/** Local hours (challenge time zone) for the evening reminder and the daily summary. */
export const REMINDER_HOUR = 19;
export const REMINDER_LAST_HOUR = 22;
export const SUMMARY_HOUR = 21;
/** C4: results, Grow Points and the result push go out from this hour the morning after the end. */
export const RESULTS_HOUR = 8;
/** C4: more than this share of days at the step cap means no Grow Points (likely faked steps). */
export const MAX_CAPPED_STEP_DAY_SHARE = 0.5;
const TICK_LIMIT = 200;
const STANDINGS_LIMIT = 5;

type Log = (context: Record<string, unknown>, message: string) => void;

export type ChallengeTicker = { tick(): Promise<void> };

type Entry = { person: TickParticipantRow; progress: Progress; cappedDays: number };

/** C4: books Grow Points (grow_points_grant) or records why not; injected so tests need no ledger. */
export type ChallengePointsGranter = {
  grant(input: { userId: string; challengeId: string; points: number; title: string; days: number }): Promise<{ awarded: boolean; points: number }>;
  reject(userId: string, challengeId: string, reasonCode: string, metadata: Record<string, unknown>): Promise<void>;
};

/**
 * C3: background work for challenges, run every few minutes from the API process.
 * Every message and push is claimed with an UPDATE first, so several instances never send twice.
 *   - "startet heute" in the chat when a challenge starts later than it was created
 *   - "@x hat das Ziel erreicht" (chat + push) once per person
 *   - daily summary at 21:00 in the chat
 *   - "Die Challenge ist vorbei" with everybody who made it
 *   - reminder push at 19:00 for daily goals still open today (private and Grow challenges)
 */
export function createChallengeTicker({
  repository = createChallengeRepository(),
  notifier,
  log = () => undefined,
  hours = {},
  points = null,
}: {
  repository?: ChallengeRepository;
  notifier: Pick<CommunityNotifier, 'notifyChallengeGoal' | 'notifyChallengeReminder' | 'notifyChallengeResult'>;
  log?: Log;
  /** Tests override the local hours; production uses the defaults above. */
  hours?: { reminder?: number; reminderLast?: number; summary?: number; results?: number };
  points?: ChallengePointsGranter | null;
}): ChallengeTicker {
  const resultsHour = hours.results ?? RESULTS_HOUR;
  const reminderHour = hours.reminder ?? REMINDER_HOUR;
  const reminderLastHour = hours.reminderLast ?? REMINDER_LAST_HOUR;
  const summaryHour = hours.summary ?? SUMMARY_HOUR;
  async function entriesFor(row: TickChallengeRow): Promise<Entry[]> {
    const people = await repository.listTickParticipants(row.id);
    if (people.length === 0) return [];
    const values = await repository.dailyValues([row.id], null);
    return people.map((person) => {
      const own = new Map(values.filter((value) => value.user_id === person.user_id).map((value) => [value.day, Number(value.value)]));
      return {
        person,
        cappedDays: row.metric === 'steps' ? [...own.values()].filter((value) => value >= MAX_COUNTED_STEPS_PER_DAY).length : 0,
        progress: computeProgress({
          goalType: row.goal_type,
          target: row.target,
          startsOn: row.starts_on,
          endsOn: row.ends_on,
          today: row.today,
          joinedOn: person.joined_on,
          values: own,
        }),
      };
    });
  }

  async function handle(row: TickChallengeRow) {
    const ended = row.today > row.ends_on;
    const running = !ended && row.today >= row.starts_on;
    const chat = row.kind === 'private' ? row.conversation_id : null;
    const info = { challenge_id: row.id, challenge_title: row.title, metric: row.metric, goal_type: row.goal_type, target: row.target };

    if (chat && running && !row.start_announced && await repository.claimStart(row.id)) {
      if (row.today === row.starts_on && row.starts_on > row.created_on) {
        await repository.addSystemMessage(chat, 'challenge_started', null, info);
      }
    }

    const wantsSummary = chat && running && row.local_hour >= summaryHour && row.summary_on !== row.today;
    const wantsReminder = running && row.goal_type === 'daily' && row.local_hour >= reminderHour && row.local_hour <= reminderLastHour;
    const wantsEnd = chat && ended && !row.end_announced;
    if (!chat && !wantsReminder) return;

    const entries = await entriesFor(row);

    if (chat) {
      for (const entry of entries) {
        if (!entry.progress.completed || entry.person.goal_announced) continue;
        if (!(await repository.claimGoal(row.id, entry.person.user_id))) continue;
        await repository.addSystemMessage(chat, 'challenge_goal', entry.person.user_id, info);
        await notifier.notifyChallengeGoal({
          challengeId: row.id,
          conversationId: chat,
          title: row.title,
          achieverId: entry.person.user_id,
          achieverUsername: entry.person.username,
        });
      }
    }

    if (wantsSummary && entries.length > 0 && await repository.claimSummary(row.id, row.today)) {
      await repository.addSystemMessage(chat!, 'challenge_summary', null, { ...info, ...summaryOf(row, entries) });
    }

    if (wantsEnd && await repository.claimEnd(row.id)) {
      await repository.addSystemMessage(chat!, 'challenge_ended', null, {
        ...info,
        completed_usernames: entries.filter((entry) => entry.progress.completed).map((entry) => entry.person.username),
        podium: podiumOf(entries, row),
      });
    }

    if (wantsReminder) {
      const claimed = new Set(await repository.claimReminders(row.id, row.today));
      for (const entry of entries) {
        if (!claimed.has(entry.person.user_id) || entry.person.joined_on > row.today) continue;
        const missing = row.target - entry.progress.today;
        if (missing <= 0) continue;
        await notifier.notifyChallengeReminder({
          challengeId: row.id,
          userId: entry.person.user_id,
          title: row.title,
          body: reminderText(row.metric, missing, row.title),
        });
      }
    }
  }

  /** C4: places, Grow Points (Grow challenges, goal reached, plausible steps) and one result push each. */
  async function book(row: ResultChallengeRow) {
    if (!(await repository.claimResults(row.id))) return;
    const entries = await entriesFor(row);
    const ranked = rankEntries(entries.map((entry) => ({ ...entry, username: entry.person.username })), row.goal_type, row.ranking_enabled);
    for (const entry of ranked) {
      const completed = entry.progress.completed;
      let earned = 0;
      if (row.kind === 'official' && completed && points) {
        const reward = challengeRewardPoints(row.days_total);
        if (entry.cappedDays > entry.progress.required_days * MAX_CAPPED_STEP_DAY_SHARE) {
          await points.reject(entry.person.user_id, row.id, 'challenge_steps_capped', {
            capped_days: entry.cappedDays,
            required_days: entry.progress.required_days,
          });
        } else {
          const grant = await points.grant({ userId: entry.person.user_id, challengeId: row.id, points: reward, title: row.title, days: row.days_total });
          earned = grant.awarded ? grant.points : 0;
        }
      }
      await repository.saveResult(row.id, entry.person.user_id, { rank: entry.rank, completed, points: earned });
      await notifier.notifyChallengeResult({
        challengeId: row.id,
        userId: entry.person.user_id,
        title: row.title,
        body: resultText({ completed, rank: entry.rank, points: earned, people: ranked.length }),
      });
    }
  }

  return {
    async tick() {
      const rows = await repository.listForTick(TICK_LIMIT);
      for (const row of rows) {
        try {
          await handle(row);
        } catch (error) {
          log({ event: 'community_challenge_tick_failed', challengeId: row.id, error: error instanceof Error ? error.message : String(error) }, 'Challenge tick failed');
        }
      }
      // After the end messages above, so "ist vorbei" comes before the result push.
      for (const row of await repository.listForResults(TICK_LIMIT, resultsHour)) {
        try {
          await book(row);
        } catch (error) {
          log({ event: 'community_challenge_results_failed', challengeId: row.id, error: error instanceof Error ? error.message : String(error) }, 'Challenge results failed');
        }
      }
    },
  };
}

/** Daily goals: who made it today; total goals: the top 5 by percent. */
export function summaryOf(row: Pick<TickChallengeRow, 'goal_type' | 'target' | 'today'>, entries: Entry[]) {
  if (row.goal_type === 'daily') {
    const met = entries.filter((entry) => entry.progress.today >= row.target).map((entry) => entry.person.username);
    return { day: row.today, met_usernames: met, open_count: entries.length - met.length };
  }
  const standings = [...entries]
    .sort((a, b) => b.progress.total - a.progress.total || a.person.username.localeCompare(b.person.username))
    .slice(0, STANDINGS_LIMIT)
    .map((entry) => ({ username: entry.person.username, percent: Math.round(entry.progress.percent * 100) }));
  return { day: row.today, standings, people: entries.length };
}

/** C4: places 1–3 for the end message (ties share a place); empty without ranking. */
export function podiumOf(entries: Entry[], row: Pick<TickChallengeRow, 'goal_type'> & { ranking_enabled?: boolean }) {
  if (row.ranking_enabled === false) return [];
  return rankEntries(entries.map((entry) => ({ ...entry, username: entry.person.username })), row.goal_type, true)
    .filter((entry) => entry.rank !== null && entry.rank <= 3)
    .map((entry) => ({ username: entry.person.username, rank: entry.rank }));
}

/** C4: real booking through grow_points_grant; the key challenge:<id>:<user> makes it happen once. */
export function createChallengePointsGranter(repository: GrowPointsRepository = createGrowPointsRepository()): ChallengePointsGranter {
  return {
    async grant({ userId, challengeId, points, title, days }) {
      const result = await repository.grant({
        userId,
        reason: 'challenge_completed',
        points,
        idempotencyKey: `challenge:${challengeId}:${userId}`,
        dailyPointsLimit: null,
        refType: 'community_challenge',
        refId: challengeId,
        metadata: { title, days },
      });
      return { awarded: result.awarded, points: result.points };
    },
    async reject(userId, challengeId, reasonCode, metadata) {
      await repository.recordRejection(userId, 'challenge_completed', reasonCode, { challenge_id: challengeId, ...metadata });
    },
  };
}
