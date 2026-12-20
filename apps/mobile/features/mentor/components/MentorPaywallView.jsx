import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppButton from '../../../components/ui/AppButton';
import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import { mentorStyles as styles } from '../styles/mentorStyles';

const POINTS = [
  {
    icon: 'chatbubbles-outline',
    text: 'Ein persönlicher Coach für Training, Gewohnheiten, Ziele, Fokus und Business.',
  },
  {
    icon: 'bulb-outline',
    text: 'Er merkt sich, woran du arbeitest, und kennt deine Gewohnheiten, Ziele und Trainingspläne.',
  },
  {
    icon: 'checkmark-done-outline',
    text: 'Er schlägt dir konkrete Änderungen vor. Umgesetzt wird nur, was du bestätigst.',
  },
];

/** Shown instead of the mentor when the user has no Grow Premium. */
export default function MentorPaywallView({ onOpenPremium }) {
  return (
    <ScrollView contentContainerStyle={styles.consentScroll} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>KI MENTOR</Text>
        <Text style={styles.heroSubtitle}>Der KI Mentor ist Teil von Grow Premium.</Text>
      </View>

      <View style={styles.consentCard}>
        {POINTS.map((point) => (
          <View key={point.icon} style={styles.consentPoint}>
            <Ionicons name={point.icon} size={s(18)} color={COLORS.gold} />
            <Text style={styles.consentPointText}>{point.text}</Text>
          </View>
        ))}
      </View>

      <AppButton
        title="Grow Premium ansehen"
        onPress={onOpenPremium}
        haptic="light"
        style={styles.primaryButton}
      />
    </ScrollView>
  );
}
