import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { getChallengesForConversation } from '../services/challengeApi';
import { useMountedRef } from './useMountedRef';

/**
 * C3: the challenge linked to a group chat (running first). Errors and older backends simply
 * mean "no challenge"; the chat must never break because of it.
 */
export function useConversationChallenge(conversationId, enabled) {
  const mountedRef = useMountedRef();
  const [challenge, setChallenge] = useState(null);

  useFocusEffect(
    useCallback(() => {
      if (!enabled || !conversationId) return undefined;
      let cancelled = false;
      getChallengesForConversation(conversationId)
        .then((items) => {
          if (cancelled || !mountedRef.current) return;
          const open = items.find((item) => item.status !== 'ended');
          setChallenge(open ?? items[0] ?? null);
        })
        .catch(() => undefined);
      return () => { cancelled = true; };
    }, [conversationId, enabled, mountedRef])
  );

  return challenge;
}
