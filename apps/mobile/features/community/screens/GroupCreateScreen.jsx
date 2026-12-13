import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { RingedAvatar } from '../components/ConversationRow';
import ErrorBanner from '../components/ErrorBanner';
import FriendPicker from '../components/FriendPicker';
import GoldButton from '../components/ui/GoldButton';
import SectionHeader from '../components/ui/SectionHeader';
import TitleBar from '../components/ui/TitleBar';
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
      <TitleBar title="Neue Gruppe" onBack={() => router.back()} />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={local.intro}>Bis zu 20 Personen. Du kannst nur Freunde hinzufügen.</Text>

          <View style={local.avatarWrap}>
            <Pressable onPress={handleImagePress} accessibilityRole="button" accessibilityLabel="Gruppenbild auswählen">
              <RingedAvatar uri={image?.uri} group groupTitle={title} size={s(84)} />
              <View style={local.avatarBadge}>
                <Ionicons name="camera" size={s(13)} color={COLORS.background} />
              </View>
            </Pressable>
            <Text style={local.avatarHint}>{image ? 'Gruppenbild ändern' : 'Gruppenbild hinzufügen (optional)'}</Text>
          </View>

          <Text style={local.label}>Name</Text>
          <View style={local.inputWrap}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="z. B. Morning Crew"
              placeholderTextColor={COLORS.textFaint}
              maxLength={50}
              style={local.input}
              accessibilityLabel="Gruppenname"
            />
          </View>

          <Text style={local.label}>Beschreibung</Text>
          <View style={local.inputWrap}>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Worum geht es in der Gruppe? (optional)"
              placeholderTextColor={COLORS.textFaint}
              maxLength={DESCRIPTION_MAX_LENGTH}
              multiline
              style={[local.input, local.descriptionInput]}
              accessibilityLabel="Gruppenbeschreibung"
            />
          </View>

          <ErrorBanner message={error} onDismiss={() => setError(null)} />

          <SectionHeader title="Mitglieder" count={selected.size} />
          {loading ? (
            <ToolStateCard loading title="Freunde werden geladen" />
          ) : loadError ? (
            <ToolStateCard tone="error" icon="alert-circle-outline" title={loadError} actionLabel="Erneut versuchen" onAction={reload} />
          ) : (
            <FriendPicker friends={friends} selectedIds={selected} onToggle={toggle} max={MAX_INVITEES} />
          )}

          <GoldButton
            label={creating ? 'Wird erstellt …' : 'Gruppe erstellen'}
            onPress={handleCreate}
            disabled={!canCreate}
            busy={creating}
            style={local.create}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  intro: {
    color: '#BDB6C2',
    fontSize: sf(15),
    textAlign: 'center',
    marginBottom: sv(18),
  },
  label: {
    color: '#EDE7F0',
    fontSize: sf(15),
    fontWeight: '600',
    marginBottom: sv(6),
    marginLeft: s(4),
  },
  inputWrap: {
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.24)',
    backgroundColor: '#130E18',
    paddingHorizontal: s(16),
    marginBottom: sv(14),
  },
  input: {
    color: COLORS.white,
    fontSize: sf(17),
    paddingVertical: sv(12),
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  create: {
    marginTop: sv(20),
  },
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
    color: COLORS.gold,
    fontSize: sf(14),
    marginTop: sv(10),
  },
  descriptionInput: {
    minHeight: sv(60),
    textAlignVertical: 'top',
  },
});
