/** Same list as the API (`STORY_REACTIONS`); a reply with exactly one of these reads as a reaction (S18a). */
export const STORY_REACTIONS = ['😂', '😮', '😍', '😢', '👏', '🔥', '🎉', '💯'];

export function isStoryReaction(body) {
  return typeof body === 'string' && STORY_REACTIONS.includes(body.trim());
}
