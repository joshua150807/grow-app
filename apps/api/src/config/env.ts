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
  EXPO_ACCESS_TOKEN: z.string().min(1).optional().or(z.literal('')),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return envSchema.parse(env);
}

export const config = loadConfig();
