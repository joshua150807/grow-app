/**
 * Profile picture preview (S19): long press shows the picture large in a zoomable viewer that
 * stays open after the finger is lifted (closed via the viewer itself).
 * A tiny store so any avatar can open the one viewer mounted in the root layout.
 */
let current = null;
const listeners = new Set();

function emit() {
  listeners.forEach((listener) => listener(current));
}

export function getAvatarPreview() {
  return current;
}

export function subscribeAvatarPreview(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Only real pictures open; the initial-letter fallback has nothing to enlarge. */
export function showAvatarPreview({ uri, username } = {}) {
  if (typeof uri !== 'string' || !/^https?:\/\/|^file:\/\//.test(uri)) return false;
  current = { uri, username: typeof username === 'string' ? username : '' };
  emit();
  return true;
}

export function hideAvatarPreview() {
  if (!current) return;
  current = null;
  emit();
}

export const AVATAR_PREVIEW_DELAY_MS = 300;

/**
 * Props for the Pressable around an avatar. A long press opens the viewer; a normal tap keeps
 * the parent's onPress. Empty when there is no picture.
 */
export function avatarPreviewProps(uri, username, { onOpen } = {}) {
  if (typeof uri !== 'string' || !uri) return {};
  return {
    delayLongPress: AVATAR_PREVIEW_DELAY_MS,
    onLongPress: () => {
      if (showAvatarPreview({ uri, username })) onOpen?.();
    },
  };
}
