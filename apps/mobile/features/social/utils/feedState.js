/** Replaces the list on reload, appends unseen posts when paging. */
export function mergeFeedPage(current, incoming, append) {
  const page = (incoming ?? []).filter(Boolean);
  if (!append) return page;
  const seen = new Set(current.map((post) => post.id));
  return [...current, ...page.filter((post) => !seen.has(post.id))];
}

/**
 * Index of the card that covers most of the viewport (the one whose video should play).
 * `layouts` are { y, height } relative to the feed, `scrollTop` is the scroll offset relative
 * to the feed's top. Returns -1 when nothing is at least 40 % visible.
 */
export function activeIndexFor(layouts, scrollTop, viewportHeight) {
  if (!viewportHeight) return -1;
  const top = scrollTop;
  const bottom = scrollTop + viewportHeight;
  let best = -1;
  let bestVisible = 0;
  layouts.forEach((layout, index) => {
    if (!layout?.height) return;
    const visible = Math.min(bottom, layout.y + layout.height) - Math.max(top, layout.y);
    const share = visible / Math.min(layout.height, viewportHeight);
    if (share >= 0.4 && visible > bestVisible) {
      best = index;
      bestVisible = visible;
    }
  });
  return best;
}
