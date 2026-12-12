/** B8 "Neue Nachricht": friends first, then everybody who can be messaged, the rest last. */
export function sortNewChatResults(users) {
  const rank = (user) => (user.relationship === 'friends' ? 0 : user.canMessage ? 1 : 2);
  return [...(users ?? [])]
    .map((user, index) => ({ user, index }))
    .sort((a, b) => rank(a.user) - rank(b.user) || a.index - b.index)
    .map(({ user }) => user);
}

export function newChatSubtitle(user) {
  if (user.relationship === 'friends') return 'Befreundet';
  if (!user.canMessage) return 'Nimmt keine Nachrichten an';
  return `@${user.username}`;
}

/** Friends whose username contains the typed text (with or without "@"). */
export function filterSuggestions(friends, query) {
  const needle = String(query ?? '').trim().replace(/^@/, '').toLowerCase();
  const list = friends ?? [];
  return needle ? list.filter((friend) => String(friend.username ?? '').toLowerCase().includes(needle)) : list;
}
