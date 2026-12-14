import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { styles } from '../styles/leitfragenStyles';
import GoldButton from './GoldButton';

const INFO_POINTS = [
  {
    icon: 'create-outline',
    text: 'Nach allen Leitfragen schreibst du einen Brief an dein zukünftiges Ich: über deine Ziele, Träume und das, was dich gerade bewegt.',
  },
  {
    icon: 'calendar-outline',
    text: 'Du wählst, wann er ankommt: in 3, 6 oder 12 Monaten oder an einem eigenen Datum.',
  },
  {
    icon: 'lock-closed-outline',
    text: 'Danach ist er versiegelt. Bis zum Ankunftstag kann ihn niemand lesen, auch du nicht.',
  },
  {
    icon: 'mail-unread-outline',
    text: 'Am Ankunftstag bekommst du um 9:00 Uhr eine Mitteilung und kannst ihn öffnen. Löschen geht jederzeit.',
  },
];

// Kleines „i“ neben „Brief an dich“: erklärt in einem Fenster, was der Brief ist.
export default function LetterInfoButton({ style }) {
  const [visible, setVisible] = useState(false);

  return (
    <>
      <PressableScale
        onPress={() => setVisible(true)}
        hitSlop={s(10)}
        activeScale={0.9}
        style={style}
        accessibilityRole="button"
        accessibilityLabel="Was ist der Brief an dich?"
      >
        <Ionicons name="information-circle-outline" size={s(20)} color={COLORS.softGold} />
      </PressableScale>

      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <Pressable style={styles.infoBackdrop} onPress={() => setVisible(false)} accessibilityLabel="Schließen">
          <Pressable style={[styles.goldCard, styles.infoCard]}>
            <Text style={styles.infoTitle}>Was ist der Brief an dich?</Text>
            <View style={styles.divider} />
            {INFO_POINTS.map(point => (
              <View key={point.icon} style={styles.infoRow}>
                <Ionicons name={point.icon} size={s(20)} color={COLORS.warmGold} />
                <Text style={styles.infoText}>{point.text}</Text>
              </View>
            ))}
            <View style={styles.infoButton}>
              <GoldButton label="Verstanden" onPress={() => setVisible(false)} showChevron={false} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
