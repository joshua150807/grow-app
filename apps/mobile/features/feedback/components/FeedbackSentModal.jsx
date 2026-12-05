import { useEffect } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../components/ui/PressableScale';
import { COLORS } from '../../../constants/colors';
import { GROW_POINTS_ICON } from '../../../constants/toolAssets';
import { s, sv, sf } from '../../../constants/layout';
import { triggerHaptic } from '../../../lib/haptics';

const GOLD = COLORS.toolsGold ?? COLORS.gold;

// Erfolgs-Popup nach dem Senden von Feedback im Grow-Look (statt grauem System-Alert).
export default function FeedbackSentModal({ visible, pointsAwarded, onClose }) {
  useEffect(() => {
    if (visible) {
      void triggerHaptic('success');
    }
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Schließen" />

        <View style={styles.card}>
          <View style={styles.glow} />

          <View style={styles.iconRing}>
            <View style={styles.iconCircle}>
              <Ionicons name="checkmark" size={s(34)} color={COLORS.black} />
            </View>
          </View>

          <Text style={styles.kicker}>FEEDBACK GESENDET</Text>
          <Text style={styles.title}>Danke, dass du Grow besser machst!</Text>
          <Text style={styles.text}>
            Wir lesen jedes Feedback persönlich und nutzen es, um Grow weiterzuentwickeln.
          </Text>

          {pointsAwarded ? (
            <View style={styles.pointsBadge}>
              <Image source={GROW_POINTS_ICON} style={styles.coin} resizeMode="contain" />
              <Text style={styles.pointsText}>+5 Grow Points erhalten</Text>
            </View>
          ) : null}

          <View style={styles.buttonWrap}>
            <PressableScale onPress={onClose} style={styles.button} activeScale={0.97} haptic="light">
              <Text style={styles.buttonText}>Weiter</Text>
            </PressableScale>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(28),
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  card: {
    width: '100%',
    maxWidth: s(360),
    overflow: 'hidden',
    alignItems: 'center',
    paddingTop: sv(30),
    paddingBottom: sv(22),
    paddingHorizontal: s(22),
    borderRadius: s(28),
    backgroundColor: COLORS.toolsCard ?? COLORS.darkCard,
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.32)',
  },
  glow: {
    position: 'absolute',
    top: -s(150),
    width: s(260),
    height: s(260),
    borderRadius: s(130),
    backgroundColor: 'rgba(231,201,138,0.06)',
  },
  iconRing: {
    width: s(84),
    height: s(84),
    borderRadius: s(42),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.38)',
    marginBottom: sv(18),
  },
  iconCircle: {
    width: s(60),
    height: s(60),
    borderRadius: s(30),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD,
  },
  kicker: {
    color: GOLD,
    fontSize: sf(11.5),
    fontWeight: '900',
    letterSpacing: 1.8,
    marginBottom: sv(8),
  },
  title: {
    color: COLORS.toolsText ?? COLORS.textPrimary,
    fontSize: sf(21),
    lineHeight: sf(27),
    fontWeight: '900',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  text: {
    color: COLORS.toolsTextMuted ?? COLORS.textMuted,
    fontSize: sf(13.5),
    lineHeight: sf(20),
    textAlign: 'center',
    marginTop: sv(10),
  },
  pointsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    paddingHorizontal: s(14),
    paddingVertical: sv(9),
    borderRadius: 999,
    backgroundColor: 'rgba(231,201,138,0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(231,201,138,0.4)',
    marginTop: sv(18),
  },
  coin: {
    width: s(22),
    height: s(22),
  },
  pointsText: {
    color: COLORS.toolsText ?? COLORS.textPrimary,
    fontSize: sf(13.5),
    fontWeight: '900',
  },
  buttonWrap: {
    alignSelf: 'stretch',
    marginTop: sv(24),
  },
  button: {
    height: sv(52),
    borderRadius: s(18),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD,
  },
  buttonText: {
    color: COLORS.black,
    fontSize: sf(15),
    fontWeight: '900',
  },
});
