import { useCallback, useEffect, useState } from 'react';

import {
  cancelScheduledMessage,
  getScheduledMessages,
  scheduleTextMessage,
} from '../services/conversationApi';
import { createClientMessageId } from '../services/clientMessageId';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { useMountedRef } from './useMountedRef';

function sortBySendAt(items) {
  return [...items].sort((a, b) => Date.parse(a.sendAt) - Date.parse(b.sendAt));
}

const SCHEDULE_FALLBACK = 'Die Nachricht konnte nicht geplant werden.';

/** German message for a failed schedule call; unknown codes are shown so testers can report them. */
export function getScheduleErrorMessage(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if (code === 'BAD_REQUEST') {
    return 'Der Zeitpunkt muss mindestens 1 Minute in der Zukunft liegen. Prüfe auch die Uhrzeit deines Handys.';
  }
  if (code === 'MESSAGE_CONFLICT') return 'Bitte versuch es noch einmal.';
  const message = getCommunityErrorMessage(error, '');
  if (message) return message;
  return code ? `${SCHEDULE_FALLBACK} (${code})` : SCHEDULE_FALLBACK;
}

/** The caller's own pending scheduled messages in one conversation. */
export function useScheduledMessages(conversationId, enabled = true) {
  const mountedRef = useMountedRef();
  const [items, setItems] = useState([]);

  const reload = useCallback(async () => {
    if (!conversationId || !enabled) return;
    try {
      const next = await getScheduledMessages(conversationId);
      if (mountedRef.current) setItems(sortBySendAt(next));
    } catch {
      // The list is an extra; a failed refresh keeps the last known state.
    }
  }, [conversationId, enabled, mountedRef]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Returns null on success, otherwise a German error message. */
  const schedule = useCallback(async (body, sendAt) => {
    const text = typeof body === 'string' ? body.trim() : '';
    if (!conversationId || !text) return 'Bitte schreib zuerst eine Nachricht.';
    try {
      const created = await scheduleTextMessage(conversationId, {
        clientMessageId: createClientMessageId(),
        body: text,
        sendAt: sendAt.toISOString(),
      });
      if (mountedRef.current) {
        setItems((current) => sortBySendAt([...current.filter((item) => item.id !== created.id), created]));
      }
      return null;
    } catch (error) {
      return getScheduleErrorMessage(error);
    }
  }, [conversationId, mountedRef]);

  const cancel = useCallback(async (scheduledId) => {
    try {
      await cancelScheduledMessage(conversationId, scheduledId);
      if (mountedRef.current) setItems((current) => current.filter((item) => item.id !== scheduledId));
      return null;
    } catch (error) {
      if (error?.code === 'SCHEDULED_MESSAGE_NOT_FOUND' && mountedRef.current) {
        setItems((current) => current.filter((item) => item.id !== scheduledId));
      }
      return getCommunityErrorMessage(error, 'Die geplante Nachricht konnte nicht gelöscht werden.');
    }
  }, [conversationId, mountedRef]);

  return { items, reload, schedule, cancel };
}
