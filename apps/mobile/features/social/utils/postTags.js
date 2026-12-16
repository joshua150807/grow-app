// S20: people tagged on post photos while creating or editing a post. Tags are kept per photo
// key (picker asset key or media id) so reordering or removing photos keeps them right.
export const MAX_POST_TAGS = 20;

function clampUnit(value) {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

/** Adds or moves a person's tag (one tag per person and post, like the API). */
export function addTag(tags, tag) {
  const others = (tags ?? []).filter((item) => item.userId !== tag.userId);
  if (others.length >= MAX_POST_TAGS) return tags ?? [];
  return [...others, { key: tag.key, userId: tag.userId, username: tag.username, x: clampUnit(tag.x), y: clampUnit(tag.y) }];
}

/** Moves a person's tag to a new spot on the same photo (dragging a label, like Instagram). */
export function moveTag(tags, userId, x, y) {
  return (tags ?? []).map((item) => (item.userId === userId ? { ...item, x: clampUnit(x), y: clampUnit(y) } : item));
}

/** Search term for the tag search, or null while it cannot match a username yet. */
export function tagSearchTerm(query) {
  const term = String(query ?? '').trim().replace(/^@/, '');
  return /^[A-Za-z0-9_.]{1,30}$/.test(term) ? term : null;
}

export function removeTag(tags, userId) {
  return (tags ?? []).filter((item) => item.userId !== userId);
}

/** Tags for the API: position = index of the photo; tags on photos that are gone are dropped. */
export function toApiTags(tags, keys) {
  return (tags ?? [])
    .map((tag) => ({ userId: tag.userId, position: keys.indexOf(tag.key), x: tag.x, y: tag.y }))
    .filter((tag) => tag.position >= 0);
}

/** Tags of a loaded post (normalized) as editor tags, keyed by media id. */
export function fromPostTags(post) {
  return (post?.tags ?? [])
    .map((tag) => ({ key: post.media[tag.position]?.id, userId: tag.userId, username: tag.username, x: tag.x, y: tag.y }))
    .filter((tag) => tag.key);
}

/** "@anna, @ben und 2 weitere" for the summary row. */
export function tagSummary(tags) {
  const names = (tags ?? []).map((tag) => `@${tag.username}`);
  if (names.length === 0) return '';
  if (names.length <= 2) return names.join(' und ');
  return `${names.slice(0, 2).join(', ')} und ${names.length - 2} weitere`;
}
