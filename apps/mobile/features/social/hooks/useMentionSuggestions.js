import { useEffect, useRef, useState } from 'react';

import { searchTaggablePeople } from '../services/postApi';
import { activeMentionQuery, insertMention } from '../utils/mentions';

const DEBOUNCE_MS = 250;

/**
 * Suggestions while an @word is typed (S20). `selection` is the TextInput selection;
 * `pick(user)` returns { text, cursor } with the name filled in.
 */
export function useMentionSuggestions(text, selection) {
  const active = activeMentionQuery(text, selection?.end);
  const query = active?.query ?? '';
  const [suggestions, setSuggestions] = useState([]);
  const requestRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestRef.current;
    if (!active || query.length < 1) {
      setSuggestions([]);
      return undefined;
    }
    const timer = setTimeout(() => {
      searchTaggablePeople(query)
        .then((users) => { if (requestId === requestRef.current) setSuggestions(users.slice(0, 6)); })
        .catch(() => { if (requestId === requestRef.current) setSuggestions([]); });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [active?.start, query]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (user) => (active ? insertMention(text, active.start, user.username) : { text, cursor: text.length });

  return { suggestions: active ? suggestions : [], pick };
}
