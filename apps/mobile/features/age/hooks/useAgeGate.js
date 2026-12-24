import { useEffect } from 'react';
import { router } from 'expo-router';

import { logger } from '../../../lib/logger';
import { isAgeDeclarationEnabled, loadAgeStatus } from '../services/ageApi';

// Users who signed up before the birth date field (or whose save failed) are asked once.
// Checked once per user and app run; a network error simply tries again on the next start.
let checkedUserId = null;

export function resetAgeGateForTests() {
  checkedUserId = null;
}

export async function checkAgeGate(userId, { load = loadAgeStatus, open = (path) => router.push(path) } = {}) {
  if (!isAgeDeclarationEnabled() || !userId || checkedUserId === userId) return false;
  checkedUserId = userId;
  try {
    const status = await load();
    if (status.declared) return false;
    open('/age-check');
    return true;
  } catch (error) {
    checkedUserId = null;
    logger.debug('Age status unavailable:', error?.code ?? 'unknown');
    return false;
  }
}

export function useAgeGate(userId) {
  useEffect(() => {
    void checkAgeGate(userId);
  }, [userId]);
}
