import { z } from 'zod';
import { VIDEO } from './growPointRules.js';

export const videoWatchRequestSchema = z.object({
  videoId: z.string().uuid(),
  durationSeconds: z.number().positive().max(VIDEO.maxDurationSeconds),
  watchedSeconds: z.number().min(0).max(VIDEO.maxDurationSeconds),
}).strict();

export const feedbackAwardRequestSchema = z.object({}).strict();

export const convertCoinsRequestSchema = z.object({
  coins: z.number().int().min(1).max(100),
  idempotencyKey: z.string().trim().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/),
}).strict();

export const growPointsAwardSchema = z.object({
  awarded: z.boolean(),
  points: z.number().int().min(0),
  /** 'granted' or why nothing was awarded (e.g. 'daily_limit', 'duplicate', 'too_short'). */
  reason: z.string(),
  /** Optional German hint the app can show when nothing was awarded. */
  hint: z.string().nullable(),
});

export const growPointsRuleSchema = z.object({
  action: z.string(),
  label: z.string(),
  description: z.string(),
  points: z.number().int(),
  dailyPointsLimit: z.number().int().nullable(),
  todayPoints: z.number().int().min(0),
});

export const growWalletResponseSchema = z.object({
  points: z.number().int().min(0),
  pendingPoints: z.number().int().min(0),
  availablePoints: z.number().int().min(0),
  coins: z.number().int().min(0),
  lifetimeCoins: z.number().int().min(0),
  pointsPerCoin: z.number().int().positive(),
  holdHours: z.number().int().min(0),
  convertibleCoins: z.number().int().min(0),
  rules: z.array(growPointsRuleSchema),
  recentAwards: z.array(z.object({
    reason: z.string(),
    points: z.number().int(),
    refType: z.string().nullable(),
    refId: z.string().nullable(),
    createdAt: z.string(),
  })),
  enabled: z.boolean(),
});

export const awardResponseSchema = z.object({ growPoints: growPointsAwardSchema });

export const convertCoinsResponseSchema = z.object({
  converted: z.boolean(),
  coins: z.number().int().min(0),
  points: z.number().int().min(0),
  availablePoints: z.number().int().min(0),
});

export type GrowPointsAward = z.infer<typeof growPointsAwardSchema>;
export type GrowWalletResponse = z.infer<typeof growWalletResponseSchema>;
