import type { AuthUser } from '../../auth/types.js';
import { config } from '../../config/index.js';
import { AppError } from '../../errors/appError.js';
import {
  GROW_POINT_RULES,
  POINTS_HOLD_HOURS,
  POINTS_PER_COIN,
  VIDEO,
  type GrowPointAction,
} from './growPointRules.js';
import {
  awardResponseSchema,
  convertCoinsRequestSchema,
  convertCoinsResponseSchema,
  feedbackAwardRequestSchema,
  growWalletResponseSchema,
  videoWatchRequestSchema,
  type GrowPointsAward,
} from './growPointsSchemas.js';
import { createGrowPointsRepository, type GrantStatus, type GrowPointsRepository } from './growPointsRepository.js';
import { checkTrainingPlausibility, deepWorkPoints, type TrainingSessionLike } from './plausibility.js';
import { createConfiguredAnswerQualityEvaluator, type AnswerQualityEvaluator } from './quality/index.js';

type Warn = (context: Record<string, unknown>, message: string) => void;

export type GrowPointsServiceOptions = {
  enabled?: boolean;
  qualityEvaluator?: AnswerQualityEvaluator;
  now?: () => Date;
  warn?: Warn;
};

const HINTS: Record<string, string> = {
  too_short: 'Für Grow Points etwas ausführlicher antworten.',
  repeated_characters: 'Für Grow Points bitte einen echten Text schreiben.',
  not_enough_letters: 'Für Grow Points bitte einen echten Text schreiben.',
  repetitive_words: 'Für Grow Points etwas abwechslungsreicher antworten.',
  keyboard_mash: 'Für Grow Points bitte einen echten Text schreiben.',
  copy_of_question: 'Für Grow Points bitte in eigenen Worten antworten.',
  duplicate_answer: 'Diese Antwort ähnelt einer anderen Antwort zu sehr. Für Grow Points bitte individuell antworten.',
  ai_rejected: 'Für Grow Points bitte ernsthaft auf die Frage eingehen.',
  // daily_limit: bewusst kein Hinweis. Am Limit bleibt die App still, die Aktion selbst klappt normal.
  too_fast: 'Kurz durchatmen – Grow Points gibt es nicht für Antworten im Sekundentakt.',
  not_watched_enough: 'Schau das Video weiter, um Grow Points zu bekommen.',
};

function award(points: number): GrowPointsAward {
  return { awarded: true, points, reason: 'granted', hint: null };
}

function noAward(reason: string): GrowPointsAward {
  return { awarded: false, points: 0, reason, hint: HINTS[reason] ?? null };
}

function fromGrant(result: { awarded: boolean; points: number; status: GrantStatus }): GrowPointsAward {
  return result.awarded ? award(result.points) : noAward(result.status);
}

export type GrowPointsService = ReturnType<typeof createGrowPointsService>;

export function createGrowPointsService(
  repository: GrowPointsRepository = createGrowPointsRepository(),
  {
    enabled = config.GROW_POINTS_V2_ENABLED,
    qualityEvaluator,
    now = () => new Date(),
    warn = (context, message) => console.warn(message, context),
  }: GrowPointsServiceOptions = {},
) {
  let evaluator = qualityEvaluator;
  const getEvaluator = () => (evaluator ??= createConfiguredAnswerQualityEvaluator());

  async function reject(userId: string, action: GrowPointAction, reason: string, metadata?: Record<string, unknown>) {
    try {
      await repository.recordRejection(userId, action, reason, metadata);
    } catch (error) {
      warn({ err: error instanceof Error ? error.message : String(error), action }, 'Could not record Grow Points rejection.');
    }
    return noAward(reason);
  }

  async function grant(
    userId: string,
    action: GrowPointAction,
    idempotencyKey: string,
    extra: { points?: number; refType?: string; refId?: string; metadata?: Record<string, unknown> } = {},
  ): Promise<GrowPointsAward> {
    const rule = GROW_POINT_RULES[action];
    const result = await repository.grant({
      userId,
      reason: action,
      points: extra.points ?? rule.points,
      idempotencyKey,
      dailyPointsLimit: rule.dailyPointsLimit,
      refType: extra.refType ?? null,
      refId: extra.refId ?? null,
      metadata: extra.metadata ?? null,
    });
    return fromGrant(result);
  }

  /**
   * Awards from other modules (training, deep work, ratings) must never break the action itself:
   * failures are logged and reported as "not awarded".
   */
  async function safely(action: GrowPointAction, operation: () => Promise<GrowPointsAward>): Promise<GrowPointsAward> {
    if (!enabled) return noAward('disabled');
    try {
      return await operation();
    } catch (error) {
      warn({ err: error instanceof Error ? error.message : String(error), action }, 'Grow Points award failed.');
      return noAward('error');
    }
  }

  return {
    async getWallet(user: AuthUser) {
      const wallet = await repository.getWallet(user.id);
      const availablePoints = Math.max(0, wallet.balance - wallet.pendingPoints);
      return growWalletResponseSchema.parse({
        points: wallet.balance,
        pendingPoints: Math.min(wallet.pendingPoints, wallet.balance),
        availablePoints,
        coins: wallet.coins,
        lifetimeCoins: wallet.lifetimeCoins,
        pointsPerCoin: POINTS_PER_COIN,
        holdHours: POINTS_HOLD_HOURS,
        convertibleCoins: Math.floor(availablePoints / POINTS_PER_COIN),
        rules: Object.values(GROW_POINT_RULES).map((rule) => ({
          action: rule.action,
          label: rule.label,
          description: rule.description,
          points: rule.points,
          dailyPointsLimit: rule.dailyPointsLimit,
          todayPoints: wallet.todayByReason[rule.action] ?? 0,
        })),
        recentAwards: wallet.recentAwards,
        enabled,
      });
    },

    async awardVideoWatch(user: AuthUser, body: unknown) {
      const input = videoWatchRequestSchema.parse(body);
      const growPoints = await safely('video_watched', async () => {
        if (input.watchedSeconds < input.durationSeconds * VIDEO.minWatchRatio) {
          return reject(user.id, 'video_watched', 'not_watched_enough', { videoId: input.videoId });
        }
        // Server clock: the time since the previous video award must cover the watched part of this video.
        const last = await repository.lastAwardAt(user.id, 'video_watched');
        const minGapMs = Math.max(VIDEO.minGapSeconds, input.durationSeconds * VIDEO.minWatchRatio) * 1000;
        if (last && now().getTime() - last.getTime() < minGapMs) {
          return reject(user.id, 'video_watched', 'too_fast', {
            videoId: input.videoId,
            secondsSinceLast: Math.round((now().getTime() - last.getTime()) / 1000),
          });
        }
        return fromGrant(await repository.awardVideo(user.id, input.videoId));
      });
      return awardResponseSchema.parse({ growPoints });
    },

    async awardFeedback(user: AuthUser, body: unknown) {
      feedbackAwardRequestSchema.parse(body ?? {});
      const growPoints = await safely('feedback_sent', async () => {
        const feedback = await repository.findRewardableFeedback(user.id);
        if (!feedback) return noAward('no_feedback');
        const quality = await getEvaluator().evaluate({ kind: 'feedback', answer: feedback.message });
        if (quality.verdict === 'reject') {
          return reject(user.id, 'feedback_sent', quality.source === 'ai' ? 'ai_rejected' : quality.reasons[0] ?? 'rejected', {
            feedbackId: feedback.id,
            reasons: quality.reasons,
          });
        }
        return grant(user.id, 'feedback_sent', `feedback_sent:${feedback.id}`, {
          refType: 'feedback',
          refId: feedback.id,
          metadata: { quality: quality.source },
        });
      });
      return awardResponseSchema.parse({ growPoints });
    },

    async convertCoins(user: AuthUser, body: unknown) {
      const input = convertCoinsRequestSchema.parse(body);
      if (!enabled) {
        throw new AppError(503, 'GROW_POINTS_DISABLED', 'Grow Coins are temporarily unavailable.');
      }
      const result = await repository.convert(user.id, input.coins, input.idempotencyKey, POINTS_PER_COIN);
      if (result.status === 'insufficient_points') {
        throw new AppError(409, 'INSUFFICIENT_GROW_POINTS', 'Not enough available Grow Points.', {
          availablePoints: result.availablePoints,
          requiredPoints: input.coins * POINTS_PER_COIN,
        });
      }
      if (result.status === 'profile_not_found') {
        throw new AppError(404, 'PROFILE_NOT_FOUND', 'Profile was not found.');
      }
      if (result.status === 'invalid') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid conversion request.');
      }
      return convertCoinsResponseSchema.parse({
        converted: true,
        coins: result.coinsBalance,
        points: result.pointsBalance,
        availablePoints: result.availablePoints,
      });
    },

    /** Called after a newly created training session (never on idempotent replays). */
    async awardTrainingSession(userId: string, session: TrainingSessionLike & { id: string }) {
      return safely('training_completed', async () => {
        const check = checkTrainingPlausibility(session, now());
        if (!check.ok) return reject(userId, 'training_completed', check.reason, { sessionId: session.id });
        return grant(userId, 'training_completed', `training_completed:${session.id}`, {
          refType: 'training_session',
          refId: session.id,
        });
      });
    },

    /** Called after a newly created deep-work session. */
    async awardDeepWorkSession(userId: string, session: { id: string; durationSeconds: number; completedAt: string }) {
      return safely('deep_work', async () => {
        const result = deepWorkPoints(session, now());
        if (result.points === 0) {
          return reject(userId, 'deep_work', 'reason' in result ? result.reason : 'too_short', { sessionId: session.id });
        }
        return grant(userId, 'deep_work', `deep_work:${userId}:${session.id}`, {
          points: result.points,
          refType: 'deep_work_session',
          refId: session.id,
          metadata: { durationSeconds: session.durationSeconds },
        });
      });
    },

    /** Called after a rating was saved. Each recommendation counts once per user for life. */
    async awardRecommendationRating(userId: string, recommendationId: string) {
      return safely('recommendation_rated', async () =>
        grant(userId, 'recommendation_rated', `recommendation_rated:${userId}:${recommendationId}`, {
          refType: 'recommendation',
          refId: recommendationId,
        }));
    },

    /** Leitfragen: the caller evaluates quality; this applies the gap rule and books the award. */
    async awardLeitfragenAnswer(userId: string, questionKey: string, minGapSeconds: number) {
      return safely('leitfragen_answer', async () => {
        const key = `leitfragen_answer:${userId}:${questionKey}`;
        if (await repository.hasAward(key)) return noAward('duplicate');
        const last = await repository.lastAwardAt(userId, 'leitfragen_answer');
        if (last && now().getTime() - last.getTime() < minGapSeconds * 1000) {
          return reject(userId, 'leitfragen_answer', 'too_fast', { questionKey });
        }
        return grant(userId, 'leitfragen_answer', key, { refType: 'leitfragen_question', refId: questionKey });
      });
    },

    async awardLeitfragenArea(userId: string, areaKey: string) {
      return safely('leitfragen_area_completed', async () =>
        grant(userId, 'leitfragen_area_completed', `leitfragen_area_completed:${userId}:${areaKey}`, {
          refType: 'leitfragen_area',
          refId: areaKey,
        }));
    },

    recordRejection: reject,

    hasAward: (key: string) => repository.hasAward(key),

    get enabled() {
      return enabled;
    },

    get qualityEvaluator() {
      return getEvaluator();
    },
  };
}
