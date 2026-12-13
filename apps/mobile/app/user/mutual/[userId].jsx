import { Redirect } from 'expo-router';

import { isCommunityEnabled } from '../../../features/community/communityFlags';
import MutualFriendsScreen from '../../../features/community/screens/MutualFriendsScreen';

export default function MutualFriendsRoute() {
  if (!isCommunityEnabled()) {
    return <Redirect href="/" />;
  }

  return <MutualFriendsScreen />;
}
