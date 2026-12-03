import { useEffect } from 'react';
import { router } from 'expo-router';

import { addIntentListener, getInitialAction } from '../../../modules/launch-intent';
import { logger } from '../../../lib/logger';
import { isHealthPrivacyAction, PRIVACY_ROUTE } from '../services/healthPrivacyIntent';

let initialActionHandled = false;

function openPrivacy() {
  // Einen Tick warten, damit der Router beim Kaltstart bereit ist.
  setTimeout(() => {
    try {
      router.push(PRIVACY_ROUTE);
    } catch (error) {
      logger.warn('[Legal] Privacy screen could not be opened', error);
    }
  }, 0);
}

/** Unsichtbar: öffnet die Datenschutzerklärung, wenn Health Connect Grow dafür startet. */
export default function HealthPrivacyIntentHandler() {
  useEffect(() => {
    if (!initialActionHandled) {
      initialActionHandled = true;
      if (isHealthPrivacyAction(getInitialAction())) openPrivacy();
    }
    const subscription = addIntentListener((action) => {
      if (isHealthPrivacyAction(action)) openPrivacy();
    });
    return () => subscription.remove();
  }, []);

  return null;
}
