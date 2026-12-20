import { TabActions } from 'expo-router/react-navigation';

/**
 * Opening your own profile from a root-stack screen (e.g. the story viewer). router.push('/(tabs)/profile')
 * stacked a second tab navigator (feed, chats, profile …) on top of the root stack, which ended in the
 * "Etwas ist schiefgelaufen" screen. Instead the existing tabs below are switched to the profile tab while
 * they are still hidden, then the screens above them are popped, like closeLeftGroupScreens does.
 */
export const PROFILE_TAB = 'profile';

export function ownProfileExitPlan(state) {
  const routes = Array.isArray(state?.routes) ? state.routes : [];
  const index = Number.isInteger(state?.index) ? state.index : routes.length - 1;
  const tabsIndex = routes.findIndex((route) => route?.name === '(tabs)');
  if (tabsIndex < 0 || index <= tabsIndex) return null;
  const tabsKey = typeof routes[tabsIndex]?.state?.key === 'string' ? routes[tabsIndex].state.key : null;
  return { popCount: index - tabsIndex, tabsKey };
}

export function openOwnProfileFromStack(navigation, fallback) {
  const plan = ownProfileExitPlan(navigation?.getState?.());
  if (!plan || typeof navigation?.pop !== 'function') {
    fallback?.();
    return;
  }
  if (plan.tabsKey && typeof navigation.dispatch === 'function') {
    navigation.dispatch({ ...TabActions.jumpTo(PROFILE_TAB), target: plan.tabsKey });
  }
  navigation.pop(plan.popCount);
}
