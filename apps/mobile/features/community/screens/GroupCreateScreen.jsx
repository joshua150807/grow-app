import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import AppButton from '../../../components/ui/AppButton';
import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import CommunityTopBar from '../components/CommunityTopBar';
import ErrorBanner from '../components/ErrorBanner';
import FriendPicker from '../components/FriendPicker';
import GroupAvatar from '../components/GroupAvatar';
import { useFriendList } from '../hooks/useFriendList';
import { useMountedRef } from '../hooks/useMountedRef';
import { createGroup, updateGroup } from '../services/conversationApi';
import { pickGroupImage, uploadGroupAvatar } from '../services/groupAvatarUpload';
import { emitInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { communityStyles as styles } from '../styles/communityStyles';

const MAX_INVITEES = 19;
const DESCRIPTION_MAX_LENGTH = 300;

export default function GroupCreateScreen() {
  const mountedRef = useMountedRef();
  const { friends, loading, error: loadError, reload } = useFriendList();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const toggle = useCallback((id) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_INVITEES) next.add(id);
      return next;
    });
  }, []);

  const chooseImage = useCallback(async () => {
    try {
      const picked = await pickGroupImage();
      if (picked && mountedRef.current) setImage(picked);
    } catch {
      setError('Bild konnte nicht geöffnet werden.');
    }
  }, [mountedRef]);

  const handleImagePress = useCallback(() => {
    if (!image) {
      void chooseImage();
      return;
    }
    Alert.alert('Gruppenbild', undefined, [
      { text: 'Anderes Bild', onPress: () => { void chooseImage(); } },
      { text: 'Entfernen', style: 'destructive', onPress: () => setImage(null) },
      { text: 'Abbrechen', style: 'cancel' },
    ]);
  }, [chooseImage, image]);

  const canCreate = title.trim().length > 0 && selected.size > 0 && !creating;

  const handleCreate = useCallback(async () => {
    if (!canCreate) return;
    setCreating(true);
    setError(null);
    try {
      const conversation = await createGroup({ title: title.trim(), memberIds: [...selected] });
      // Picture and description are set right after creating; the group exists either way,
      // so a failure here only shows a hint (both can be set again in the group settings).
      const extras = [];
      if (description.trim()) extras.push(updateGroup(conversation.id, { description: description.trim() }));
      if (image) extras.push(uploadGroupAvatar(conversation.id, image));
      const results = await Promise.allSettled(extras);
      if (results.some((result) => result.status === 'rejected')) {
        Alert.alert('Gruppe erstellt', 'Bild oder Beschreibung konnten nicht gespeichert werden. Du kannst sie in den Gruppeneinstellungen erneut festlegen.');
      }
      emitInboxChanged();
      if (mountedRef.current) {
        // The chat lives in the root stack, this screen in the community tab stack. A replace
        // from here swapped out the whole tab navigator, so "Zurück" in the new chat had
        // nowhere to go. Close the form first, then open the chat on top of the community tab.
        if (router.canGoBack()) router.back();
        router.push(`/chat/${conversation.id}`);
      }
    } catch (err) {
      if (mountedRef.current) setError(getCommunityErrorMessage(err, 'Gruppe konnte nicht erstellt werden.'));
    } finally {
      if (mountedRef.current) setCreating(false);
    }
  }, [canCreate, description, image, mountedRef, selected, title]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Community" onBack={() => router.back()} />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <Text style={styles.title}>NEUE GRUPPE</Text>
            <Text style={styles.subtitle}>Bis zu 20 Personen. Du kannst nur Freunde hinzufügen.</Text>
          </View>

          <View style={local.avatarWrap}>
            <Pressable onPress={handleImagePress} accessibilityRole="button" accessibilityLabel="Gruppenbild auswählen">
              <GroupAvatar uri={image?.uri} title={title} size={s(84)} />
              <View style={local.avatarBadge}>
                <Ionicons name="camera" size={s(13)} color={COLORS.background} />
              </View>
            </Pressable>
            <Text style={local.avatarHint}>{image ? 'Gruppenbild ändern' : 'Gruppenbild hinzufügen (optional)'}</Text>
          </View>

          <Text style={styles.sectionTitle}>NAME</Text>
          <View style={styles.inputWrap}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="z. B. Morning Crew"
              placeholderTextColor={COLORS.textFaint}
              maxLength={50}
              style={styles.input}
              accessibilityLabel="Gruppenname"
            />
          </View>

          <Text style={styles.sectionTitle}>BESCHREIBUNG</Text>
          <View style={styles.inputWrap}>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Worum geht es in der Gruppe? (optional)"
              placeholderTextColor={COLORS.textFaint}
              maxLength={DESCRIPTION_MAX_LENGTH}
              multiline
              style={[styles.input, local.descriptionInput]}
              accessibilityLabel="Gruppenbeschreibung"
            />
          </View>

          <ErrorBanner message={error} onDismiss={() => setError(null)} />

          <Text style={styles.sectionTitle}>MITGLIEDER</Text>
          {loading ? (
            <ToolStateCard loading title="Freunde werden geladen" />
          ) : loadError ? (
            <ToolStateCard tone="error" icon="alert-circle-outline" title={loadError} actionLabel="Erneut versuchen" onAction={reload} />
          ) : (
            <FriendPicker friends={friends} selectedIds={selected} onToggle={toggle} max={MAX_INVITEES} />
          )}

          <AppButton
            title={creating ? 'Wird erstellt …' : 'Gruppe erstellen'}
            onPress={handleCreate}
            disabled={!canCreate}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  avatarWrap: {
    alignItems: 'center',
    marginBottom: sv(8),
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
  avatarHint: {
    color: COLORS.textDim,
    fontSize: sf(12),
    marginTop: sv(8),
  },
  descriptionInput: {
    minHeight: sv(60),
    textAlignVertical: 'top',
  },
});
