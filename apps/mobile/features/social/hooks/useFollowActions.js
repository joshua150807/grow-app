import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { followUser, unfollowUser } from '../services/socialApi';
import { getUnfollowConfirmation } from '../utils/followState';

function confirm(title, message, confirmLabel) {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Abbrechen', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/**
 * Follow / unfollow / withdraw for one user at a time per id. Resolves with the new follow status
 * ('none' | 'pending' | 'accepted') or null when nothing changed.
 */
export function useFollowActions() {
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [error, setError] = useState(null);
  const busyRef = useRef(new Set());

  const setBusy = useCallback((userId, busy) => {
    if (busy) busyRef.current.add(userId); else busyRef.current.delete(userId);
    setBusyIds(new Set(busyRef.current));
  }, []);

  const toggle = useCallback(async ({ id, username, followStatus, isPrivate = true }) => {
    if (!id || busyRef.current.has(id)) return null;
    setError(null);

    if (followStatus === 'accepted' || followStatus === 'pending') {
      const message = getUnfollowConfirmation(followStatus, { username, isPrivate });
      if (message && !(await confirm(`@${username} entfolgen?`, message, 'Entfolgen'))) return null;
      setBusy(id, true);
      try {
        await unfollowUser(id);
        return 'none';
      } catch (err) {
        setError(getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es erneut.'));
        return null;
      } finally {
        setBusy(id, false);
      }
    }

    setBusy(id, true);
    try {
      const result = await followUser(id);
      return result.status;
    } catch (err) {
      setError(getCommunityErrorMessage(err, 'Folgen hat nicht geklappt. Bitte versuch es erneut.'));
      return null;
    } finally {
      setBusy(id, false);
    }
  }, [setBusy]);

  return { toggle, busyIds, error, setError };
}
