import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../constants/colors';
import { s, sf } from '../../constants/layout';
import { subscribeOfflineWriteBlocked } from '../../lib/offline/connectivity';
import { useIsOffline } from '../../lib/offline/useConnectivity';

const WRITE_BLOCKED_VISIBLE_MS = 3_000;

// Globaler, nicht blockierender Offline-Hinweis über allen Screens.
// Wird offline eine Änderung abgelehnt, zeigt er das kurz an.
export default function OfflineBanner() {
  const isOffline = useIsOffline();
  const insets = useSafeAreaInsets();
  const [writeBlockedAt, setWriteBlockedAt] = useState(0);

  useEffect(() => subscribeOfflineWriteBlocked(() => setWriteBlockedAt(Date.now())), []);

  useEffect(() => {
    if (!writeBlockedAt) return undefined;
    const timeoutId = setTimeout(() => setWriteBlockedAt(0), WRITE_BLOCKED_VISIBLE_MS);
    return () => clearTimeout(timeoutId);
  }, [writeBlockedAt]);

  useEffect(() => {
    if (!isOffline) setWriteBlockedAt(0);
  }, [isOffline]);

  if (!isOffline) return null;

  const writeBlocked = writeBlockedAt > 0;

  return (
    <View
      pointerEvents="none"
      style={[styles.wrapper, { top: insets.top + s(6) }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <View style={[styles.pill, writeBlocked && styles.pillHighlighted]}>
        <Ionicons name="cloud-offline-outline" size={sf(14)} color={COLORS.gold} />
        <Text style={styles.text} numberOfLines={1}>
          {writeBlocked
            ? 'Offline · Änderungen gerade nicht möglich'
            : 'Offline · Zuletzt gespeicherter Stand'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 1000,
    elevation: 1000,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingHorizontal: s(12),
    paddingVertical: s(6),
    borderRadius: s(999),
    backgroundColor: 'rgba(13,9,19,0.94)',
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
  },
  pillHighlighted: {
    borderColor: COLORS.gold,
    backgroundColor: 'rgba(40,30,14,0.97)',
  },
  text: {
    color: COLORS.textPrimary,
    fontSize: sf(12),
    fontWeight: '600',
  },
});
