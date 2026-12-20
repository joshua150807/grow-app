/** S17d: list rows for the close friends screen – the list first, then followers not on it. */
export function mergeCloseFriendRows(friends, followers) {
  const ids = new Set((friends ?? []).map((user) => user.id));
  return [...(friends ?? []), ...(followers ?? []).filter((user) => !ids.has(user.id))];
}
