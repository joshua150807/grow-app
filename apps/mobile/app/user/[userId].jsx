import { Redirect } from 'expo-router';

import { isCommunityEnabled } from '../../features/community/communityFlags';
import UserProfileScreen from '../../features/community/screens/UserProfileScreen';

export default function UserProfileRoute() {
  if (!isCommunityEnabled()) {
    return <Redirect href="/" />;
  }

  return <UserProfileScreen />;
}
