// B7: the moments row of the chats tab combines stories and notes (pure helpers, tested).

function noteTime(note) {
  const value = note?.createdAt ? Date.parse(note.createdAt) : NaN;
  return Number.isFinite(value) ? value : 0;
}

/**
 * Entries of the row after "Dein Moment": { key, user, story, note }.
 * Order: unseen stories (in tray order), then everybody with a note (newest note first), then
 * seen stories. A friend with a note but no story appears without a story ring.
 */
export function mergeTrayEntries(storyItems, notes) {
  const stories = (Array.isArray(storyItems) ? storyItems : []).filter((item) => item && !item.isOwn && item.author?.id);
  const noteList = Array.isArray(notes) ? notes.filter((note) => note?.user?.id) : [];
  const noteByUser = new Map(noteList.map((note) => [note.user.id, note]));
  const entries = [];
  const used = new Set();
  const push = (user, story, note) => {
    if (used.has(user.id)) return;
    used.add(user.id);
    entries.push({ key: user.id, user, story: story ?? null, note: note ?? null });
  };
  const storyUser = (item) => ({ id: item.author.id, username: item.author.username, avatarUrl: item.author.avatarUrl ?? null });

  for (const item of stories) {
    if (item.hasUnseen) push(storyUser(item), item, noteByUser.get(item.author.id));
  }
  const storyByUser = new Map(stories.map((item) => [item.author.id, item]));
  for (const note of [...noteList].sort((a, b) => noteTime(b) - noteTime(a))) {
    push(note.user, storyByUser.get(note.user.id), note);
  }
  for (const item of stories) push(storyUser(item), item, noteByUser.get(item.author.id));
  return entries;
}

/** "vor 5 Min." / "vor 3 Std." for the note sheet. */
export function noteAge(createdAt, now = Date.now()) {
  const value = createdAt ? Date.parse(createdAt) : NaN;
  if (!Number.isFinite(value)) return '';
  const minutes = Math.max(0, Math.floor((now - value) / 60000));
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return `vor ${minutes} Min.`;
  return `vor ${Math.floor(minutes / 60)} Std.`;
}

/** Remaining time of the own note: "noch 23 Std." / "noch 40 Min.". */
export function noteRemaining(expiresAt, now = Date.now()) {
  const value = expiresAt ? Date.parse(expiresAt) : NaN;
  if (!Number.isFinite(value) || value <= now) return '';
  const minutes = Math.ceil((value - now) / 60000);
  return minutes < 60 ? `noch ${minutes} Min.` : `noch ${Math.floor(minutes / 60)} Std.`;
}

/** Applies a heart locally (optimistic) to the list of friends' notes. */
export function setNoteLiked(notes, noteId, liked) {
  return (notes ?? []).map((note) => (note.id === noteId ? { ...note, likedByMe: liked } : note));
}
