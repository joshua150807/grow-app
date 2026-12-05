import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import AppButton from '../../../components/ui/AppButton';
import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import CommunityTopBar from '../components/CommunityTopBar';
import ErrorBanner from '../components/ErrorBanner';
import FriendPicker from '../components/FriendPicker';
import { useFriendList } from '../hooks/useFriendList';
import { useMountedRef } from '../hooks/useMountedRef';
import { createGroup } from '../services/conversationApi';
import { emitInboxChanged } from '../services/inboxStore';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { communityStyles as styles } from '../styles/communityStyles';

const MAX_INVITEES = 19;

export default function GroupCreateScreen() {
  const mountedRef = useMountedRef();
  const { friends, loading, error: loadError, reload } = useFriendList();
  const [title, setTitle] = useState('');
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

  const canCreate = title.trim().length > 0 && selected.size > 0 && !creating;

  const handleCreate = useCallback(async () => {
    if (!canCreate) return;
    setCreating(true);
    setError(null);
    try {
      const conversation = await createGroup({ title: title.trim(), memberIds: [...selected] });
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
  }, [canCreate, mountedRef, selected, title]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Community" onBack={() => router.back()} />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <Text style={styles.title}>NEUE GRUPPE</Text>
            <Text style={styles.subtitle}>Bis zu 20 Personen. Du kannst nur Freunde hinzufügen.</Text>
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
