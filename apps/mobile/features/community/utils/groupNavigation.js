/**
 * After leaving a group, close the group settings and the left group's chat. Both are
 * screens of the root stack (chat/[conversationId] → group-settings/[conversationId]), so a
 * plain pop of the right count returns to the tabs with the community tab as it was. A
 * cross-navigator dismissTo('/community') re-targeted the nested tab while the two screens
 * were still unmounting and crashed into the root error screen.
 */
export function leftGroupPopCount(state) {
  const routes = Array.isArray(state?.routes) ? state.routes : [];
  const index = Number.isInteger(state?.index) ? state.index : routes.length - 1;
  if (index < 1) return 0;
  const previous = routes[index - 1];
  const previousIsChat = typeof previous?.name === 'string' && previous.name.startsWith('chat/');
  const count = previousIsChat ? 2 : 1;
  return index - count >= 0 ? count : 0;
}

export function closeLeftGroupScreens(navigation, fallback) {
  const count = leftGroupPopCount(navigation?.getState?.());
  if (count > 0 && typeof navigation?.pop === 'function') {
    navigation.pop(count);
    return;
  }
  fallback?.();
}
