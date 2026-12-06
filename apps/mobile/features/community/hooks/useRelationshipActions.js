import { useCallback, useRef, useState } from 'react';

import {
  acceptFriendRequest,
  blockUser,
  cancelFriendRequest,
  declineFriendRequest,
  removeFriend,
  sendFriendRequest,
  unblockUser,
} from '../services/communityApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

/**
 * Runs friend/block actions with one in-flight action per target and German errors.
 * `user` needs `id` and, for request actions, `friendshipId` (or pass requestId).
 */
export function useRelationshipActions() {
  const mountedRef = useMountedRef();
  const pendingRef = useRef(new Set());
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [error, setError] = useState(null);

  const run = useCallback(async (actionKey, { userId, requestId }) => {
    const key = userId ?? requestId;
    if (!key || pendingRef.current.has(key)) return null;

    pendingRef.current.add(key);
    setBusyIds(new Set(pendingRef.current));
    setError(null);

    try {
      switch (actionKey) {
        case 'add':
          return await sendFriendRequest({ userId });
        case 'accept':
          return await acceptFriendRequest(requestId);
        case 'decline':
          await declineFriendRequest(requestId);
          return {};
        case 'cancel':
          await cancelFriendRequest(requestId);
          return {};
        case 'remove':
          await removeFriend(userId);
          return {};
        case 'block':
          await blockUser(userId);
          return {};
        case 'unblock':
          await unblockUser(userId);
          return {};
        default:
          return null;
      }
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err));
      return null;
    } finally {
      pendingRef.current.delete(key);
      if (mountedRef.current) setBusyIds(new Set(pendingRef.current));
    }
  }, [mountedRef]);

  return { run, busyIds, error, setError };
}
