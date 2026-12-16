import { z } from 'zod';

/** Profile cards (Profil-Redesign): "Mein Ziel", "Meine Erfolge", "Meine Top 5". */
export const SHOWCASE_MAX_ACHIEVEMENTS = 10;
export const SHOWCASE_MAX_RECOMMENDATIONS = 5;
export const SHOWCASE_TITLE_MAX = 60;
export const SHOWCASE_RECOMMENDATION_TITLE_MAX = 80;
export const SHOWCASE_COMMENT_MAX = 300;
export const SHOWCASE_LINK_MAX = 500;

export const RECOMMENDATION_TYPES = ['book', 'youtube', 'podcast', 'movie', 'course', 'other'] as const;
export type RecommendationType = (typeof RECOMMENDATION_TYPES)[number];

export const SHOWCASE_VISIBILITIES = ['everyone', 'followers'] as const;
export type ShowcaseVisibility = (typeof SHOWCASE_VISIBILITIES)[number];

// Control characters other than line breaks never belong in profile text.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g;

function clean(value: string): string {
  return value.replace(CONTROL_CHARS, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Titles stay on one line. */
const titleSchema = (max: number) => z.string()
  .transform((value) => clean(value).replace(/\s+/g, ' '))
  .pipe(z.string().min(1).max(max));

const commentSchema = z.string()
  .transform(clean)
  .pipe(z.string().max(SHOWCASE_COMMENT_MAX))
  .optional()
  .transform((value) => value ?? '');

/** Only https links to a real host name; no credentials, no IP addresses. */
export function isAllowedLink(value: string): boolean {
  if (value.length > SHOWCASE_LINK_MAX || !value.startsWith('https://')) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.endsWith('.')) return false;
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) return false;
  return /^[a-z0-9.-]+$/.test(host);
}

const linkSchema = z.string()
  .transform((value) => value.trim())
  .refine((value) => value === '' || isAllowedLink(value), { message: 'Only https links are allowed.' })
  .optional()
  .nullable()
  .transform((value) => (value ? value : null));

const entrySchema = z.object({
  title: titleSchema(SHOWCASE_TITLE_MAX),
  comment: commentSchema,
}).strict();

const recommendationSchema = z.object({
  type: z.enum(RECOMMENDATION_TYPES),
  title: titleSchema(SHOWCASE_RECOMMENDATION_TITLE_MAX),
  comment: commentSchema,
  link: linkSchema,
}).strict();

/** PUT /social/me/showcase replaces all three cards at once. Empty means the card is hidden. */
export const showcaseInputSchema = z.object({
  goal: entrySchema.nullable(),
  achievements: z.array(entrySchema).max(SHOWCASE_MAX_ACHIEVEMENTS),
  recommendations: z.array(recommendationSchema).max(SHOWCASE_MAX_RECOMMENDATIONS),
}).strict();

export type ShowcaseInput = z.infer<typeof showcaseInputSchema>;

export type ShowcaseEntry = { id: string; title: string; comment: string };
export type ShowcaseRecommendation = ShowcaseEntry & { type: RecommendationType; link: string | null };

export type Showcase = {
  /** False when the owner limited the cards to followers and the viewer does not follow. */
  visible: boolean;
  goal: ShowcaseEntry | null;
  achievements: ShowcaseEntry[];
  recommendations: ShowcaseRecommendation[];
};
