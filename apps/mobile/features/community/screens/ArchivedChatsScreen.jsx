import { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { s, sv, sf } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import ChatListItems from '../components/ChatListItems';
import ErrorBanner from '../components/ErrorBanner';
import TitleBar from '../components/ui/TitleBar';
import { useConversations } from '../hooks/useConversations';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { communityStyles } from '../styles/communityStyles';

/** B3: archived chats. New messages keep them here and send no push. */
export default function ArchivedChatsScreen() {
  const currentUserId = useCurrentUserId();
  const chats = useConversations({ view: 'archived' });
  const showLoading = useDelayedLoading(chats.loading && !chats.loaded);

  useFocusEffect(
    useCallback(() => {
      void chats.reload({ silent: chats.loaded });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <TitleBar title="Archivierte Chats" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={communityStyles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.hint}>
          Archivierte Chats bleiben hier, auch wenn neue Nachrichten kommen. Dafür bekommst du keine Mitteilung. Nach links wischen oder gedrückt halten holt sie zurück.
        </Text>
        <ErrorBanner message={chats.error} onDismiss={() => chats.setError(null)} />
        {showLoading ? (
          <ToolStateCard loading title="Chats werden geladen" />
        ) : chats.loaded && chats.conversations.length === 0 ? (
          <ToolStateCard
            icon="archive-outline"
            title="Keine archivierten Chats"
            subtitle="Wisch einen Chat in der Liste nach links, um ihn zu archivieren."
          />
        ) : (
          <ChatListItems conversations={chats.conversations} chats={chats} currentUserId={currentUserId} />
        )}
        {chats.hasMore ? (
          <Pressable onPress={chats.loadMore} style={communityStyles.linkRow} accessibilityRole="button">
            <Text style={communityStyles.linkText}>{chats.loadingMore ? 'Lädt …' : 'Ältere Chats laden'}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hint: {
    color: '#BDB6C2',
    fontSize: sf(14),
    lineHeight: sf(20),
    textAlign: 'center',
    marginBottom: sv(16),
    paddingHorizontal: s(8),
  },
});
