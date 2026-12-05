import { useEffect, useState } from 'react';

import { getInboxUnreadCount, subscribeInboxUnread } from '../services/inboxStore';

export function useInboxUnread() {
  const [count, setCount] = useState(getInboxUnreadCount);

  useEffect(() => subscribeInboxUnread(setCount), []);

  return count;
}
