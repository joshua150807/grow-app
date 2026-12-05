import { ScrollView, StyleSheet, Text, View } from 'react-native';

import AppButton from '../../../components/ui/AppButton';
import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { communityStyles } from '../styles/communityStyles';
import ErrorBanner from './ErrorBanner';

const RULES = [
  'Sei respektvoll. Beleidigungen, Mobbing, Hass und Drohungen sind verboten.',
  'Keine sexuellen, gewaltverherrlichenden oder illegalen Inhalte.',
  'Kein Spam, keine Werbung und keine Fake-Profile.',
  'Teile keine privaten Daten anderer Personen.',
  'Du kannst Personen jederzeit blockieren und Inhalte melden. Wir prüfen Meldungen und sperren Accounts, die gegen die Regeln verstoßen.',
];

export default function CommunityTermsGate({ onAccept, accepting = false, error = null }) {
  return (
    <ScrollView contentContainerStyle={communityStyles.content} showsVerticalScrollIndicator={false}>
      <View style={communityStyles.header}>
        <Text style={communityStyles.title}>COMMUNITY</Text>
        <Text style={communityStyles.subtitle}>
          Bevor du loslegst: Grow ist ein Ort, an dem wir uns gegenseitig pushen. Dafür gelten diese Regeln.
        </Text>
      </View>

      <View style={communityStyles.card}>
        {RULES.map((rule) => (
          <View key={rule} style={styles.ruleRow}>
            <View style={styles.dot} />
            <Text style={styles.ruleText}>{rule}</Text>
          </View>
        ))}
        <Text style={styles.zeroTolerance}>
          Null Toleranz: Inhalte oder Personen, die gegen diese Regeln verstoßen, werden entfernt.
        </Text>
      </View>

      <ErrorBanner message={error} />

      <AppButton
        title={accepting ? 'Wird gespeichert …' : 'Regeln akzeptieren'}
        onPress={onAccept}
        disabled={accepting}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: sv(10),
  },
  dot: {
    width: s(6),
    height: s(6),
    borderRadius: s(3),
    backgroundColor: COLORS.gold,
    marginTop: sv(7),
    marginRight: s(10),
  },
  ruleText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: sf(14),
    lineHeight: sf(20),
  },
  zeroTolerance: {
    color: COLORS.mutedGold,
    fontSize: sf(12),
    lineHeight: sf(18),
    marginTop: sv(4),
  },
});
