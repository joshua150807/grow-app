export const MIN_SEARCH_LENGTH = 3;
export const MAX_SEARCH_LENGTH = 30;
const SEARCH_PATTERN = /^[a-zA-Z0-9_.]+$/;

/** Returns the query to send, or null when the input should not hit the API yet. */
export function normalizeSearchQuery(value) {
  const query = typeof value === 'string' ? value.trim().replace(/^@/, '') : '';
  if (query.length < MIN_SEARCH_LENGTH || query.length > MAX_SEARCH_LENGTH) return null;
  if (!SEARCH_PATTERN.test(query)) return null;
  return query.toLowerCase();
}

export function getSearchHint(value) {
  const query = typeof value === 'string' ? value.trim().replace(/^@/, '') : '';
  if (!query) return 'Suche nach einem Grow-Benutzernamen.';
  if (query.length < MIN_SEARCH_LENGTH) return `Noch ${MIN_SEARCH_LENGTH - query.length} Zeichen …`;
  if (query.length > MAX_SEARCH_LENGTH || !SEARCH_PATTERN.test(query)) {
    return 'Benutzernamen bestehen nur aus Buchstaben, Zahlen, _ und .';
  }
  return null;
}
