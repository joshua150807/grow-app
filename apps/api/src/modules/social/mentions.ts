/** Most @names in one caption or comment that create a mention (activity + push). */
export const MAX_MENTIONS_PER_TEXT = 10;

// Usernames: letters, digits, "_" and (legacy) "."; 3–30 characters. "@" must not follow a
// username character, so e-mail addresses (a@b.de) are no mentions.
const MENTION_PATTERN = /(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,30})/g;

/** Lower-cased, unique @names in order of appearance (trailing dots are punctuation). */
export function extractMentions(text: string): string[] {
  const names: string[] = [];
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const name = match[2]!.replace(/\.+$/, '').toLowerCase();
    if (name.length >= 3 && !names.includes(name)) names.push(name);
    if (names.length >= MAX_MENTIONS_PER_TEXT) break;
  }
  return names;
}
