import FeedbackScreen from '../../../features/feedback/screens/FeedbackScreen';

// Feedback opened from the profile lives in the profile stack, so it gets a back button and the
// native iOS swipe-back to the profile. The /feedback tab route stays for builds without Community
// and for the onboarding tour.
export default function ProfileFeedbackRoute() {
  return <FeedbackScreen showBackButton />;
}
