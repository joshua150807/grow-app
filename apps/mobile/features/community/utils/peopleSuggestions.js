/** B9: texts and list helpers for "Vorschläge für dich" and "Gemeinsame Freunde". */

export function formatMutualCount(count) {
  if (!Number.isInteger(count) || count <= 0) return null;
  return count === 1 ? '1 gemeinsamer Freund' : `${count} gemeinsame Freunde`;
}

/** Why somebody is suggested; mutual friends win over the plain reason. */
export function getSuggestionReasonLabel(suggestion) {
  const mutual = formatMutualCount(suggestion?.mutualCount);
  if (mutual) return mutual;
  switch (suggestion?.reason) {
    case 'follows_you':
      return 'Folgt dir';
    case 'group':
      return 'Aus deiner Gruppe';
    case 'nearby':
      return 'Aus deiner Region';
    case 'new_people':
    default:
      return 'Neu bei Grow';
  }
}

/** Profile line like Instagram: "@anna, @ben und 3 weitere". */
export function formatMutualPreview(summary) {
  const count = Number.isInteger(summary?.count) ? summary.count : 0;
  const names = (Array.isArray(summary?.preview) ? summary.preview : []).slice(0, 2).map((name) => `@${name}`);
  if (count <= 0) return null;
  if (names.length === 0) return formatMutualCount(count);
  const rest = count - names.length;
  if (rest <= 0) return names.join(' und ');
  return `${names.join(', ')} und ${rest} ${rest === 1 ? 'weitere Person' : 'weitere'}`;
}

export function removeSuggestion(list, userId) {
  return list.filter((item) => item.user.id !== userId);
}

export function setSuggestionFollowStatus(list, userId, followStatus) {
  return list.map((item) => (item.user.id === userId ? { ...item, followStatus } : item));
}
