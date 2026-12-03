import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../constants/colors';
import { s, sf } from '../../constants/layout';
import { useIsOffline } from '../../lib/offline/useConnectivity';

// Globaler, nicht blockierender Offline-Hinweis über allen Screens.
export default function OfflineBanner() {
  const isOffline = useIsOffline();
  const insets = useSafeAreaInsets();

  if (!isOffline) return null;

  return (
    <View
      pointerEvents="none"
      style={[styles.wrapper, { top: insets.top + s(6) }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <View style={styles.pill}>
        <Ionicons name="cloud-offline-outline" size={sf(14)} color={COLORS.gold} />
        <Text style={styles.text} numberOfLines={1}>
          Offline · Zuletzt gespeicherter Stand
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
  text: {
    color: COLORS.textPrimary,
    fontSize: sf(12),
    fontWeight: '600',
  },
});
