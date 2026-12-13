import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { RingedAvatar } from '../components/ConversationRow';
import ErrorBanner from '../components/ErrorBanner';
import FriendPicker from '../components/FriendPicker';
import ReportSheet from '../components/ReportSheet';
import ChallengeCard from '../components/challenges/ChallengeCard';
import SegmentedControl from '../components/SegmentedControl';
import GlowCard from '../components/ui/GlowCard';
import GoldButton from '../components/ui/GoldButton';
import { ListGroup, ListRow } from '../components/ui/ListGroup';
import SectionHeader from '../components/ui/SectionHeader';
import TitleBar from '../components/ui/TitleBar';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useMountedRef } from '../hooks/useMountedRef';
import { useConversationChallenge } from '../hooks/useConversationChallenge';
import { getFriends } from '../services/communityApi';
import {
  addGroupMembers,
  deleteGroupAvatar,
  getConversation,
  leaveConversation,
  removeGroupMember,
  renameGroup,
  setMemberRole,
  setNotifyLevel,
  updateGroup,
} from '../services/conversationApi';
import { pickGroupImage, uploadGroupAvatar } from '../services/groupAvatarUpload';
import { emitInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { closeLeftGroupScreens } from '../utils/groupNavigation';
import { communityStyles } from '../styles/communityStyles';

const GROUP_MAX_MEMBERS = 20;
export const GROUP_DESCRIPTION_MAX_LENGTH = 300;

/** Owner = Ersteller (always admin); admins may pin messages. */
export function memberRoleLabel(role, isSelf, username) {
  const label = role === 'owner' ? 'Ersteller · Admin' : role === 'admin' ? 'Admin' : null;
  if (isSelf) return label ? `Du · ${label}` : 'Du';
  return label ?? `@${username}`;
}

export default function GroupSettingsScreen() {
  const { conversationId: rawId } = useLocalSearchParams();
  const conversationId = Array.isArray(rawId) ? rawId[0] : rawId;
  const currentUserId = useCurrentUserId();
  const mountedRef = useMountedRef();
  const navigation = useNavigation();
  const [group, setGroup] = useState(null);
  // C3: the challenge of a challenge chat.
  const linkedChallenge = useConversationChallenge(conversationId, true);
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [friends, setFriends] = useState(null);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [reportTarget, setReportTarget] = useState(null);

  const isOwner = group?.myRole === 'owner';
  const memberIds = useMemo(() => (group?.members ?? []).map((member) => member.id), [group]);
  const freeSlots = Math.max(0, GROUP_MAX_MEMBERS - memberIds.length);

  const load = useCallback(async () => {
    if (!conversationId) return;
    setLoadError(null);
    try {
      const next = await getConversation(conversationId);
      if (!mountedRef.current) return;
      setGroup(next);
      setTitle(next.title ?? '');
      setDescription(next.description ?? '');
    } catch (err) {
      if (mountedRef.current) setLoadError(getCommunityErrorMessage(err, 'Gruppe konnte nicht geladen werden.'));
    }
  }, [conversationId, mountedRef]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(async (key, operation, fallback) => {
    if (busy) return null;
    setBusy(key);
    setError(null);
    try {
      return await operation();
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, fallback));
      return null;
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  }, [busy, mountedRef]);

  const handleRename = useCallback(async () => {
    const clean = title.trim();
    if (!clean || clean === group?.title) return;
    const next = await run('rename', () => renameGroup(conversationId, clean), 'Name konnte nicht geändert werden.');
    if (next && mountedRef.current) {
      setGroup(next);
      emitInboxChanged();
    }
  }, [conversationId, group?.title, mountedRef, run, title]);

  const handleDescription = useCallback(async () => {
    const clean = description.trim();
    if (clean === (group?.description ?? '')) return;
    const next = await run('description', () => updateGroup(conversationId, { description: clean }), 'Beschreibung konnte nicht gespeichert werden.');
    if (next && mountedRef.current) {
      setGroup(next);
      setDescription(next.description ?? '');
    }
  }, [conversationId, description, group?.description, mountedRef, run]);

  const changeAvatar = useCallback(async () => {
    let image = null;
    try {
      image = await pickGroupImage();
    } catch {
      setError('Bild konnte nicht geöffnet werden.');
    }
    if (!image) return;
    const next = await run('avatar', () => uploadGroupAvatar(conversationId, image), 'Gruppenbild konnte nicht gespeichert werden.');
    if (next && mountedRef.current) {
      setGroup(next);
      emitInboxChanged();
    }
  }, [conversationId, mountedRef, run]);

  const removeAvatar = useCallback(async () => {
    const next = await run('avatar', () => deleteGroupAvatar(conversationId), 'Gruppenbild konnte nicht entfernt werden.');
    if (next && mountedRef.current) {
      setGroup(next);
      emitInboxChanged();
    }
  }, [conversationId, mountedRef, run]);

  // Admin: tap the picture to change it. Everyone: long press shows it large.
  const handleAvatarPress = useCallback(() => {
    if (!isOwner || busy) return;
    const options = [{ text: 'Bild auswählen', onPress: () => { void changeAvatar(); } }];
    if (group?.groupAvatarUrl) options.push({ text: 'Bild entfernen', style: 'destructive', onPress: () => { void removeAvatar(); } });
    options.push({ text: 'Abbrechen', style: 'cancel' });
    Alert.alert('Gruppenbild', undefined, options);
  }, [busy, changeAvatar, group?.groupAvatarUrl, isOwner, removeAvatar]);

  // B2b: Alle · Erwähnungen · Aus. "Aus" also mutes the chat for old builds.
  const handleNotifyLevel = useCallback(async (level) => {
    const result = await run('mute', () => setNotifyLevel(conversationId, level), 'Einstellung konnte nicht gespeichert werden.');
    if (result && mountedRef.current) {
      setGroup((current) => ({ ...current, notifyLevel: result.notifyLevel, muted: result.notifyLevel === 'off', mutedUntil: result.mutedUntil }));
      emitInboxChanged();
    }
  }, [conversationId, mountedRef, run]);

  // B2b: the owner makes members admins (they may pin messages) or takes it back.
  const handleRole = useCallback(async (member, role) => {
    const next = await run(`role:${member.id}`, () => setMemberRole(conversationId, member.id, role), 'Rolle konnte nicht geändert werden.');
    if (next && mountedRef.current) setGroup(next);
  }, [conversationId, mountedRef, run]);

  const openAdd = useCallback(async () => {
    setAdding(true);
    setSelected(new Set());
    if (friends) return;
    const next = await run('friends', () => getFriends(), 'Freunde konnten nicht geladen werden.');
    if (next && mountedRef.current) setFriends(next);
  }, [friends, mountedRef, run]);

  const toggleSelected = useCallback((id) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < freeSlots) next.add(id);
      return next;
    });
  }, [freeSlots]);

  const handleAdd = useCallback(async () => {
    if (!selected.size) return;
    const next = await run('add', () => addGroupMembers(conversationId, [...selected]), 'Mitglieder konnten nicht hinzugefügt werden.');
    if (next && mountedRef.current) {
      setGroup(next);
      setAdding(false);
      setSelected(new Set());
      emitInboxChanged();
    }
  }, [conversationId, mountedRef, run, selected]);

  const handleRemove = useCallback((member) => {
    Alert.alert(`@${member.username} entfernen?`, 'Die Person sieht den Chat danach nicht mehr.', [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Entfernen',
        style: 'destructive',
        onPress: async () => {
          const ok = await run(`remove:${member.id}`, async () => {
            await removeGroupMember(conversationId, member.id);
            return true;
          }, 'Mitglied konnte nicht entfernt werden.');
          if (ok && mountedRef.current) {
            setGroup((current) => ({
              ...current,
              members: current.members.filter((item) => item.id !== member.id),
              memberCount: Math.max(0, current.memberCount - 1),
            }));
            emitInboxChanged();
          }
        },
      },
    ]);
  }, [conversationId, mountedRef, run]);

  const handleLeave = useCallback(() => {
    const others = (group?.members ?? []).filter((member) => member.id !== currentUserId);
    const message = isOwner && others.length
      ? `Du bist Admin. @${others[0].username} wird neuer Admin, wenn du gehst.`
      : 'Du siehst die Gruppe danach nicht mehr.';
    Alert.alert('Gruppe verlassen?', message, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Verlassen',
        style: 'destructive',
        onPress: async () => {
          const ok = await run('leave', async () => {
            await leaveConversation(conversationId);
            return true;
          }, 'Gruppe konnte nicht verlassen werden.');
          if (ok) {
            emitInboxChanged();
            // Pop settings and the left group's chat (both root-stack screens) back to the
            // community tab; see groupNavigation.js for why this is not dismissTo/replace.
            closeLeftGroupScreens(navigation, () => router.replace('/community'));
          }
        },
      },
    ]);
  }, [conversationId, currentUserId, group?.members, isOwner, navigation, run]);

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <Stack.Screen options={{ animation: 'slide_from_right', gestureEnabled: true }} />
      <TitleBar title="Gruppeninfo" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!group && loadError ? (
          <ToolStateCard tone="error" icon="people-outline" title="Gruppe nicht verfügbar" subtitle={loadError} actionLabel="Erneut versuchen" onAction={load} />
        ) : null}
        {!group && !loadError ? <ToolStateCard loading title="Gruppe wird geladen" /> : null}

        {group ? (
          <View>
            <GlowCard seed={conversationId} style={styles.hero} contentStyle={styles.heroContent}>
              <Pressable
                onPress={isOwner ? handleAvatarPress : undefined}
                disabled={!isOwner && !group.groupAvatarUrl}
                accessibilityRole={isOwner ? 'button' : 'image'}
                accessibilityLabel={isOwner ? 'Gruppenbild ändern' : 'Gruppenbild'}
              >
                <RingedAvatar
                  uri={group.groupAvatarUrl}
                  group
                  groupTitle={group.title || 'Gruppe'}
                  size={s(76)}
                  onPress={isOwner ? handleAvatarPress : undefined}
                />
                {isOwner ? (
                  <View style={styles.avatarBadge}>
                    <Ionicons name={busy === 'avatar' ? 'hourglass-outline' : 'camera'} size={s(13)} color={COLORS.background} />
                  </View>
                ) : null}
              </Pressable>
              <View style={styles.heroDivider} />
              <View style={styles.heroText}>
                <Text style={styles.groupTitle} numberOfLines={2}>{group.title || 'Gruppe'}</Text>
                <Text style={styles.groupMeta}>{group.memberCount} von {GROUP_MAX_MEMBERS} Mitgliedern</Text>
              </View>
            </GlowCard>
            {!isOwner && group.description ? <Text style={styles.description}>{group.description}</Text> : null}

            <ErrorBanner message={error} onDismiss={() => setError(null)} />

            {isOwner ? (
              <View>
                <SectionHeader title="Gruppe bearbeiten" />
                <ListGroup seed={`${conversationId}-edit`}>
                  <View style={styles.field}>
                    <Text style={styles.fieldLabel}>Name</Text>
                    <View style={styles.fieldRow}>
                      <TextInput
                        value={title}
                        onChangeText={setTitle}
                        maxLength={50}
                        style={styles.fieldInput}
                        placeholderTextColor={COLORS.textFaint}
                        accessibilityLabel="Gruppenname"
                      />
                      {title.trim() && title.trim() !== group.title ? (
                        <GoldButton label="Speichern" size="sm" busy={busy === 'rename'} onPress={handleRename} />
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.field}>
                    <Text style={styles.fieldLabel}>Beschreibung</Text>
                    <View style={styles.fieldRow}>
                      <TextInput
                        value={description}
                        onChangeText={setDescription}
                        maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
                        multiline
                        placeholder="Worum geht es in der Gruppe?"
                        style={[styles.fieldInput, styles.descriptionInput]}
                        placeholderTextColor={COLORS.textFaint}
                        accessibilityLabel="Gruppenbeschreibung"
                      />
                      {description.trim() !== (group.description ?? '') ? (
                        <GoldButton label="Speichern" size="sm" busy={busy === 'description'} onPress={handleDescription} />
                      ) : null}
                    </View>
                  </View>
                </ListGroup>
              </View>
            ) : null}

            {linkedChallenge ? (
              <>
                <SectionHeader title="Challenge" />
                <ChallengeCard
                  variant={linkedChallenge.status === 'ended' ? 'done' : 'progress'}
                  challenge={linkedChallenge}
                  onPress={() => router.push(`/community/challenge/${linkedChallenge.id}`)}
                />
              </>
            ) : null}

            <SectionHeader title="Benachrichtigungen" />
            <SegmentedControl
              size="sm"
              value={group.notifyLevel}
              onChange={(key) => { if (key !== group.notifyLevel && busy !== 'mute') void handleNotifyLevel(key); }}
              segments={[
                { key: 'all', label: 'Alle' },
                { key: 'mentions', label: 'Erwähnungen', accessibilityLabel: 'Nur Erwähnungen und Antworten' },
                { key: 'off', label: 'Aus', accessibilityLabel: 'Stummschalten' },
              ]}
            />
            {group.notifyLevel === 'mentions' ? (
              <Text style={styles.notifyHint}>Du bekommst nur Mitteilungen, wenn dich jemand mit @Name erwähnt oder auf deine Nachricht antwortet.</Text>
            ) : null}

            <SectionHeader title="Mitglieder" count={group.memberCount} />
            <ListGroup seed={`${conversationId}-members`}>
              {group.members.map((member) => {
                const isSelf = member.id === currentUserId;
                return (
                  <ListRow
                    key={member.id}
                    left={<View style={styles.memberAvatar}><RingedAvatar uri={member.avatarUrl} username={member.username} size={s(38)} /></View>}
                    label={member.username}
                    subtitle={memberRoleLabel(member.role, isSelf, member.username)}
                    onPress={isSelf ? undefined : () => router.push(`/user/${member.id}`)}
                    chevron={false}
                    right={isOwner && !isSelf ? (
                      <Pressable
                        onPress={() => Alert.alert(`@${member.username}`, undefined, [
                          member.role === 'admin'
                            ? { text: 'Admin-Rolle entfernen', onPress: () => { void handleRole(member, 'member'); } }
                            : { text: 'Zum Admin machen', onPress: () => { void handleRole(member, 'admin'); } },
                          { text: 'Aus der Gruppe entfernen', style: 'destructive', onPress: () => handleRemove(member) },
                          { text: 'Abbrechen', style: 'cancel' },
                        ])}
                        disabled={Boolean(busy)}
                        hitSlop={s(8)}
                        style={({ pressed }) => [styles.memberMenu, pressed && styles.memberMenuPressed]}
                        accessibilityRole="button"
                        accessibilityLabel={`Optionen für @${member.username}`}
                      >
                        <Ionicons name="ellipsis-horizontal" size={s(20)} color={COLORS.gold} />
                      </Pressable>
                    ) : null}
                  />
                );
              })}
              {isOwner && freeSlots > 0 && !adding ? (
                <ListRow key="add" icon="person-add-outline" label="Mitglieder hinzufügen" onPress={openAdd} />
              ) : null}
            </ListGroup>

            {adding ? (
              <GlowCard seed={`${conversationId}-add`} variant="plain" style={styles.addCard} contentStyle={styles.addContent}>
                {friends ? (
                  <FriendPicker
                    friends={friends}
                    selectedIds={selected}
                    onToggle={toggleSelected}
                    max={freeSlots}
                    excludeIds={memberIds}
                  />
                ) : (
                  <ToolStateCard loading title="Freunde werden geladen" />
                )}
                <View style={styles.addActions}>
                  <GoldButton label="Abbrechen" size="sm" variant="outline" onPress={() => setAdding(false)} />
                  <GoldButton
                    label={selected.size ? `Hinzufügen (${selected.size})` : 'Hinzufügen'}
                    size="sm"
                    disabled={!selected.size}
                    busy={busy === 'add'}
                    onPress={handleAdd}
                  />
                </View>
              </GlowCard>
            ) : null}

            <ListGroup seed={`${conversationId}-danger`} style={styles.danger}>
              <ListRow
                key="leave"
                icon="exit-outline"
                label={busy === 'leave' ? 'Wird verlassen …' : 'Gruppe verlassen'}
                destructive
                busy={busy === 'leave'}
                onPress={handleLeave}
              />
              <ListRow
                key="report"
                icon="flag-outline"
                label="Gruppe melden"
                destructive
                onPress={() => setReportTarget({ type: 'conversation', id: conversationId })}
              />
            </ListGroup>
          </View>
        ) : null}
      </ScrollView>
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: s(16),
    paddingBottom: sv(48),
  },
  hero: {
    marginBottom: sv(10),
  },
  heroContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(16),
    paddingVertical: sv(16),
  },
  heroDivider: {
    width: 1,
    alignSelf: 'stretch',
    marginHorizontal: s(16),
    backgroundColor: 'rgba(231,201,138,0.3)',
  },
  heroText: {
    flex: 1,
  },
  groupTitle: {
    color: COLORS.white,
    fontSize: sf(22),
    fontWeight: '700',
  },
  groupMeta: {
    color: '#BDB6C2',
    fontSize: sf(15),
    marginTop: sv(4),
  },
  avatarBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: s(26),
    height: s(26),
    borderRadius: s(13),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.gold,
    borderWidth: 2,
    borderColor: COLORS.background,
  },
  notifyHint: {
    color: COLORS.textDim,
    fontSize: sf(13),
    lineHeight: sf(18),
    marginTop: sv(8),
    paddingHorizontal: s(4),
  },
  memberMenu: {
    width: s(36),
    height: s(36),
    borderRadius: s(18),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.4)',
  },
  memberMenuPressed: {
    backgroundColor: 'rgba(231,201,138,0.12)',
  },
  description: {
    color: '#D9D2DE',
    fontSize: sf(15),
    lineHeight: sf(21),
    marginTop: sv(4),
    marginBottom: sv(6),
    marginHorizontal: s(4),
  },
  field: {
    paddingHorizontal: s(16),
    paddingVertical: sv(12),
  },
  fieldLabel: {
    color: '#A39CA8',
    fontSize: sf(13),
    marginBottom: sv(4),
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  fieldInput: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(17),
    paddingVertical: sv(4),
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  descriptionInput: {
    minHeight: sv(48),
    textAlignVertical: 'top',
  },
  memberAvatar: {
    marginRight: s(12),
  },
  addCard: {
    marginBottom: sv(16),
  },
  addContent: {
    padding: s(14),
  },
  addActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: s(10),
    marginTop: sv(10),
  },
  danger: {
    marginTop: sv(10),
  },
});
