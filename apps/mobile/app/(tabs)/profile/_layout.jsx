import { Dimensions, Platform } from 'react-native';
import { Stack } from 'expo-router';

import { COLORS } from '../../../constants/colors';

const SWIPE_BACK_GESTURE_DISTANCE = Math.round(Dimensions.get('window').width / 3);

// Profile tab stack: the profile itself plus the personal statistics screens. Keeping them inside the tab
// keeps the tab bar visible with the profile marked as active, and keeps the profile (with its selected
// statistics period and scroll position) mounted while a statistics screen is open.
export default function ProfileLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: COLORS.background },
        animation: Platform.OS === 'ios' ? 'ios_from_right' : 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: false,
        gestureResponseDistance: SWIPE_BACK_GESTURE_DISTANCE,
      }}
    >
      <Stack.Screen name="index" options={{ animation: 'none' }} />
    </Stack>
  );
}
