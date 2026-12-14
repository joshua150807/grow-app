import { useCallback, useMemo, useRef, useState } from 'react';

import {
  createLeitfragenLetter,
  deleteLeitfragenLetter,
  getLeitfragenLetters,
  getLetterErrorMessage,
  openLeitfragenLetter,
} from '../services/leitfragenLetters';
import {
  cancelLetterNotification,
  scheduleLetterNotification,
  syncLetterNotifications,
} from '../services/letterNotifications';

function byDeliverAtDesc(a, b) {
  return Date.parse(b.deliverAt) - Date.parse(a.deliverAt);
}

export function useLeitfragenLetters() {
  const [letters, setLetters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const loadIdRef = useRef(0);

  const load = useCallback(async ({ silent = false } = {}) => {
    const loadId = ++loadIdRef.current;
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const next = await getLeitfragenLetters();
      if (loadId !== loadIdRef.current) return;
      setLetters(next);
      void syncLetterNotifications(next);
    } catch (error) {
      if (loadId !== loadIdRef.current) return;
      setLoadError(getLetterErrorMessage(error));
    } finally {
      if (loadId === loadIdRef.current) setLoading(false);
    }
  }, []);

  // Ergebnis: { letter, notificationScheduled } oder { error }
  const seal = useCallback(async ({ clientLetterId, body, deliverAt }) => {
    try {
      const letter = await createLeitfragenLetter({ clientLetterId, body, deliverAt });
      setLetters(prev => [letter, ...prev.filter(entry => entry.id !== letter.id)]);
      const notificationScheduled = await scheduleLetterNotification(letter);
      return { letter, notificationScheduled };
    } catch (error) {
      return { error: getLetterErrorMessage(error) };
    }
  }, []);

  const open = useCallback(async (letterId) => {
    try {
      const letter = await openLeitfragenLetter(letterId);
      setLetters(prev => prev.map(entry => (entry.id === letter.id ? letter : entry)));
      return { letter };
    } catch (error) {
      return { error: getLetterErrorMessage(error) };
    }
  }, []);

  const remove = useCallback(async (letterId) => {
    try {
      await deleteLeitfragenLetter(letterId);
      setLetters(prev => prev.filter(entry => entry.id !== letterId));
      void cancelLetterNotification(letterId);
      return {};
    } catch (error) {
      return { error: getLetterErrorMessage(error) };
    }
  }, []);

  const { sealedLetter, arrivedLetters } = useMemo(() => ({
    sealedLetter: letters.find(letter => letter.sealed) ?? null,
    arrivedLetters: letters.filter(letter => !letter.sealed).sort(byDeliverAtDesc),
  }), [letters]);

  return {
    letters,
    sealedLetter,
    arrivedLetters,
    loading,
    loadError,
    load,
    seal,
    open,
    remove,
  };
}
