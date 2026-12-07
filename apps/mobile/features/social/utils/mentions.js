// S20: @mentions in captions and comments. Same rule as the API (apps/api/src/modules/social/mentions.ts):
// letters, digits, "_" and "." (legacy), 3–30 characters, and "@" must not follow a username
// character, so e-mail addresses are no mentions.
const MENTION_PATTERN = /(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,30})/g;

/**
 * Splits a text into plain and mention parts: [{ text }, { text: '@name', username: 'name' }].
 * Trailing dots stay plain text (punctuation).
 */
export function splitMentions(text) {
  const value = typeof text === 'string' ? text : '';
  const parts = [];
  let last = 0;
  for (const match of value.matchAll(MENTION_PATTERN)) {
    const username = match[2].replace(/\.+$/, '');
    if (username.length < 3) continue;
    const start = match.index + match[1].length;
    if (start > last) parts.push({ text: value.slice(last, start) });
    parts.push({ text: `@${username}`, username });
    last = start + 1 + username.length;
  }
  if (last < value.length) parts.push({ text: value.slice(last) });
  return parts;
}

/**
 * The @word being typed at the cursor, for suggestions: { query, start } or null.
 * `query` may be empty right after typing "@".
 */
export function activeMentionQuery(text, cursor) {
  const value = typeof text === 'string' ? text : '';
  const end = Number.isInteger(cursor) ? Math.min(cursor, value.length) : value.length;
  const before = value.slice(0, end);
  const match = /(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{0,30})$/.exec(before);
  if (!match) return null;
  return { query: match[2], start: end - match[2].length - 1 };
}

/** Replaces the @word at `start` with "@username " and returns { text, cursor }. */
export function insertMention(text, start, username) {
  const value = typeof text === 'string' ? text : '';
  let end = start + 1;
  while (end < value.length && /[A-Za-z0-9_.]/.test(value[end])) end += 1;
  const insert = `@${username} `;
  const rest = value.slice(end).replace(/^ /, '');
  return { text: `${value.slice(0, start)}${insert}${rest}`, cursor: start + insert.length };
}
