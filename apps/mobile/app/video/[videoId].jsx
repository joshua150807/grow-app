import { Redirect } from 'expo-router';

import { isCommunityEnabled } from '../../features/community/communityFlags';
import SingleVideoScreen from '../../features/community/screens/SingleVideoScreen';

export default function SharedVideoRoute() {
  if (!isCommunityEnabled()) {
    return <Redirect href="/" />;
  }

  return <SingleVideoScreen />;
}
