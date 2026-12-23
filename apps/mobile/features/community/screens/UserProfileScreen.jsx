import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import ErrorBanner from '../components/ErrorBanner';
import PillButton from '../components/PillButton';
import ReportSheet from '../components/ReportSheet';
import { useMountedRef } from '../hooks/useMountedRef';
import { useRelationshipActions } from '../hooks/useRelationshipActions';
import { getCommunityUser } from '../services/communityApi';
import { openDirectConversation } from '../services/conversationApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { formatMutualPreview } from '../utils/peopleSuggestions';
import { applyRelationshipResult, getRelationshipAction } from '../utils/relationshipActions';
import { communityStyles } from '../styles/communityStyles';
import ProfileHighlights from '../../social/components/ProfileHighlights';
import ProfilePostGrid from '../../social/components/ProfilePostGrid';
import { useCreatorProfile } from '../../creator/hooks/useCreatorProfile';
import ProfileActionBar, { ACTION_BAR_HEIGHT, ProfileActionButton } from '../../social/components/profile/ProfileActionBar';
import ProfileHero, { HeroAvatar } from '../../social/components/profile/ProfileHero';
import ProfileTopBar, { TopIcon } from '../../social/components/profile/ProfileTopBar';
import ShowcaseCards from '../../social/components/profile/ShowcaseCards';
import ShowcaseSheet from '../../social/components/profile/ShowcaseSheet';
import { PROFILE_THEME } from '../../social/components/profile/profileTheme';
import { useProfileStories } from '../../social/hooks/useProfileStories';
import { useShowcase } from '../../social/hooks/useShowcase';
import { showAvatarPreview } from '../../social/utils/avatarPreview';
import { useFollowActions } from '../../social/hooks/useFollowActions';
import { acceptFollowRequest, declineFollowRequest, getSocialProfile } from '../../social/services/socialApi';
import { isSocialUnavailableError, refreshSocialAvailability, useSocialAvailability } from '../../social/socialAvailability';
import { applyFollowResult, getFollowAction } from '../../social/utils/followState';

/** "…" menu of someone else's profile: friendship, report, block. */
function ProfileMenu({ visible, items, onClose }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.menuRoot}>
        <Pressable style={styles.menuBackdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Schließen" />
        <View style={[styles.menuSheet, { paddingBottom: Math.max(insets.bottom, sv(12)) + sv(6) }]}>
          {items.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => { onClose(); setTimeout(item.onPress, 250); }}
              disabled={item.disabled}
              style={({ pressed }) => [styles.menuRow, pressed && styles.pressed, item.disabled && styles.disabled]}
              accessibilityRole="button"
            >
              <Ionicons name={item.icon} size={s(19)} color={item.danger ? COLORS.errorLight : PROFILE_THEME.goldText} />
              <Text style={[styles.menuText, item.danger && styles.menuTextDanger]}>{item.label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={onClose} style={({ pressed }) => [styles.menuRow, styles.menuCancel, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.menuCancelText}>Abbrechen</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function confirm(title, message, confirmLabel, onConfirm) {
  Alert.alert(title, message, [
    { text: 'Abbrechen', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}

export default function UserProfileScreen() {
  const { userId } = useLocalSearchParams();
  const targetId = Array.isArray(userId) ? userId[0] : userId;
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const actions = useRelationshipActions();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openingChat, setOpeningChat] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const showLoading = useDelayedLoading(loading && !user, 300);
  // Social-Profil (follows, counts, private profiles) while the API has it switched on.
  const socialAvailable = useSocialAvailability() === true;
  const followActions = useFollowActions();
  const [social, setSocial] = useState(null);
  const [respondingRequest, setRespondingRequest] = useState(false);
  const storyRing = useProfileStories(targetId, socialAvailable && Boolean(social?.canViewContent));
  const { showcase } = useShowcase(targetId, socialAvailable);
  // Creator-System: badge on the name and the "Videos" tab.
  const creator = useCreatorProfile(socialAvailable ? targetId : null);
  const [openCard, setOpenCard] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const insets = useSafeAreaInsets();

  const loadSocial = useCallback(async () => {
    if (!targetId || !socialAvailable) {
      setSocial(null);
      return;
    }
    try {
      const next = await getSocialProfile(targetId);
      if (mountedRef.current) setSocial(next);
    } catch (err) {
      if (isSocialUnavailableError(err)) void refreshSocialAvailability();
      if (mountedRef.current) setSocial(null);
    }
  }, [mountedRef, socialAvailable, targetId]);

  useEffect(() => {
    void loadSocial();
  }, [loadSocial]);

  const handleFollow = useCallback(async () => {
    if (!social) return;
    const previous = social.followStatus;
    const next = await followActions.toggle(social);
    if (next && mountedRef.current) setSocial((current) => applyFollowResult(current, previous, next));
  }, [followActions, mountedRef, social]);

  const handleFollowRequest = useCallback(async (accept) => {
    if (!social || respondingRequest) return;
    setRespondingRequest(true);
    followActions.setError(null);
    try {
      if (accept) await acceptFollowRequest(social.id); else await declineFollowRequest(social.id);
      await loadSocial();
    } catch (err) {
      if (mountedRef.current) followActions.setError(getCommunityErrorMessage(err, 'Das hat nicht geklappt. Bitte versuch es erneut.'));
    } finally {
      if (mountedRef.current) setRespondingRequest(false);
    }
  }, [followActions, loadSocial, mountedRef, respondingRequest, social]);

  const openFollows = useCallback((type) => {
    if (!social?.canViewContent) return;
    router.push({ pathname: '/social/follows/[userId]', params: { userId: social.id, type, username: social.username } });
  }, [social]);

  const load = useCallback(async () => {
    if (!targetId) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const next = await getCommunityUser(targetId);
      if (mountedRef.current && requestId === requestIdRef.current) setUser(next);
    } catch (err) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setError(getCommunityErrorMessage(err, 'Profil konnte nicht geladen werden.'));
      }
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef, targetId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRelationship = useCallback(async () => {
    if (!user) return;
    const action = getRelationshipAction(user.relationship);
    if (action.disabled) return;
    const target = action.key === 'add' ? { userId: user.id } : { requestId: user.friendshipId };
    const result = await actions.run(action.key, target);
    if (result && mountedRef.current) setUser((current) => applyRelationshipResult(current, action.key, result));
  }, [actions, mountedRef, user]);

  const handleMessage = useCallback(async () => {
    if (!user || openingChat) return;
    setOpeningChat(true);
    actions.setError(null);
    try {
      const conversation = await openDirectConversation(user.id);
      if (mountedRef.current) router.push(`/chat/${conversation.id}`);
    } catch (err) {
      if (mountedRef.current) actions.setError(getCommunityErrorMessage(err, 'Chat konnte nicht geöffnet werden.'));
    } finally {
      if (mountedRef.current) setOpeningChat(false);
    }
  }, [actions, mountedRef, openingChat, user]);

  const handleRemoveFriend = useCallback(() => {
    if (!user) return;
    confirm('Freund entfernen?', `@${user.username} wird aus deiner Freundesliste entfernt.`, 'Entfernen', async () => {
      const result = await actions.run('remove', { userId: user.id });
      if (result && mountedRef.current) setUser((current) => applyRelationshipResult(current, 'remove'));
    });
  }, [actions, mountedRef, user]);

  const handleBlockToggle = useCallback(() => {
    if (!user) return;
    if (user.blockedByMe) {
      void (async () => {
        const result = await actions.run('unblock', { userId: user.id });
        if (result && mountedRef.current) setUser((current) => ({ ...current, blockedByMe: false }));
        if (result) void loadSocial();
      })();
      return;
    }

    confirm(
      `@${user.username} blockieren?`,
      'Ihr seid danach keine Freunde mehr. Die Person kann dich nicht finden und dir nichts senden. Sie wird nicht benachrichtigt.',
      'Blockieren',
      async () => {
        const result = await actions.run('block', { userId: user.id });
        if (result && mountedRef.current) {
          setUser((current) => ({ ...applyRelationshipResult(current, 'remove'), blockedByMe: true }));
        }
        if (result) void loadSocial();
      },
    );
  }, [actions, loadSocial, mountedRef, user]);

  const action = user ? getRelationshipAction(user.relationship) : null;
  const busy = user ? actions.busyIds.has(user.id) || (user.friendshipId && actions.busyIds.has(user.friendshipId)) : false;
  const canAct = Boolean(user) && !user.isSelf && !user.blockedByMe;
  const avatarUri = user ? (user.avatarUrl ?? social?.avatarUrl ?? null) : null;
  const canSeeContent = Boolean(social?.canViewContent) && !user?.blockedByMe;

  const menuItems = [];
  if (canAct && action) {
    if (user.relationship === 'friends') {
      menuItems.push({ key: 'remove', icon: 'person-remove-outline', label: 'Freund entfernen', onPress: handleRemoveFriend });
    } else {
      menuItems.push({
        key: 'friend',
        icon: action.icon,
        label: action.key === 'add' ? 'Als Freund hinzufügen' : action.key === 'cancel' ? 'Freundschaftsanfrage zurückziehen' : 'Freundschaftsanfrage annehmen',
        onPress: handleRelationship,
        disabled: Boolean(busy),
      });
    }
  }
  if (user && !user.isSelf) {
    menuItems.push({
      key: 'report',
      icon: 'flag-outline',
      label: 'Melden',
      danger: true,
      onPress: () => setReportTarget({ type: 'user', id: user.id, userId: user.id, username: user.username, canBlock: !user.blockedByMe }),
    });
    menuItems.push({
      key: 'block',
      icon: 'ban-outline',
      label: user.blockedByMe ? 'Blockierung aufheben' : 'Blockieren',
      danger: !user.blockedByMe,
      onPress: handleBlockToggle,
    });
  }

  const follow = social && canAct ? getFollowAction(social.followStatus, { followsYou: social.followsYou }) : null;
  const showBar = canAct && (follow || user.canMessage);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Stack.Screen options={{ animation: 'slide_from_right', gestureEnabled: true }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + (showBar ? ACTION_BAR_HEIGHT + sv(36) : sv(24)) }]}
        showsVerticalScrollIndicator={false}
      >
        <ProfileTopBar
          username={user?.username ?? social?.username ?? ''}
          isPrivate={social ? social.isPrivate : true}
          left={(
            <Pressable onPress={() => router.back()} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Zurück" style={styles.back}>
              <Ionicons name="chevron-back" size={s(26)} color={PROFILE_THEME.goldText} />
            </Pressable>
          )}
          right={menuItems.length ? <TopIcon icon="ellipsis-horizontal" label="Weitere Optionen" onPress={() => setMenuOpen(true)} /> : null}
        />

        {showLoading ? <ToolStateCard loading title="Profil wird geladen" /> : null}
        {!user && error ? (
          <ToolStateCard
            tone="error"
            icon="person-outline"
            title="Profil nicht verfügbar"
            subtitle={error}
            actionLabel="Erneut versuchen"
            onAction={load}
          />
        ) : null}

        {user ? (
          <View>
            <ProfileHero
              username={user.username}
              followers={social?.counts.followers ?? 0}
              following={social?.counts.following ?? 0}
              onPressFollowers={social?.canViewContent ? () => openFollows('followers') : undefined}
              onPressFollowing={social?.canViewContent ? () => openFollows('following') : undefined}
              growPoints={null}
              bio={user.bio || social?.bio || ''}
              isCreator={creator.isCreator}
              avatar={(
                <HeroAvatar
                  uri={avatarUri}
                  username={user.username}
                  storyState={storyRing.state}
                  onPress={storyRing.state !== 'none' && social
                    ? () => router.push({ pathname: '/social/stories/[userId]', params: { userId: social.id } })
                    : (avatarUri ? () => showAvatarPreview({ uri: avatarUri, username: user.username }) : undefined)}
                  onLongPress={avatarUri ? () => showAvatarPreview({ uri: avatarUri, username: user.username }) : undefined}
                  accessibilityLabel={storyRing.state !== 'none' ? `Story von ${user.username}` : `Profilbild von ${user.username}`}
                />
              )}
            />

            {social?.followsYou && canAct ? <Text style={styles.followsYou}>Folgt dir</Text> : null}

            {social?.requestedYou && !user.blockedByMe ? (
              <View style={[communityStyles.card, styles.requestCard]}>
                <Text style={styles.requestText}>@{social.username} möchte dir folgen.</Text>
                <View style={styles.actions}>
                  <PillButton label="Bestätigen" busy={respondingRequest} onPress={() => handleFollowRequest(true)} />
                  <PillButton label="Löschen" variant="secondary" disabled={respondingRequest} onPress={() => handleFollowRequest(false)} />
                </View>
              </View>
            ) : null}

            {canAct && formatMutualPreview(user.mutualFriends) ? (
              <Pressable
                onPress={() => router.push({ pathname: '/user/mutual/[userId]', params: { userId: user.id, username: user.username } })}
                style={styles.mutualRow}
                accessibilityRole="button"
                accessibilityLabel="Gemeinsame Freunde anzeigen"
              >
                <Ionicons name="people-outline" size={s(16)} color={COLORS.textSecondary} />
                <Text style={styles.mutualText} numberOfLines={2}>
                  Gemeinsame Freunde: <Text style={styles.mutualNames}>{formatMutualPreview(user.mutualFriends)}</Text>
                </Text>
              </Pressable>
            ) : null}

            <ErrorBanner message={actions.error || followActions.error} onDismiss={() => { actions.setError(null); followActions.setError(null); }} />

            {user.blockedByMe ? (
              <Text style={styles.blockedNote}>Du hast diese Person blockiert.</Text>
            ) : null}

            {!user.blockedByMe ? <ShowcaseCards showcase={showcase} onOpen={setOpenCard} /> : null}

            {social ? (
              <View style={styles.highlights}>
                <ProfileHighlights
                  userId={social.id}
                  isSelf={social.isSelf}
                  canView={canSeeContent}
                  horizontalInset={s(16)}
                />
              </View>
            ) : null}

            {social ? (
              <ProfilePostGrid
                profile={{ ...social, blockedByMe: user.blockedByMe, canViewContent: canSeeContent }}
                horizontalInset={s(16)}
                isCreator={creator.isCreator}
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {showBar ? (
        <ProfileActionBar bottom={insets.bottom}>
          {follow ? (
            <ProfileActionButton
              label={follow.label}
              icon={follow.key === 'follow' ? 'person-add-outline' : follow.icon}
              filled={follow.key === 'follow'}
              busy={followActions.busyIds.has(social.id)}
              onPress={handleFollow}
              flex={1.15}
            />
          ) : null}
          {user.canMessage ? (
            <ProfileActionButton label="Nachricht" icon="chatbubble-ellipses-outline" busy={openingChat} onPress={handleMessage} />
          ) : null}
        </ProfileActionBar>
      ) : null}

      <ProfileMenu visible={menuOpen} items={menuItems} onClose={() => setMenuOpen(false)} />
      <ShowcaseSheet card={openCard} showcase={showcase} username={user?.username} onClose={() => setOpenCard(null)} />
      <ReportSheet
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onBlocked={() => {
          setUser((current) => (current ? { ...applyRelationshipResult(current, 'remove'), blockedByMe: true } : current));
          void loadSocial();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: PROFILE_THEME.background },
  content: { paddingHorizontal: s(16) },
  back: { width: s(34), height: 44, justifyContent: 'center', marginLeft: -s(6) },
  highlights: { marginTop: sv(14) },
  followsYou: { color: PROFILE_THEME.textDim, fontSize: sf(13), textAlign: 'center', marginTop: sv(8) },
  menuRoot: { flex: 1, justifyContent: 'flex-end' },
  menuBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  menuSheet: {
    borderTopLeftRadius: s(24),
    borderTopRightRadius: s(24),
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: 'rgba(231,201,138,0.3)',
    backgroundColor: '#0F0814',
    paddingTop: sv(8),
    paddingHorizontal: s(8),
  },
  menuCancel: { justifyContent: 'center' },
  menuCancelText: { color: PROFILE_THEME.textSoft, fontSize: sf(15), fontWeight: '700', textAlign: 'center', flex: 1 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  mutualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(16),
    marginBottom: sv(14),
  },
  mutualText: {
    color: COLORS.textSecondary,
    fontSize: sf(13),
    marginLeft: s(6),
    flexShrink: 1,
    textAlign: 'center',
  },
  mutualNames: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: sv(18),
  },
  requestCard: {
    marginBottom: sv(14),
  },
  requestText: {
    color: COLORS.textPrimary,
    fontSize: sf(14),
    fontWeight: '700',
    marginBottom: sv(10),
  },
  blockedNote: {
    color: COLORS.textDim,
    fontSize: sf(13),
    textAlign: 'center',
    marginBottom: sv(14),
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(14),
    paddingHorizontal: s(14),
  },
  menuText: {
    color: COLORS.textSecondary,
    fontSize: sf(15),
    fontWeight: '600',
    marginLeft: s(10),
  },
  menuTextDanger: {
    color: COLORS.errorLight,
  },
});
