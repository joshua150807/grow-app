/**
 * First, cheap line of text moderation (comments, captions). A hit never blocks on its own:
 * the text goes to the admin queue. Keep the list short and unambiguous to avoid false alarms;
 * the AI check catches everything else.
 */
const BLOCKED_TERMS = [
  // Hate and slurs (de/en)
  'nigger', 'nigga', 'neger', 'kanake', 'kanaken', 'untermensch', 'zigeuner',
  'faggot', 'schwuchtel', 'tranny', 'retard',
  // Nazi slogans
  'sieg heil', 'heil hitler', 'juden raus', 'gas the jews',
  // Self-harm incitement
  'kill yourself', 'kys', 'bring dich um', 'häng dich auf', 'haeng dich auf',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };

/** Lowercases, maps leetspeak and collapses everything that is not a letter or digit to one space.
 * Umlauts stay as they are; the list carries both spellings ("häng", "haeng"). */
export function normalizeForFilter(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[013457@$]/g, (char) => LEET[char] ?? char)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const PATTERNS = BLOCKED_TERMS.map((term) => {
  const normalized = normalizeForFilter(term).split(' ').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // Whole words only, so a term inside a longer, harmless word does not match.
  return { term, pattern: new RegExp(`(^| )${normalized.join(' +')}( |$)`, 'u') };
});

export function findBlockedTerms(text: string): string[] {
  const normalized = normalizeForFilter(text);
  if (!normalized) return [];
  return PATTERNS.filter(({ pattern }) => pattern.test(normalized)).map(({ term }) => term);
}
