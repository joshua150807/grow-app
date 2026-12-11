import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';

function Tile({ icon, badge, label, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.tileIcon}>
        {badge ? <Text style={styles.badge}>{badge}</Text> : <Ionicons name={icon} size={s(26)} color={COLORS.gold} />}
      </View>
      <Text style={styles.tileLabel}>{label}</Text>
    </Pressable>
  );
}

/**
 * B4: the "+" menu next to the message field: Kamera and Fotos. Later entries (for example
 * "Später senden") are added as further tiles. B6: "GIF" when GIFs are set up (`showGif`).
 */
export default function AttachMenu({ visible, onClose, onPick, showGif = false }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  const choose = (source) => () => {
    onClose?.();
    onPick?.(source);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Schließen">
        <Pressable style={[styles.card, { marginBottom: insets.bottom + sv(76) }]} onPress={() => {}}>
          <Tile icon="camera-outline" label="Kamera" onPress={choose('camera')} />
          <Tile icon="images-outline" label="Fotos" onPress={choose('library')} />
          {showGif ? <Tile badge="GIF" label="GIF" onPress={choose('gif')} /> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(4,2,6,0.55)',
  },
  card: {
    flexDirection: 'row',
    marginHorizontal: s(14),
    paddingVertical: sv(16),
    paddingHorizontal: s(10),
    borderRadius: s(22),
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.35)',
    backgroundColor: '#1A1220',
  },
  tile: {
    alignItems: 'center',
    width: s(88),
    paddingVertical: sv(4),
    borderRadius: s(16),
  },
  tileIcon: {
    width: s(56),
    height: s(56),
    borderRadius: s(28),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(231,201,138,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.4)',
  },
  badge: {
    color: COLORS.gold,
    fontSize: sf(15),
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  tileLabel: {
    color: '#EDE7F0',
    fontSize: sf(14),
    fontWeight: '600',
    marginTop: sv(8),
  },
  pressed: { opacity: 0.7 },
});
