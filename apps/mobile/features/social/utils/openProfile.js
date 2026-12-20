import { Alert } from 'react-native';
import { router } from 'expo-router';

import { supabase } from '../../../services/supabaseClient';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import { resolveUsername } from '../services/postApi';

/** Own profile tab or someone else's profile. */
export async function openProfileById(userId) {
  if (!userId) return;
  const { data } = await supabase.auth.getSession().catch(() => ({ data: null }));
  if (data?.session?.user?.id === userId) router.push('/(tabs)/profile');
  else router.push(`/user/${userId}`);
}

/** Tap on an @name (S20): look the person up, then open the profile. */
export async function openProfileByUsername(username) {
  try {
    const user = await resolveUsername(username);
    await openProfileById(user.id);
  } catch (error) {
    Alert.alert(
      'Profil nicht gefunden',
      error?.code === 'USER_NOT_FOUND' || error?.status === 404
        ? `@${username} gibt es nicht oder du kannst das Profil nicht sehen.`
        : getCommunityErrorMessage(error, 'Das Profil konnte nicht geöffnet werden.'),
    );
  }
}
