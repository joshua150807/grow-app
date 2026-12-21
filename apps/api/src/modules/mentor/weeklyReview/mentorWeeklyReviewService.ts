import type { AppConfig } from '../../../config/index.js';
import { createExpoPushClient, type ExpoPushClient } from '../../community/expoPushClient.js';
import { createPushRepository, type PushRepository } from '../../community/pushRepository.js';
import { addLocalDays, dateKey, localDayOfWeek, localParts, type LocalDate } from '../../profileStats/timezone.js';
import type { MentorActionService } from '../actions/mentorActionService.js';
import type { MentorMemoryService } from '../memory/mentorMemoryService.js';
import { MENTOR_CONSENT_VERSION } from '../mentorSchemas.js';
import type { MentorReplyEngine } from '../mentorReplyEngine.js';
import type { MentorWeeklyReviewRepository } from './mentorWeeklyReviewRepository.js';

/**
 * P3: proactive weekly review. Once a week (default Sunday from 18:00 local
 * time) every Premium user who used the mentor in the last four weeks and has
 * the review switched on gets a short review of their week as a new chat,
 * plus a push. Read-only: the mentor proposes no changes in the review.
 *
 * Several API instances may run the ticker; the claim row per user and week
 * makes sure only one of them writes and pays for a review.
 */
export type MentorWeeklyReviewConfig = Pick<
  AppConfig,
  | 'MENTOR_QUOTA_TIME_ZONE'
  | 'MENTOR_WEEKLY_REVIEW_WEEKDAY'
  | 'MENTOR_WEEKLY_REVIEW_HOUR'
  | 'MENTOR_WEEKLY_REVIEW_BATCH'
>;

export type MentorWeeklyReviewLogger = {
  info?(details: Record<string, unknown>, message: string): void;
  warn(details: Record<string, unknown>, message: string): void;
};

export type MentorWeeklyReviewDependencies = {
  repository: MentorWeeklyReviewRepository;
  replyEngine: MentorReplyEngine;
  actionService: Pick<MentorActionService, 'hasTools' | 'createToolSession'>;
  memoryService: Pick<MentorMemoryService, 'forPrompt'>;
  isPremium: (userId: string) => Promise<boolean>;
  notify: (userId: string, conversationId: string) => Promise<void>;
  config: MentorWeeklyReviewConfig;
  now?: () => Date;
  logger?: MentorWeeklyReviewLogger;
};

export type MentorWeeklyReviewTickResult = {
  due: boolean;
  created: number;
  skipped: number;
  failed: number;
};

/** Only users who used the mentor recently get a review (no costs for dormant accounts). */
export const WEEKLY_REVIEW_ACTIVE_DAYS = 28;

/** Internal trigger; never stored or shown. */
const REVIEW_TRIGGER = 'Bitte erstelle mein Wochenreview für die letzten 7 Tage.';

function shortDate(date: LocalDate) {
  return `${String(date.day).padStart(2, '0')}.${String(date.month).padStart(2, '0')}.`;
}

export function weeklyReviewTitle(weekStart: LocalDate, today: LocalDate): string {
  return `Wochenreview ${shortDate(weekStart)}–${shortDate(today)}${today.year}`;
}

function errorCodeOf(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  return 'UNKNOWN';
}

export function createMentorWeeklyReviewService(dependencies: MentorWeeklyReviewDependencies) {
  const { repository, replyEngine, actionService, memoryService, config } = dependencies;
  const now = dependencies.now ?? (() => new Date());
  let running = false;

  /** The reviewed week when a review is due right now, otherwise null. */
  function dueWindow(instant: Date) {
    const local = localParts(instant, config.MENTOR_QUOTA_TIME_ZONE);
    const today: LocalDate = { year: local.year, month: local.month, day: local.day };
    if (localDayOfWeek(today) + 1 !== config.MENTOR_WEEKLY_REVIEW_WEEKDAY) return null;
    if (local.hour < config.MENTOR_WEEKLY_REVIEW_HOUR) return null;
    const weekStart = addLocalDays(today, -6);
    return { today, weekStart, weekStartKey: dateKey(weekStart), usageDate: dateKey(today) };
  }

  async function reviewUser(
    candidate: Awaited<ReturnType<MentorWeeklyReviewRepository['listCandidates']>>[number],
    window: NonNullable<ReturnType<typeof dueWindow>>,
    instant: Date,
  ): Promise<'created' | 'skipped' | 'failed' | 'taken'> {
    const userId = candidate.user_id;
    if (!(await repository.claim(userId, window.weekStartKey))) return 'taken';

    try {
      if (!(await dependencies.isPremium(userId))) {
        await repository.finish(userId, window.weekStartKey, 'skipped', 'NOT_PREMIUM');
        return 'skipped';
      }

      const toolSession = actionService.hasTools()
        ? actionService.createToolSession(userId, {
          journal_access_enabled: candidate.journal_access_enabled,
          notes_access_enabled: candidate.notes_access_enabled,
        }, { readOnly: true })
        : null;
      const memories = candidate.memory_enabled
        ? await memoryService.forPrompt(userId).catch(() => [])
        : [];

      const reply = await replyEngine.generateReply({
        history: [],
        userMessage: REVIEW_TRIGGER,
        now: instant,
        timeZone: config.MENTOR_QUOTA_TIME_ZONE,
        memories,
        weeklyReview: true,
        persona: candidate.persona ?? 'balanced',
        ...(toolSession ? { tools: toolSession.tools, onToolCall: toolSession.onToolCall } : {}),
      });

      const conversationId = await repository.save({
        userId,
        weekStart: window.weekStartKey,
        usageDate: window.usageDate,
        title: weeklyReviewTitle(window.weekStart, window.today),
        content: reply.content,
        promptVersion: reply.promptVersion,
        provider: reply.provider,
        model: reply.model,
        inputTokens: reply.inputTokens,
        outputTokens: reply.outputTokens,
      });

      await dependencies.notify(userId, conversationId).catch((error) => {
        dependencies.logger?.warn({ code: errorCodeOf(error) }, 'Mentor weekly review push failed');
      });
      return 'created';
    } catch (error) {
      // No automatic retry: a failing provider must not cause repeated costs.
      dependencies.logger?.warn({ code: errorCodeOf(error) }, 'Mentor weekly review failed');
      await repository.finish(userId, window.weekStartKey, 'failed', errorCodeOf(error)).catch(() => undefined);
      return 'failed';
    }
  }

  return {
    dueWindow,

    async tick(): Promise<MentorWeeklyReviewTickResult> {
      const result: MentorWeeklyReviewTickResult = { due: false, created: 0, skipped: 0, failed: 0 };
      if (running) return result;
      const instant = now();
      const window = dueWindow(instant);
      if (!window) return result;
      result.due = true;

      running = true;
      try {
        const candidates = await repository.listCandidates({
          weekStart: window.weekStartKey,
          activeSince: new Date(instant.getTime() - WEEKLY_REVIEW_ACTIVE_DAYS * 24 * 60 * 60 * 1000),
          consentVersion: MENTOR_CONSENT_VERSION,
          limit: config.MENTOR_WEEKLY_REVIEW_BATCH,
        });
        // One after another: keeps provider rate limits and costs predictable.
        for (const candidate of candidates) {
          const outcome = await reviewUser(candidate, window, instant);
          if (outcome === 'created') result.created += 1;
          if (outcome === 'skipped') result.skipped += 1;
          if (outcome === 'failed') result.failed += 1;
        }
        if (candidates.length) {
          dependencies.logger?.info?.({ ...result, candidates: candidates.length }, 'Mentor weekly review tick');
        }
        return result;
      } finally {
        running = false;
      }
    },
  };
}

export type MentorWeeklyReviewService = ReturnType<typeof createMentorWeeklyReviewService>;

/** Push "Dein Wochenreview ist da" through the existing Expo push tokens. */
export function createMentorWeeklyReviewNotifier({
  repository = createPushRepository(),
  client = createExpoPushClient(),
}: { repository?: Pick<PushRepository, 'getUserTokens' | 'deleteTokens'>; client?: ExpoPushClient } = {}) {
  return async function notify(userId: string, conversationId: string) {
    const tokens = [...new Set((await repository.getUserTokens(userId)).map((recipient) => recipient.token))];
    if (tokens.length === 0) return;
    const result = await client.send(tokens.map((token) => ({
      to: token,
      title: 'Dein Wochenreview ist da',
      body: 'Dein Mentor hat auf deine Woche geschaut. Schau rein und plane die nächste.',
      data: { type: 'mentor_weekly_review', conversation_id: conversationId },
      sound: 'default' as const,
      channelId: 'social',
    })));
    if (result.invalidTokens.length) await repository.deleteTokens(result.invalidTokens);
  };
}
