import { useEffect, useState } from 'react';

import { supabase } from '../../../services/supabaseClient';

/** Current auth user id, kept in sync with Supabase auth changes. */
export function useCurrentUserId() {
  const [userId, setUserId] = useState(null);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession()
      .then(({ data }) => {
        if (mounted) setUserId(data?.session?.user?.id ?? null);
      })
      .catch(() => {
        if (mounted) setUserId(null);
      });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setUserId(session?.user?.id ?? null);
    });

    return () => {
      mounted = false;
      data?.subscription?.unsubscribe?.();
    };
  }, []);

  return userId;
}
