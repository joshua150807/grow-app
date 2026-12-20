import { DefaultTheme } from 'expo-router';

import { COLORS } from '../constants/colors';

// Since Expo SDK 58 every native stack paints its container in the navigation theme's
// `background` color, behind all of its screens. Without a theme that is the light default
// (#F2F2F2): it covered the Training background image and flashes during transitions. Grow is
// dark everywhere, so only the background changes; everything else stays the default theme.
export const GROW_NAVIGATION_THEME = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: COLORS.background },
};

// For a stack drawn over its own background (e.g. the Training image): the container and the
// screens stay see-through.
export const TRANSPARENT_NAVIGATION_THEME = {
  ...GROW_NAVIGATION_THEME,
  colors: { ...GROW_NAVIGATION_THEME.colors, background: 'transparent' },
};
