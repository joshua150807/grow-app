export const SAVED_RECOMMENDATIONS_STORAGE_KEY = '@grow:saved-recommendations';
export const COMPLETED_RECOMMENDATIONS_STORAGE_KEY = '@grow:completed-recommendations';
export const VIEWED_RECOMMENDATIONS_STORAGE_KEY = '@grow:viewed-recommendations';

export const FILTER_ALL = 'all';
export const FILTER_SAVED = 'saved';
export const FILTER_VIEWED = 'viewed';
export const FILTER_COMPLETED = 'completed';
const LIBRARY_FILTERS = [FILTER_SAVED, FILTER_VIEWED, FILTER_COMPLETED];

export function isLibraryFilter(filter) {
  return LIBRARY_FILTERS.includes(filter);
}

export const SORT_MODES = {
  score: { key: 'score', label: 'Grow Score' },
  alpha: { key: 'alpha', label: 'A–Z' },
};

// Farbschemata für generierte Platzhalter-Cover.
export const COVER_TONES = {
  gold: { background: '#1A1409', frame: 'rgba(231,201,138,0.55)', title: '#F4E7C5', accent: '#E7C98A', glow: 'rgba(231,201,138,0.11)' },
  ivory: { background: '#EFE6D2', frame: 'rgba(120,86,30,0.45)', title: '#C98A2E', accent: '#2A1E10', glow: 'rgba(201,138,46,0.09)' },
  yellow: { background: '#E2B93B', frame: 'rgba(26,20,8,0.4)', title: '#1A1408', accent: '#3A2A08', glow: 'rgba(255,255,255,0.1)' },
  ink: { background: '#0E1322', frame: 'rgba(143,166,217,0.45)', title: '#E8EEFF', accent: '#8FA6D9', glow: 'rgba(143,166,217,0.1)' },
  ember: { background: '#24100B', frame: 'rgba(240,138,75,0.45)', title: '#FFE3D1', accent: '#F08A4B', glow: 'rgba(240,138,75,0.11)' },
  violet: { background: '#191026', frame: 'rgba(191,166,255,0.45)', title: '#F1EAFF', accent: '#BFA6FF', glow: 'rgba(191,166,255,0.11)' },
  forest: { background: '#0E1A14', frame: 'rgba(156,201,160,0.42)', title: '#E6F4E7', accent: '#9CC9A0', glow: 'rgba(156,201,160,0.1)' },
};

export function getCoverTone(tone) {
  return COVER_TONES[tone] ?? COVER_TONES.gold;
}

export function getRecommendationsByType(recommendations, type) {
  return recommendations.filter((item) => item.type === type);
}

export function getRecommendationTypeConfig(types, type) {
  return types.find((item) => item.key === type) ?? types[0];
}

export function isValidFilter(types, filter) {
  return filter === FILTER_ALL || isLibraryFilter(filter) || types.some((type) => type.key === filter);
}

/** library: { viewedIds, completedIds } for the "Angesehen" / "Erledigt" lists. */
export function filterRecommendations(recommendations, filter, savedIds = [], library = {}) {
  if (filter === FILTER_ALL) return recommendations;
  if (isLibraryFilter(filter)) {
    const ids = filter === FILTER_SAVED
      ? savedIds
      : filter === FILTER_VIEWED
        ? library.viewedIds ?? []
        : library.completedIds ?? [];
    const wanted = new Set(ids);
    return recommendations.filter((item) => wanted.has(item.id));
  }
  return getRecommendationsByType(recommendations, filter);
}

export const TOPIC_ALL = 'all';

export function getRecommendationTopicKey(topics, item) {
  return topics.find((topic) => topic.categories.includes(item?.category))?.key ?? null;
}

export function isValidTopic(topics, topic) {
  return topic === TOPIC_ALL || topics.some((entry) => entry.key === topic);
}

export function filterRecommendationsByTopic(recommendations, topics, topic) {
  if (!topic || topic === TOPIC_ALL) return recommendations;
  return recommendations.filter((item) => getRecommendationTopicKey(topics, item) === topic);
}

export function countByTopic(recommendations, topics) {
  return recommendations.reduce((counts, item) => {
    const key = getRecommendationTopicKey(topics, item);
    if (key) counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}

export function sortRecommendations(recommendations, sortMode) {
  const list = [...recommendations];

  if (sortMode === SORT_MODES.alpha.key) {
    return list.sort((a, b) => a.title.localeCompare(b.title, 'de'));
  }

  return list.sort((a, b) => (b.growScore ?? 0) - (a.growScore ?? 0));
}

export function getFeaturedRecommendations(recommendations) {
  return recommendations.filter((item) => item.featured);
}

export function countByType(recommendations) {
  return recommendations.reduce((counts, item) => {
    counts[item.type] = (counts[item.type] ?? 0) + 1;
    return counts;
  }, {});
}

export function formatGrowScore(score) {
  if (!Number.isFinite(score)) return '–';
  return score.toFixed(1).replace('.', ',');
}

const GROW_SCORE_INTRO = 'Der Grow Score ist die redaktionelle Bewertung des Grow-Teams von 0 bis 10.';

/**
 * Text behind the small "i" at the Grow Score. An item can carry its own `scoreReason` (why the
 * team gave exactly this score); until one is written, the team's existing "Warum Grow?" text
 * explains the rating.
 */
export function getGrowScoreExplanation(item) {
  const reason = typeof item?.scoreReason === 'string' && item.scoreReason.trim()
    ? item.scoreReason.trim()
    : (typeof item?.why === 'string' ? item.why.trim() : '');
  return reason ? `${GROW_SCORE_INTRO} ${reason}` : GROW_SCORE_INTRO;
}

export function toggleIdInList(list, id) {
  if (list.includes(id)) {
    return list.filter((item) => item !== id);
  }

  return [...list, id];
}

export function addIdToList(list, id) {
  return list.includes(id) ? list : [...list, id];
}
