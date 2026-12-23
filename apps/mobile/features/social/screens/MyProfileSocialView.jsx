import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { s, sv } from '../../../constants/layout';
import { getCommunityErrorMessage } from '../../community/utils/communityErrors';
import ProfileHighlights from '../components/ProfileHighlights';
import ProfilePostGrid from '../components/ProfilePostGrid';
import ProfileActionBar, { ACTION_BAR_HEIGHT, ProfileActionButton } from '../components/profile/ProfileActionBar';
import ProfileHero, { HeroAvatar } from '../components/profile/ProfileHero';
import ProfileTopBar, { TopIcon } from '../components/profile/ProfileTopBar';
import ShowcaseCards from '../components/profile/ShowcaseCards';
import ShowcaseSheet from '../components/profile/ShowcaseSheet';
import { PROFILE_THEME } from '../components/profile/profileTheme';
import { useProfileStories } from '../hooks/useProfileStories';
import { useShowcase } from '../hooks/useShowcase';
import { showAvatarPreview } from '../utils/avatarPreview';
import { getFollowRequests, getSocialProfile, updateSocialSettings } from '../services/socialApi';
import { isSocialUnavailableError, refreshSocialAvailability } from '../socialAvailability';
import { useCreatorProfile } from '../../creator/hooks/useCreatorProfile';

/**
 * Own profile (Profil-Redesign). ProfileScreen stays the host and keeps editing, avatar upload and
 * saving; this view renders and handles the social bits (privacy switch, requests, stories).
 */
export default function MyProfileSocialView({
  userId,
  username,
  bio,
  avatarUrl,
  hasRemoteAvatar,
  isUpdatingAvatar,
  onAvatarError,
  growPoints,
  topPadding,
  bottomPadding,
  onEditProfile,
  onSettingsPress,
  onOpenStatistics,
  onFeedbackPress,
}) {
  const [social, setSocial] = useState(null);
  const [requestCount, setRequestCount] = useState(0);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [openCard, setOpenCard] = useState(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const { showcase } = useShowcase(userId);
  const creator = useCreatorProfile(userId);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    const requestId = ++requestIdRef.current;
    try {
      const [profile, requests] = await Promise.all([
        getSocialProfile(userId),
        getFollowRequests().catch(() => null),
      ]);
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setSocial(profile);
      // One page is enough for the badge; "30+" beyond.
      setRequestCount(requests ? requests.users.length + (requests.nextCursor ? 1 : 0) : 0);
    } catch (error) {
      // Switched off on the server: the host falls back to the classic profile.
      if (isSocialUnavailableError(error)) void refreshSocialAvailability();
    }
  }, [userId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const profile = useMemo(() => ({
    id: userId,
    username: username || '',
    bio: bio || '',
    avatarUrl: hasRemoteAvatar ? avatarUrl : null,
    isSelf: true,
    isPrivate: social?.isPrivate ?? true,
    blockedByMe: false,
    followsYou: false,
    canViewContent: true,
    counts: social?.counts ?? { posts: 0, followers: 0, following: 0 },
  }), [avatarUrl, bio, hasRemoteAvatar, social, userId, username]);

  // Follower / Gefolgt / Anfragen / Vorschläge in one place.
  const openFollows = useCallback((type) => {
    if (!userId) return;
    router.push({ pathname: '/social/follows/[userId]', params: { userId, type, username: profile.username } });
  }, [profile.username, userId]);

  const openCreate = useCallback(() => router.push('/social/create-post'), []);
  const openCreateStory = useCallback(() => router.push('/social/create-story'), []);
  const stories = useProfileStories(userId);
  const openCreateMenu = useCallback(() => {
    Alert.alert('Erstellen', undefined, [
      { text: 'Beitrag', onPress: () => router.push('/social/create-post') },
      { text: 'Story', onPress: () => router.push('/social/create-story') },
      // Creator-System: creators upload here, everyone else can apply (the hub handles both).
      ...(creator.available === true
        ? [{ text: creator.isCreator ? 'Creator-Video' : 'Creator werden', onPress: () => router.push('/creator') }]
        : []),
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  }, [creator.available, creator.isCreator]);

  const togglePrivacy = useCallback(() => {
    if (!social || savingPrivacy) return;
    const makePublic = social.isPrivate;
    const apply = async () => {
      setSavingPrivacy(true);
      try {
        const settings = await updateSocialSettings({ isPrivate: !makePublic });
        if (mountedRef.current) setSocial((current) => (current ? { ...current, isPrivate: settings.isPrivate } : current));
        void load();
      } catch (error) {
        Alert.alert('Nicht gespeichert', getCommunityErrorMessage(error, 'Die Einstellung konnte nicht gespeichert werden.'));
      } finally {
        if (mountedRef.current) setSavingPrivacy(false);
      }
    };
    Alert.alert(
      makePublic ? 'Profil öffentlich machen?' : 'Profil privat machen?',
      makePublic
        ? 'Alle können dann deine Beiträge, Seeds, Stories und Follower sehen. Offene Follow-Anfragen werden automatisch bestätigt.'
        : 'Nur Personen, die du bestätigst, sehen dann deine Beiträge, Seeds, Stories und Follower.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        { text: makePublic ? 'Öffentlich machen' : 'Privat machen', onPress: () => { void apply(); } },
      ],
    );
  }, [load, savingPrivacy, social]);

  // Like Instagram: a tap on your picture opens your live story, a long press shows the picture
  // large (zoomable). Without a story the tap shows the picture. The "+" starts a new story.
  const hasStory = stories.state !== 'none';
  const showPicture = useCallback(() => {
    if (hasRemoteAvatar) showAvatarPreview({ uri: avatarUrl, username: profile.username });
  }, [avatarUrl, hasRemoteAvatar, profile.username]);
  const pressAvatar = useCallback(() => {
    if (hasStory && userId) {
      router.push({ pathname: '/social/stories/[userId]', params: { userId } });
      return;
    }
    showPicture();
  }, [hasStory, showPicture, userId]);

  const barBottom = Math.max(0, bottomPadding - sv(8));

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[
          styles.content,
          { paddingTop: topPadding, paddingBottom: bottomPadding + ACTION_BAR_HEIGHT + sv(24) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <ProfileTopBar
          username={profile.username}
          isPrivate={profile.isPrivate}
          onTogglePrivacy={social ? togglePrivacy : undefined}
          right={(
            <>
              <TopIcon icon="heart-outline" label="Follow-Anfragen" badge={requestCount} onPress={() => openFollows('requests')} />
              <TopIcon icon="add-circle-outline" label="Beitrag oder Story erstellen" onPress={openCreateMenu} />
              <TopIcon icon="chatbox-ellipses-outline" label="Feedback senden" onPress={onFeedbackPress} />
              <TopIcon icon="settings-outline" label="Einstellungen" onPress={onSettingsPress} />
            </>
          )}
        />

        <ProfileHero
          username={profile.username}
          followers={profile.counts.followers}
          following={profile.counts.following}
          onPressFollowers={() => openFollows('followers')}
          onPressFollowing={() => openFollows('following')}
          growPoints={growPoints}
          bio={profile.bio}
          isCreator={creator.isCreator}
          avatar={(
            <HeroAvatar
              uri={profile.avatarUrl}
              username={profile.username}
              storyState={stories.state === 'none' ? 'none' : 'unseen'}
              onPress={hasRemoteAvatar || hasStory ? pressAvatar : undefined}
              onLongPress={hasRemoteAvatar ? showPicture : undefined}
              onPlus={openCreateStory}
              busy={isUpdatingAvatar}
              onImageError={onAvatarError}
              accessibilityLabel={hasStory ? 'Deine Story ansehen' : 'Profilbild groß anzeigen'}
            />
          )}
        />

        <ShowcaseCards showcase={showcase} onOpen={setOpenCard} />

        <View style={styles.highlights}>
          <ProfileHighlights userId={userId} isSelf horizontalInset={s(16)} />
        </View>

        <ProfilePostGrid profile={profile} horizontalInset={s(16)} onCreate={openCreate} isCreator={creator.isCreator} />
      </ScrollView>

      <ProfileActionBar bottom={barBottom}>
        <ProfileActionButton label="Profil bearbeiten" onPress={onEditProfile} flex={1.15} />
        <ProfileActionButton label="Statistiken" icon="bar-chart-outline" onPress={onOpenStatistics} />
      </ProfileActionBar>

      <ShowcaseSheet card={openCard} showcase={showcase} username={profile.username} onClose={() => setOpenCard(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PROFILE_THEME.background },
  content: { paddingHorizontal: s(16) },
  highlights: { marginTop: sv(14) },
});
