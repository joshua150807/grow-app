/** S17b: tabs of the author's story viewers screen and the route params that open it. */

export function viewerTabs({ hasPoll = false, hasQuestion = false, hasQuiz = false, hasSlider = false } = {}) {
  return [
    'viewers',
    ...(hasPoll ? ['poll'] : []),
    ...(hasQuestion ? ['answers'] : []),
    ...(hasQuiz ? ['quiz'] : []),
    ...(hasSlider ? ['slider'] : []),
  ];
}

/** S22b: quiz answers and the right one, as a JSON param. */
export function parseQuizParam(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const parsed = JSON.parse(value);
    const options = Array.isArray(parsed?.options) ? parsed.options.filter((item) => typeof item === 'string').slice(0, 4) : [];
    if (options.length < 2) return null;
    return { options, correct: Number.isInteger(parsed.correct) && parsed.correct < options.length ? parsed.correct : null };
  } catch {
    return null;
  }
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
  const quiz = story?.overlays?.find((overlay) => overlay.type === 'quiz');
  const slider = story?.overlays?.find((overlay) => overlay.type === 'slider');
  return {
    storyId: story.id,
    ...(poll ? { pollOptions: JSON.stringify(poll.options) } : {}),
    ...(hasQuestion ? { question: '1' } : {}),
    ...(quiz ? { quiz: JSON.stringify({ options: quiz.options, correct: quiz.correct ?? story.quiz?.correct ?? null }) } : {}),
    ...(slider ? { slider: slider.emoji } : {}),
    ...(tab ? { tab } : {}),
  };
}
