import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import CommunityTopBar from '../components/CommunityTopBar';
import ErrorBanner from '../components/ErrorBanner';
import PillButton from '../components/PillButton';
import ReportSheet from '../components/ReportSheet';
import UserAvatar from '../components/UserAvatar';
import { useMountedRef } from '../hooks/useMountedRef';
import { useRelationshipActions } from '../hooks/useRelationshipActions';
import { getCommunityUser } from '../services/communityApi';
import { openDirectConversation } from '../services/conversationApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { applyRelationshipResult, getRelationshipAction } from '../utils/relationshipActions';
import { communityStyles } from '../styles/communityStyles';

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
      },
    );
  }, [actions, mountedRef, user]);

  const action = user ? getRelationshipAction(user.relationship) : null;
  const busy = user ? actions.busyIds.has(user.id) || (user.friendshipId && actions.busyIds.has(user.friendshipId)) : false;

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <Stack.Screen options={{ animation: 'slide_from_right', gestureEnabled: true }} />
      <CommunityTopBar onBack={() => router.back()} />
      <ScrollView contentContainerStyle={communityStyles.contentNoTabBar} showsVerticalScrollIndicator={false}>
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
            <View style={styles.hero}>
              <UserAvatar uri={user.avatarUrl} username={user.username} size={s(96)} />
              <Text style={styles.username}>@{user.username}</Text>
              {user.bio ? <Text style={styles.bio}>{user.bio}</Text> : null}
            </View>

            <ErrorBanner message={actions.error} onDismiss={() => actions.setError(null)} />

            {!user.isSelf && !user.blockedByMe ? (
              <View style={styles.actions}>
                <PillButton
                  label={action.label}
                  icon={action.icon}
                  busy={Boolean(busy)}
                  disabled={action.disabled}
                  variant={action.key === 'cancel' || action.disabled ? 'secondary' : 'primary'}
                  onPress={handleRelationship}
                />
                {user.relationship === 'friends' ? (
                  <PillButton
                    label="Nachricht"
                    icon="chatbubble-ellipses-outline"
                    busy={openingChat}
                    onPress={handleMessage}
                  />
                ) : null}
              </View>
            ) : null}

            {user.blockedByMe ? (
              <Text style={styles.blockedNote}>Du hast diese Person blockiert.</Text>
            ) : null}

            {!user.isSelf ? (
              <View style={communityStyles.card}>
                {user.relationship === 'friends' ? (
                  <Pressable onPress={handleRemoveFriend} style={styles.menuRow} accessibilityRole="button">
                    <Ionicons name="person-remove-outline" size={s(18)} color={COLORS.textSecondary} />
                    <Text style={styles.menuText}>Freund entfernen</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setReportTarget({
                    type: 'user',
                    id: user.id,
                    userId: user.id,
                    username: user.username,
                    canBlock: !user.blockedByMe,
                  })}
                  style={styles.menuRow}
                  accessibilityRole="button"
                >
                  <Ionicons name="flag-outline" size={s(18)} color={COLORS.errorLight} />
                  <Text style={[styles.menuText, styles.menuTextDanger]}>Melden</Text>
                </Pressable>
                <Pressable onPress={handleBlockToggle} style={styles.menuRow} accessibilityRole="button">
                  <Ionicons name="ban-outline" size={s(18)} color={COLORS.errorLight} />
                  <Text style={[styles.menuText, styles.menuTextDanger]}>
                    {user.blockedByMe ? 'Blockierung aufheben' : 'Blockieren'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      <ReportSheet
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onBlocked={() => setUser((current) => (current ? { ...applyRelationshipResult(current, 'remove'), blockedByMe: true } : current))}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    marginTop: sv(10),
    marginBottom: sv(18),
  },
  username: {
    color: COLORS.textPrimary,
    fontSize: sf(22),
    fontWeight: '900',
    marginTop: sv(12),
  },
  bio: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    lineHeight: sf(20),
    textAlign: 'center',
    marginTop: sv(8),
    maxWidth: s(300),
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: sv(18),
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
    paddingVertical: sv(10),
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
