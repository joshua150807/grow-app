import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

import AppButton from '../../../components/ui/AppButton';
import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import CommunityTopBar from '../components/CommunityTopBar';
import ErrorBanner from '../components/ErrorBanner';
import GroupAvatar from '../components/GroupAvatar';
import FriendPicker from '../components/FriendPicker';
import PillButton from '../components/PillButton';
import ReportSheet from '../components/ReportSheet';
import UserRow from '../components/UserRow';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useMountedRef } from '../hooks/useMountedRef';
import { getFriends } from '../services/communityApi';
import {
  addGroupMembers,
  deleteGroupAvatar,
  getConversation,
  leaveConversation,
  removeGroupMember,
  renameGroup,
  setConversationMute,
  updateGroup,
} from '../services/conversationApi';
import { pickGroupImage, uploadGroupAvatar } from '../services/groupAvatarUpload';
import { emitInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { closeLeftGroupScreens } from '../utils/groupNavigation';
import { communityStyles } from '../styles/communityStyles';

const GROUP_MAX_MEMBERS = 20;
export const GROUP_DESCRIPTION_MAX_LENGTH = 300;

export default function GroupSettingsScreen() {
  const { conversationId: rawId } = useLocalSearchParams();
  const conversationId = Array.isArray(rawId) ? rawId[0] : rawId;
  const currentUserId = useCurrentUserId();
  const mountedRef = useMountedRef();
  const navigation = useNavigation();
  const [group, setGroup] = useState(null);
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

  const handleMute = useCallback(async (value) => {
    const result = await run('mute', () => setConversationMute(conversationId, value ? 'forever' : null), 'Einstellung konnte nicht gespeichert werden.');
    if (result && mountedRef.current) setGroup((current) => ({ ...current, muted: value }));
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
      <CommunityTopBar backLabel="Chat" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={communityStyles.contentNoTabBar} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!group && loadError ? (
          <ToolStateCard tone="error" icon="people-outline" title="Gruppe nicht verfügbar" subtitle={loadError} actionLabel="Erneut versuchen" onAction={load} />
        ) : null}
        {!group && !loadError ? <ToolStateCard loading title="Gruppe wird geladen" /> : null}

        {group ? (
          <View>
            <View style={[communityStyles.header, styles.groupHeader]}>
              <Pressable
                onPress={isOwner ? handleAvatarPress : undefined}
                disabled={!isOwner && !group.groupAvatarUrl}
                accessibilityRole={isOwner ? 'button' : 'image'}
                accessibilityLabel={isOwner ? 'Gruppenbild ändern' : 'Gruppenbild'}
              >
                <GroupAvatar
                  uri={group.groupAvatarUrl}
                  title={group.title || 'Gruppe'}
                  size={s(84)}
                  preview
                  onPress={isOwner ? handleAvatarPress : undefined}
                />
                {isOwner ? (
                  <View style={styles.avatarBadge}>
                    <Ionicons name={busy === 'avatar' ? 'hourglass-outline' : 'camera'} size={s(13)} color={COLORS.background} />
                  </View>
                ) : null}
              </Pressable>
              <Text style={[communityStyles.title, styles.groupTitle]} numberOfLines={2}>{group.title || 'Gruppe'}</Text>
              <Text style={communityStyles.subtitle}>{group.memberCount} von {GROUP_MAX_MEMBERS} Mitgliedern</Text>
              {!isOwner && group.description ? <Text style={styles.description}>{group.description}</Text> : null}
            </View>

            <ErrorBanner message={error} onDismiss={() => setError(null)} />

            {isOwner ? (
              <View>
                <Text style={communityStyles.sectionTitle}>NAME</Text>
                <View style={communityStyles.inputWrap}>
                  <TextInput
                    value={title}
                    onChangeText={setTitle}
                    maxLength={50}
                    style={communityStyles.input}
                    placeholderTextColor={COLORS.textFaint}
                    accessibilityLabel="Gruppenname"
                  />
                  {title.trim() && title.trim() !== group.title ? (
                    <PillButton label="Speichern" busy={busy === 'rename'} onPress={handleRename} />
                  ) : null}
                </View>

                <Text style={communityStyles.sectionTitle}>BESCHREIBUNG</Text>
                <View style={communityStyles.inputWrap}>
                  <TextInput
                    value={description}
                    onChangeText={setDescription}
                    maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
                    multiline
                    placeholder="Worum geht es in der Gruppe?"
                    style={[communityStyles.input, styles.descriptionInput]}
                    placeholderTextColor={COLORS.textFaint}
                    accessibilityLabel="Gruppenbeschreibung"
                  />
                  {description.trim() !== (group.description ?? '') ? (
                    <PillButton label="Speichern" busy={busy === 'description'} onPress={handleDescription} />
                  ) : null}
                </View>
              </View>
            ) : null}

            <View style={[communityStyles.card, styles.switchRow]}>
              <Ionicons name="notifications-off-outline" size={s(18)} color={COLORS.textSecondary} />
              <Text style={styles.switchLabel}>Stummschalten</Text>
              <Switch
                value={group.muted}
                onValueChange={handleMute}
                disabled={busy === 'mute'}
                trackColor={{ false: COLORS.borderMid, true: COLORS.mutedGold }}
                thumbColor={group.muted ? COLORS.gold : COLORS.textSecondary}
              />
            </View>

            <Text style={communityStyles.sectionTitle}>MITGLIEDER</Text>
            {group.members.map((member) => {
              const isSelf = member.id === currentUserId;
              return (
                <UserRow
                  key={member.id}
                  user={member}
                  subtitle={member.role === 'owner' ? 'Admin' : isSelf ? 'Du' : null}
                  onPress={isSelf ? undefined : () => router.push(`/user/${member.id}`)}
                  right={isOwner && !isSelf ? (
                    <PillButton
                      label="Entfernen"
                      variant="secondary"
                      busy={busy === `remove:${member.id}`}
                      onPress={() => handleRemove(member)}
                    />
                  ) : null}
                />
              );
            })}

            {isOwner && freeSlots > 0 && !adding ? (
              <Pressable onPress={openAdd} style={communityStyles.linkRow} accessibilityRole="button">
                <Ionicons name="person-add-outline" size={s(16)} color={COLORS.gold} />
                <Text style={[communityStyles.linkText, styles.addText]}>Mitglieder hinzufügen</Text>
              </Pressable>
            ) : null}

            {adding ? (
              <View style={communityStyles.card}>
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
                  <PillButton label="Abbrechen" variant="secondary" onPress={() => setAdding(false)} />
                  <PillButton
                    label={selected.size ? `Hinzufügen (${selected.size})` : 'Hinzufügen'}
                    icon="checkmark"
                    disabled={!selected.size}
                    busy={busy === 'add'}
                    onPress={handleAdd}
                  />
                </View>
              </View>
            ) : null}

            <Pressable
              onPress={() => setReportTarget({ type: 'conversation', id: conversationId })}
              style={communityStyles.linkRow}
              accessibilityRole="button"
            >
              <Ionicons name="flag-outline" size={s(15)} color={COLORS.errorLight} />
              <Text style={[communityStyles.linkText, styles.reportText]}>Gruppe melden</Text>
            </Pressable>

            <AppButton
              title={busy === 'leave' ? 'Wird verlassen …' : 'Gruppe verlassen'}
              onPress={handleLeave}
              disabled={busy === 'leave'}
              style={styles.leaveButton}
              textStyle={styles.leaveText}
            />
          </View>
        ) : null}
      </ScrollView>
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  groupHeader: {
    alignItems: 'center',
  },
  groupTitle: {
    marginTop: sv(12),
    textAlign: 'center',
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
  description: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    lineHeight: sf(20),
    marginTop: sv(10),
    textAlign: 'center',
  },
  descriptionInput: {
    minHeight: sv(60),
    textAlignVertical: 'top',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  switchLabel: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: sf(15),
    fontWeight: '600',
    marginLeft: s(10),
  },
  addText: {
    color: COLORS.gold,
  },
  addActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: sv(8),
  },
  reportText: {
    color: COLORS.errorLight,
  },
  leaveButton: {
    marginTop: sv(24),
    borderColor: 'rgba(255,122,122,0.35)',
  },
  leaveText: {
    color: COLORS.errorLight,
  },
});
