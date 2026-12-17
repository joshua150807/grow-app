import { useEffect } from 'react';
import { router } from 'expo-router';

import { subscribeWidgetLinks, takePendingWidgetRoute } from '../lib/widgetLinks';

// Mounted in the tab layout (signed in only): opens the screen of a tapped Home Screen widget,
// on a cold start as soon as the tabs exist, otherwise right away.
export function useWidgetLinkRouting({ userId }) {
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    const open = () => {
      if (!active) return;
      const route = takePendingWidgetRoute();
      if (route) router.push(route);
    };
    // Deferred, so the tab navigator has mounted before the push.
    const timer = setTimeout(open, 0);
    const unsubscribe = subscribeWidgetLinks(open);
    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [userId]);
}
