import { Redirect } from 'expo-router';

import { isCommunityEnabled } from '../../features/community/communityFlags';
import ChatScreen from '../../features/community/screens/ChatScreen';

export default function ChatRoute() {
  if (!isCommunityEnabled()) {
    return <Redirect href="/" />;
  }

  return <ChatScreen />;
}
