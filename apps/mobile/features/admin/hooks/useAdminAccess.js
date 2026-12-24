import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { supabase } from '../../../services/supabaseClient';
import { getCurrentUserId } from '../../../services/authUser';

const ADMIN_ROLES = ['ceo', 'admin'];
// A request that never answers must not leave the screen on "wird geprüft" forever.
export const ADMIN_ACCESS_TIMEOUT_MS = 15000;

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('ADMIN_ACCESS_TIMEOUT');
      error.code = 'ADMIN_ACCESS_TIMEOUT';
      reject(error);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function loadRole() {
  const userId = await getCurrentUserId();
  if (!userId) return { userId: null, role: null };
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return { userId, role: profile?.role ?? 'user' };
}

export default function useAdminAccess() {
  const [isCheckingAccess, setIsCheckingAccess] = useState(true);
  const [hasAdminAccess, setHasAdminAccess] = useState(false);
  const [adminRole, setAdminRole] = useState(null);
  const [accessError, setAccessError] = useState(null);
  const activeRequestRef = useRef(0);
  const hasCheckedOnceRef = useRef(false);

  const checkAdminAccess = useCallback(async () => {
    const requestId = activeRequestRef.current + 1;
    activeRequestRef.current = requestId;

    try {
      if (!hasCheckedOnceRef.current) {
        setIsCheckingAccess(true);
      }

      const { userId, role } = await withTimeout(loadRole(), ADMIN_ACCESS_TIMEOUT_MS);

      if (requestId !== activeRequestRef.current) return;

      if (!userId) {
        setHasAdminAccess(false);
        setAdminRole(null);
        setAccessError(null);
        return;
      }

      const allowed = ADMIN_ROLES.includes(role);

      setAdminRole(role);
      setHasAdminAccess(allowed);
      setAccessError(null);
    } catch (error) {
      if (requestId === activeRequestRef.current) {
        setHasAdminAccess(false);
        setAdminRole(null);
        setAccessError(error?.code === 'ADMIN_ACCESS_TIMEOUT'
          ? 'Die Prüfung hat zu lange gedauert. Prüfe deine Verbindung und versuche es erneut.'
          : 'Admin-Zugriff konnte nicht geprüft werden.');
      }
    } finally {
      if (requestId === activeRequestRef.current) {
        hasCheckedOnceRef.current = true;
        setIsCheckingAccess(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      checkAdminAccess();

      return () => {
        activeRequestRef.current += 1;
      };
    }, [checkAdminAccess])
  );

  return {
    isCheckingAccess,
    hasAdminAccess,
    adminRole,
    accessError,
    refreshAdminAccess: checkAdminAccess,
  };
}
