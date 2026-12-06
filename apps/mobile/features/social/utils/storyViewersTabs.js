/** S17b: tabs of the author's story viewers screen and the route params that open it. */

export function viewerTabs({ hasPoll = false, hasQuestion = false } = {}) {
  return ['viewers', ...(hasPoll ? ['poll'] : []), ...(hasQuestion ? ['answers'] : [])];
}

/** Poll answers travel as a small JSON param (the screen has no story request of its own). */
export function parsePollOptions(value) {
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string').slice(0, 5) : [];
  } catch {
    return [];
  }
}

/** Route params for /social/stories/viewers/[storyId]. */
export function viewersParams(story, tab = null) {
  const poll = story?.overlays?.find((overlay) => overlay.type === 'poll');
  const hasQuestion = Boolean(story?.overlays?.some((overlay) => overlay.type === 'question'));
  return {
    storyId: story.id,
    ...(poll ? { pollOptions: JSON.stringify(poll.options) } : {}),
    ...(hasQuestion ? { question: '1' } : {}),
    ...(tab ? { tab } : {}),
  };
}
