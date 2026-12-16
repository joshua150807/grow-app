import { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';

import FeedbackScreen from '../../../features/feedback/screens/FeedbackScreen';
import { shouldResetProfileStackOnBlur } from '../../../features/feedback/utils/feedbackNavigation';

// Feedback opened from the profile lives in the profile stack, so it gets a back button and the
// native iOS swipe-back to the profile. The /feedback tab route stays for builds without Community
// and for the onboarding tour.
export default function ProfileFeedbackRoute() {
  const navigation = useNavigation();

  // Switching to another tab and back must show the profile menu, not the feedback form again.
  // The profile tab's popToTopOnBlur does not always run (e.g. with the Tools tab's own
  // tabPress handler), so the screen closes itself once the profile tab loses focus.
  useEffect(() => navigation.addListener('blur', () => {
    // The blur arrives before the tab change has settled; check on the next frame.
    requestAnimationFrame(() => {
      const profileStack = navigation.getParent?.();
      if (shouldResetProfileStackOnBlur(profileStack)) profileStack.popToTop();
    });
  }), [navigation]);

  return <FeedbackScreen showBackButton />;
}
