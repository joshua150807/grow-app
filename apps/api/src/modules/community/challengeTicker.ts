import { computeProgress, type Progress } from './challengeProgress.js';
import {
  createChallengeRepository,
  type ChallengeRepository,
  type TickChallengeRow,
  type TickParticipantRow,
} from './challengeRepository.js';
import { reminderText } from './challengeText.js';
import type { CommunityNotifier } from './communityNotifier.js';

/** Local hours (challenge time zone) for the evening reminder and the daily summary. */
export const REMINDER_HOUR = 19;
export const REMINDER_LAST_HOUR = 22;
export const SUMMARY_HOUR = 21;
const TICK_LIMIT = 200;
const STANDINGS_LIMIT = 5;

type Log = (context: Record<string, unknown>, message: string) => void;

export type ChallengeTicker = { tick(): Promise<void> };

type Entry = { person: TickParticipantRow; progress: Progress };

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
}: {
  repository?: ChallengeRepository;
  notifier: Pick<CommunityNotifier, 'notifyChallengeGoal' | 'notifyChallengeReminder'>;
  log?: Log;
  /** Tests override the local hours; production uses the defaults above. */
  hours?: { reminder?: number; reminderLast?: number; summary?: number };
}): ChallengeTicker {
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
