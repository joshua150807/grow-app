/** True when the profile tab is no longer the focused tab, so its stack should return to the profile. */
export function shouldResetProfileStackOnBlur(profileStack) {
  if (!profileStack || typeof profileStack.popToTop !== 'function') return false;
  if (typeof profileStack.isFocused !== 'function') return false;
  return !profileStack.isFocused();
}
