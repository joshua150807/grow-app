import { Redirect } from 'expo-router';

import { isCommunityEnabled } from '../../features/community/communityFlags';
import GroupSettingsScreen from '../../features/community/screens/GroupSettingsScreen';

export default function GroupSettingsRoute() {
  if (!isCommunityEnabled()) {
    return <Redirect href="/" />;
  }

  return <GroupSettingsScreen />;
}
