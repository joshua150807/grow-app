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

/** S17d: green ring when an unseen close-friends story is among them. */
export function hasUnseenCloseFriends(stories) {
  return Array.isArray(stories) && stories.some((story) => story.audience === 'close_friends' && !story.isOwn && !story.seenByMe);
}

export function useProfileStories(userId, enabled = true) {
  const [state, setState] = useState('none');
  const [closeFriends, setCloseFriends] = useState(false);

  const reload = useCallback(async () => {
    if (!userId || !enabled) { setState('none'); setCloseFriends(false); return; }
    try {
      const { stories } = await getUserStories(userId);
      setState(storyRingState(stories));
      setCloseFriends(hasUnseenCloseFriends(stories));
    } catch {
      setState('none');
      setCloseFriends(false);
    }
  }, [enabled, userId]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  return { state, closeFriends, reload };
}
