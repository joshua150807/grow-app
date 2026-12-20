import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { useDelayedLoading } from '../../../hooks/useDelayedLoading';
import { RingedAvatar } from '../components/ConversationRow';
import ErrorBanner from '../components/ErrorBanner';
import GlowCard from '../components/ui/GlowCard';
import TitleBar from '../components/ui/TitleBar';
import { useMountedRef } from '../hooks/useMountedRef';
import { getMutualFriends } from '../services/communityApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { formatMutualCount } from '../utils/peopleSuggestions';
import { communityStyles } from '../styles/communityStyles';

/** B9: "Gemeinsame Freunde" with one person (only people both of you are friends with). */
export default function MutualFriendsScreen() {
  const { userId, username } = useLocalSearchParams();
  const targetId = Array.isArray(userId) ? userId[0] : userId;
  const targetName = Array.isArray(username) ? username[0] : username;
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const [data, setData] = useState({ count: 0, users: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const showLoading = useDelayedLoading(loading);

  const load = useCallback(async () => {
    if (!targetId) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const next = await getMutualFriends(targetId);
      if (mountedRef.current && requestId === requestIdRef.current) setData(next);
    } catch (err) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setError(getCommunityErrorMessage(err, 'Gemeinsame Freunde konnten nicht geladen werden.'));
      }
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) setLoading(false);
    }
  }, [mountedRef, targetId]);

  useEffect(() => {
    void load();
  }, [load]);

  const hidden = data.count - data.users.length;

  return (
    <SafeAreaView style={communityStyles.screen} edges={['top']}>
      <TitleBar title="Gemeinsam" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!loading && data.count > 0 ? (
          <Text style={styles.intro}>
            {formatMutualCount(data.count)}{targetName ? ` mit @${targetName}` : ''}
          </Text>
        ) : null}
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {showLoading ? <ToolStateCard loading title="Wird geladen" /> : null}
        {!loading && !error && data.users.length === 0 ? (
          <ToolStateCard icon="people-outline" title="Keine gemeinsamen Freunde" />
        ) : null}
        {data.users.map((user) => (
          <GlowCard
            key={user.id}
            seed={user.id}
            variant="plain"
            onPress={() => router.push(`/user/${user.id}`)}
            style={styles.rowCard}
            contentStyle={styles.rowContent}
            accessibilityLabel={`Profil von ${user.username}`}
          >
            <RingedAvatar uri={user.avatarUrl} username={user.username} size={s(48)} />
            <View style={styles.rowText}>
              <Text style={styles.rowTitle} numberOfLines={1}>{user.username}</Text>
              <Text style={styles.rowSubtitle} numberOfLines={1}>@{user.username}</Text>
            </View>
            <Ionicons name="chevron-forward" size={s(20)} color="#A39CA8" />
          </GlowCard>
        ))}
        {!loading && hidden > 0 ? <Text style={styles.intro}>und {hidden} weitere</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: s(16), paddingBottom: sv(48) },
  intro: { color: '#BDB6C2', fontSize: sf(14), marginBottom: sv(12), marginLeft: s(4) },
  rowCard: { marginBottom: sv(12) },
  rowContent: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(14), paddingVertical: sv(12) },
  rowText: { flex: 1, marginLeft: s(14) },
  rowTitle: { color: COLORS.white, fontSize: sf(18), fontWeight: '700' },
  rowSubtitle: { color: '#BDB6C2', fontSize: sf(14), marginTop: sv(2) },
});
