import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { getUserStories } from '../services/storyApi';

/**
 * Story state for a profile avatar ring (S10): 'none', 'seen' or 'unseen'. Reloads on focus so the
 * ring turns grey after watching. Failures (also Stories switched off) simply mean no ring.
 */
export function storyRingState(stories) {
  if (!Array.isArray(stories) || stories.length === 0) return 'none';
  return stories.some((story) => !story.isOwn && !story.seenByMe) ? 'unseen' : 'seen';
}

export function useProfileStories(userId, enabled = true) {
  const [state, setState] = useState('none');

  const reload = useCallback(async () => {
    if (!userId || !enabled) { setState('none'); return; }
    try {
      const { stories } = await getUserStories(userId);
      setState(storyRingState(stories));
    } catch {
      setState('none');
    }
  }, [enabled, userId]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  return { state, reload };
}
