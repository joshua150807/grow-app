import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf } from '../../../constants/layout';
import { GROW_POINTS_ICON } from '../../../constants/toolAssets';
import { useProfile } from '../../profile/hooks/useProfile';
import { announceRecentGrowPointsAward } from '../services/growPoints';
import { subscribeGrowPointsEvents } from '../services/growPointsEvents';

const VISIBLE_MS = 2_400;
const HINT_VISIBLE_MS = 3_600;

// Globale, nicht blockierende Anzeige „+N Grow Points“ bzw. ein kurzer Hinweis, warum es keine gab.
// Lädt nach jeder Vergabe den Kontostand im Profil neu.
export default function GrowPointsToast() {
  const insets = useSafeAreaInsets();
  const { reloadProfile } = useProfile();
  const reloadRef = useRef(reloadProfile);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    reloadRef.current = reloadProfile;
  }, [reloadProfile]);

  useEffect(() => subscribeGrowPointsEvents((event) => {
    if (event.check) {
      // Das Ergebnis kommt als eigenes Ereignis mit points zurück (oder gar nicht).
      announceRecentGrowPointsAward(event.check).catch(() => {});
      return;
    }
    reloadRef.current?.()?.catch?.(() => {});
    if (event.silent) return;
    if (Number(event.points) > 0) {
      setToast({ kind: 'points', points: Number(event.points), label: event.label ?? null, at: Date.now() });
    } else if (event.hint) {
      setToast({ kind: 'hint', hint: event.hint, at: Date.now() });
    }
  }), []);

  useEffect(() => {
    if (!toast) return undefined;
    const timeoutId = setTimeout(() => setToast(null), toast.kind === 'hint' ? HINT_VISIBLE_MS : VISIBLE_MS);
    return () => clearTimeout(timeoutId);
  }, [toast]);

  if (!toast) return null;

  return (
    <View
      pointerEvents="none"
      style={[styles.wrapper, { top: insets.top + s(48) }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <View style={[styles.pill, toast.kind === 'hint' && styles.pillHint]}>
        {toast.kind === 'points' ? (
          <>
            <Image source={GROW_POINTS_ICON} style={styles.icon} resizeMode="contain" />
            <Text style={styles.points}>+{toast.points} Grow Points</Text>
            {toast.label ? <Text style={styles.label} numberOfLines={1}>· {toast.label}</Text> : null}
          </>
        ) : (
          <Text style={styles.hint} numberOfLines={2}>{toast.hint}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: s(16),
    right: s(16),
    alignItems: 'center',
    zIndex: 1000,
    elevation: 1000,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingHorizontal: s(14),
    paddingVertical: s(8),
    borderRadius: s(20),
    backgroundColor: 'rgba(12, 9, 16, 0.94)',
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
    maxWidth: '100%',
  },
  pillHint: {
    borderColor: COLORS.toolsCardBorder,
  },
  icon: {
    width: s(18),
    height: s(18),
  },
  points: {
    color: COLORS.gold,
    fontSize: sf(14),
    fontWeight: '700',
  },
  label: {
    color: COLORS.toolsTextMuted,
    fontSize: sf(13),
    flexShrink: 1,
  },
  hint: {
    color: COLORS.textSecondary,
    fontSize: sf(13),
    textAlign: 'center',
  },
});
