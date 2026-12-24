import 'dotenv/config';
import { z } from 'zod';

const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');

const envSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  SUPABASE_URL: z.string().url().optional().or(z.literal('')),
  SUPABASE_ANON_KEY: z.string().min(1).optional().or(z.literal('')),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional().or(z.literal('')),
  USERNAME_LOGIN_V1_ENABLED: z.enum(['true', 'false']).optional(),
  // Header that the hosting edge overwrites with the real client IP (Railway: x-real-ip).
  // Unset = use the socket peer address. Never point this at a header clients can set.
  CLIENT_IP_HEADER: z.string().regex(/^[A-Za-z0-9-]{1,64}$/).optional().or(z.literal('')),
  SUPABASE_JWT_SECRET: z.string().min(1).optional().or(z.literal('')),
  COMMUNITY_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  // Kill switch for the Social-Profil routes (follows, posts, stories). Off unless set.
  SOCIAL_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  // Emergency switches below SOCIAL_ENABLED (S9-S13): on unless set to "false".
  STORIES_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  SOCIAL_VIDEO_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  EXPO_ACCESS_TOKEN: z.string().min(1).optional().or(z.literal('')),
  // Content moderation (Social-Profil). Free OpenAI moderation endpoint; without a key every
  // upload goes to the admin queue (fail-closed).
  OPENAI_API_KEY: z.string().trim().optional(),
  OPENAI_MODERATION_MODEL: z.string().trim().min(1).default('omni-moderation-latest'),
  // Cloudflare R2 bucket for social media (private; access only via presigned URLs).
  // Checked loosely on purpose: a typo here disables media uploads (503), never the whole API.
  R2_ACCOUNT_ID: z.string().trim().optional(),
  R2_ACCESS_KEY_ID: z.string().trim().optional(),
  R2_SECRET_ACCESS_KEY: z.string().trim().optional(),
  R2_SOCIAL_BUCKET: z.string().trim().optional(),
  // "eu" for EU buckets (endpoint <account>.eu.r2.cloudflarestorage.com).
  R2_JURISDICTION: z.string().trim().toLowerCase().optional(),
  // B6: GIFs and stickers in chats (GIPHY). Without a key the app hides GIFs. The content rating
  // is fixed here; the app cannot change it.
  GIPHY_API_KEY: z.string().trim().optional(),
  GIPHY_RATING: z.enum(['g', 'pg', 'pg-13']).default('pg'),
  // Grow Points V2 kill switch: 'false' stops all new awards and coin conversions (reads keep working).
  GROW_POINTS_V2_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  // Optional AI check for borderline free-text answers. Off until both the flag and the key are set.
  GROW_POINTS_AI_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  ANTHROPIC_API_KEY: z.string().min(1).optional().or(z.literal('')),
  GROW_POINTS_AI_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  GROW_POINTS_AI_DAILY_LIMIT: z.coerce.number().int().min(0).max(1_000_000).default(500),
  // Monetarisierung (docs/monetization/v1-plan.md). Jeder Bereich hat einen eigenen Kill-Switch,
  // alle sind aus, solange sie nicht gesetzt sind. Die App liest sie über GET /v1/monetization/config.
  ADS_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  // Notschalter unterhalb von ADS_ENABLED: an, solange nicht "false".
  ADMOB_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  SPONSOR_ADS_ENABLED: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  // Ein Werbe-Seed nach ADS_FIRST_SLOT_AFTER Videos, danach alle ADS_FEED_INTERVAL Videos.
  ADS_FEED_INTERVAL: z.coerce.number().int().min(3).max(50).default(7),
  ADS_FIRST_SLOT_AFTER: z.coerce.number().int().min(1).max(50).default(5),
  // Nur nicht-personalisierte Werbung und Kennzeichnung "unter Einwilligungsalter" (DSGVO Art. 8)
  // für alle Nutzer, solange Grow kein Alter abfragt. "true" = vorsichtige Variante.
  ADS_NON_PERSONALIZED_ONLY: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  AFFILIATE_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  // Amazon-PartnerNet-Tracking-ID, z. B. "grow-21". Ohne Tag bleiben Shop-Links aus.
  AMAZON_PARTNER_TAG: z.string().trim().regex(/^[A-Za-z0-9-]{1,64}$/).optional().or(z.literal('')),
  PREMIUM_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  // RevenueCat: Webhook-Authorization-Header (frei gewählt im RevenueCat-Dashboard) und
  // Secret API Key (v1) für den Server-Abgleich. Ohne Secret antwortet der Webhook 503.
  REVENUECAT_WEBHOOK_SECRET: z.string().trim().min(16).optional().or(z.literal('')),
  REVENUECAT_SECRET_API_KEY: z.string().trim().min(1).optional().or(z.literal('')),
  REVENUECAT_ENTITLEMENT_ID: z.string().trim().regex(/^[A-Za-z0-9_.-]{1,64}$/).default('premium'),
  // Birth date at registration (once per account). Needs migration 20270120180000.
  AGE_DECLARATION_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  // In-app account deletion (DELETE /v1/account). Needs SUPABASE_SERVICE_ROLE_KEY.
  ACCOUNT_DELETION_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  MENTOR_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  MENTOR_PROVIDER: z.enum(['mock', 'anthropic']).default('mock'),
  MENTOR_ANTHROPIC_MODEL: z.string().min(1).default('claude-sonnet-5-5'),
  MENTOR_ANTHROPIC_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('low'),
  MENTOR_MEMORY_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  MENTOR_MEMORY_MAX_ACTIVE: z.coerce.number().int().min(10).max(500).default(100),
  MENTOR_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
  MENTOR_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(256).max(16000).default(4096),
  MENTOR_HISTORY_MESSAGES: z.coerce.number().int().min(2).max(100).default(20),
  // Grow Premium (docs/monetization/v1-plan.md, M5): 0 = mentor only with Premium.
  MENTOR_FREE_DAILY_LIMIT: z.coerce.number().int().min(0).max(1000).default(0),
  MENTOR_PREMIUM_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(20),
  // P3 weekly review (Premium only): own kill switch, ISO weekday (7 = Sunday) and local hour.
  MENTOR_WEEKLY_REVIEW_ENABLED: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  MENTOR_WEEKLY_REVIEW_WEEKDAY: z.coerce.number().int().min(1).max(7).default(7),
  MENTOR_WEEKLY_REVIEW_HOUR: z.coerce.number().int().min(0).max(23).default(18),
  MENTOR_WEEKLY_REVIEW_BATCH: z.coerce.number().int().min(1).max(200).default(20),
  MENTOR_BURST_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(120).default(6),
  MENTOR_QUOTA_TIME_ZONE: z.string().min(1).refine((value) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Invalid IANA time zone.').default('Europe/Berlin'),
}).superRefine((value, context) => {
  if (value.MENTOR_PROVIDER === 'anthropic' && !value.ANTHROPIC_API_KEY) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['ANTHROPIC_API_KEY'],
      message: 'ANTHROPIC_API_KEY is required when MENTOR_PROVIDER=anthropic.',
    });
  }
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return envSchema.parse(env);
}

export const config = loadConfig();
