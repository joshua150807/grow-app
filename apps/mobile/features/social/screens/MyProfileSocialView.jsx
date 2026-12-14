import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';
import ProfileHighlights from '../components/ProfileHighlights';
import ProfilePostGrid from '../components/ProfilePostGrid';
import { useProfileStories } from '../hooks/useProfileStories';
import SocialProfileHeader from '../components/SocialProfileHeader';
import { showAvatarPreview } from '../utils/avatarPreview';
import { getFollowRequests, getSocialProfile } from '../services/socialApi';
import { isSocialUnavailableError, refreshSocialAvailability } from '../socialAvailability';

const AVATAR_SIZE = s(86);

function IconButton({ icon, label, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={s(6)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={s(21)} color={COLORS.softGold} />
    </Pressable>
  );
}

function ActionButton({ label, icon, onPress, flex = false }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.actionButton, flex && styles.actionButtonFlex, pressed && styles.pressed]}
    >
      {icon ? <Ionicons name={icon} size={s(15)} color={COLORS.softGold} /> : null}
      <Text style={[styles.actionText, icon && styles.actionTextWithIcon]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Own profile in the social layout (Social-Profil V1, S4). ProfileScreen stays the host and keeps
 * editing, avatar upload and saving; this view only renders. Statistics moved into a small button.
 */
export default function MyProfileSocialView({
  userId,
  username,
  bio,
  avatarUrl,
  hasRemoteAvatar,
  isAvatarEditingEnabled,
  isUpdatingAvatar,
  onAvatarPress,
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
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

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

  const openFollows = useCallback((type) => {
    if (!userId) return;
    router.push({ pathname: '/social/follows/[userId]', params: { userId, type, username: profile.username } });
  }, [profile.username, userId]);

  const openCreate = useCallback(() => router.push('/social/create-post'), []);
  const stories = useProfileStories(userId);
  const openCreateMenu = useCallback(() => {
    Alert.alert('Erstellen', undefined, [
      { text: 'Beitrag', onPress: () => router.push('/social/create-post') },
      { text: 'Story', onPress: () => router.push('/social/create-story') },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  }, []);
  // Like Instagram: a tap on your picture opens your live story, a long press shows the
  // picture large (zoomable). Without a story the tap shows the picture. Changing it lives in
  // "Profil bearbeiten".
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

  const avatar = (
    <Pressable
      onPress={pressAvatar}
      onLongPress={hasRemoteAvatar ? showPicture : undefined}
      delayLongPress={300}
      disabled={(!hasRemoteAvatar && !hasStory) || isUpdatingAvatar}
      accessibilityRole="imagebutton"
      accessibilityLabel={hasStory ? 'Deine Story ansehen' : 'Profilbild groß anzeigen'}
      accessibilityHint={hasStory && hasRemoteAvatar ? 'Lange drücken zeigt das Profilbild groß' : undefined}
      style={[styles.avatarWrap, stories.state !== 'none' && styles.avatarStory]}
    >
      {hasRemoteAvatar ? (
        <Image source={{ uri: avatarUrl }} onError={onAvatarError} style={styles.avatarImage} />
      ) : (
        <UserAvatar uri={null} username={profile.username} size={AVATAR_SIZE} />
      )}
      {isUpdatingAvatar ? (
        <View style={styles.avatarBusy}>
          <ActivityIndicator color={COLORS.softGold} />
        </View>
      ) : null}
    </Pressable>
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: topPadding, paddingBottom: bottomPadding }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topBar}>
        <Text style={styles.topTitle} numberOfLines={1}>{profile.username ? `@${profile.username}` : 'Profil'}</Text>
        <View style={styles.topIcons}>
          <IconButton icon="add-circle-outline" label="Beitrag oder Story erstellen" onPress={openCreateMenu} />
          <IconButton icon="chatbox-ellipses-outline" label="Feedback senden" onPress={onFeedbackPress} />
          <IconButton icon="settings-outline" label="Einstellungen" onPress={onSettingsPress} />
        </View>
      </View>

      <SocialProfileHeader
        profile={profile}
        avatar={avatar}
        onPressFollowers={() => openFollows('followers')}
        onPressFollowing={() => openFollows('following')}
      >
        <ActionButton label="Profil bearbeiten" onPress={onEditProfile} flex />
        <ActionButton label="Statistiken" icon="stats-chart-outline" onPress={onOpenStatistics} flex />
      </SocialProfileHeader>

      <View style={styles.pointsRow}>
        <Ionicons name="leaf-outline" size={s(15)} color={COLORS.mutedGold} />
        <Text style={styles.pointsText}>{growPoints} Grow Points</Text>
      </View>

      {requestCount > 0 ? (
        <Pressable
          onPress={() => router.push('/social/requests')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.requestsRow, pressed && styles.pressed]}
        >
          <Ionicons name="person-add-outline" size={s(18)} color={COLORS.softGold} />
          <Text style={styles.requestsText}>Follow-Anfragen</Text>
          <View style={styles.requestsBadge}>
            <Text style={styles.requestsBadgeText}>{requestCount > 30 ? '30+' : requestCount}</Text>
          </View>
          <Ionicons name="chevron-forward" size={s(16)} color={COLORS.textDim} />
        </Pressable>
      ) : null}

      <ProfileHighlights userId={userId} isSelf horizontalInset={s(16)} />

      <ProfilePostGrid profile={profile} horizontalInset={s(16)} onCreate={openCreate} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: s(16) },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: sv(48),
  },
  topTitle: {
    flexShrink: 1,
    color: COLORS.paleGold,
    fontSize: sf(21),
    fontWeight: '900',
  },
  topIcons: { flexDirection: 'row', alignItems: 'center' },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarWrap: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
  },
  // Gold story ring while your story is live.
  avatarStory: {
    width: AVATAR_SIZE + s(8),
    height: AVATAR_SIZE + s(8),
    borderRadius: (AVATAR_SIZE + s(8)) / 2,
    borderWidth: s(2.5),
    borderColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    backgroundColor: COLORS.darkCard,
  },
  avatarBusy: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: AVATAR_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  avatarBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: s(24),
    height: s(24),
    borderRadius: s(12),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
    borderWidth: 2,
    borderColor: COLORS.background,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: sv(38),
    paddingHorizontal: s(14),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: COLORS.darkCard,
  },
  actionButtonFlex: { flex: 1 },
  actionText: {
    color: COLORS.softGold,
    fontSize: sf(13),
    fontWeight: '800',
  },
  actionTextWithIcon: { marginLeft: s(6) },
  pointsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: sv(12),
  },
  pointsText: {
    color: COLORS.mutedGold,
    fontSize: sf(13),
    fontWeight: '700',
    marginLeft: s(6),
  },
  requestsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sv(50),
    paddingHorizontal: s(14),
    marginBottom: sv(14),
    borderRadius: s(14),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    backgroundColor: COLORS.darkCard,
  },
  requestsText: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: sf(14),
    fontWeight: '700',
    marginLeft: s(10),
  },
  requestsBadge: {
    minWidth: s(24),
    paddingHorizontal: s(7),
    paddingVertical: sv(2),
    borderRadius: s(12),
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    marginRight: s(8),
  },
  requestsBadgeText: {
    color: COLORS.background,
    fontSize: sf(12),
    fontWeight: '900',
  },
  pressed: { opacity: 0.72 },
});
