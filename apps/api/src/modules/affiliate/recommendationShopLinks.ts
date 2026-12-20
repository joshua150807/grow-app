import { z } from 'zod';

/**
 * Amazon-Partnerlinks für das Tool „Empfehlungen“ (Monetarisierung M2).
 *
 * Die IDs entsprechen den Einträgen in apps/mobile/features/tools/recommendations/data/items/*.
 * Pro Eintrag entweder eine ASIN (direkter Produktlink, bevorzugt) oder eine Suchanfrage
 * (Amazon-Suche mit Partner-Tag, solange die ASIN noch fehlt). Podcasts und YouTube-Videos
 * gibt es nicht bei Amazon zu kaufen, Netflix-Dokus ebenfalls nicht: sie bekommen keinen Link.
 *
 * Pflege: ASINs von amazon.de in `asin` eintragen (10 Zeichen, z. B. aus der Produkt-URL /dp/XXXXXXXXXX).
 */
const shopLinkSchema = z.object({
  asin: z.string().regex(/^[A-Z0-9]{10}$/).optional(),
  search: z.string().trim().min(2).max(120).optional(),
}).strict().refine((value) => Boolean(value.asin || value.search), 'asin or search is required');

const shopLinksSchema = z.record(z.string().regex(/^[a-z0-9-]{1,64}$/), shopLinkSchema);

export type RecommendationShopLink = z.infer<typeof shopLinkSchema>;

export const RECOMMENDATION_SHOP_LINKS: Record<string, RecommendationShopLink> = shopLinksSchema.parse({
  // Bücher
  'think-and-grow-rich': { search: 'Think and Grow Rich Napoleon Hill Buch' },
  'psychokybernetik': { search: 'Psychokybernetik Maxwell Maltz Buch' },
  'atomic-habits': { search: 'Die 1%-Methode James Clear Buch' },
  'psychology-of-money': { search: 'Die Psychologie des Geldes Morgan Housel Buch' },
  'rich-dad-poor-dad': { search: 'Rich Dad Poor Dad Robert Kiyosaki Buch' },
  'dunkle-rhetorik': { search: 'Dunkle Rhetorik Wladislaw Jachtchenko Buch' },
  'cant-hurt-me': { search: "Can't Hurt Me David Goggins Buch" },
  'way-of-the-wolf': { search: 'Way of the Wolf Jordan Belfort Buch' },
  'deep-work': { search: 'Konzentriert arbeiten Cal Newport Buch' },
  '48-laws-of-power': { search: 'Power Die 48 Gesetze der Macht Robert Greene Buch' },
  'why-we-sleep': { search: 'Why We Sleep Matthew Walker Buch' },
  'how-to-win-friends': { search: 'How to Win Friends and Influence People Dale Carnegie Buch' },
  '100m-offers': { search: '$100M Offers Alex Hormozi Buch' },
  '100m-leads': { search: '$100M Leads Alex Hormozi Buch' },
  'intelligent-investor': { search: 'The Intelligent Investor Benjamin Graham Buch' },
  'way-of-the-superior-man': { search: 'The Way of the Superior Man David Deida Buch' },
  'millionaire-fastlane': { search: 'The Millionaire Fastlane MJ DeMarco Buch' },
  'unscripted': { search: 'Unscripted MJ DeMarco Buch' },
  'never-finished': { search: 'Never Finished David Goggins Buch' },
  'jeden-tag-einen-schritt': { search: 'Jeden Tag einen Schritt Darren Hardy Buch' },
  'psychologie-der-masse': { search: 'Psychologie der Massen Gustave Le Bon Buch' },
  'almanack-of-naval': { search: 'The Almanack of Naval Ravikant Eric Jorgenson Buch' },
  'relentless': { search: 'Relentless Tim Grover Buch' },
  'discipline-equals-freedom': { search: 'Discipline Equals Freedom Jocko Willink Buch' },
  'mastery': { search: 'Mastery Robert Greene Buch' },
  // Dokus (nur, was es als DVD/Blu-ray oder Stream bei Amazon gibt)
  'doku-free-solo': { search: 'Free Solo Dokumentation Blu-ray' },
  // Produkte
  'disziplin-notebook': { search: 'Notizbuch A5 gepunktet Hardcover' },
  'focus-timer': { search: 'Visueller Timer Fokus Pomodoro' },
  'gym-bag-essentials': { search: 'Sporttasche Gym klein mit Schuhfach' },
});

export type AmazonLinkSettings = {
  host: string;
  partnerTag: string;
};

/** Builds the tagged Amazon link. Never accepts URLs from clients: only ids from the table above. */
export function buildAmazonUrl(link: RecommendationShopLink, settings: AmazonLinkSettings): string {
  const url = link.asin
    ? new URL(`https://${settings.host}/dp/${link.asin}`)
    : new URL(`https://${settings.host}/s`);
  if (!link.asin && link.search) url.searchParams.set('k', link.search);
  url.searchParams.set('tag', settings.partnerTag);
  return url.toString();
}
