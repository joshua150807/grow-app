import { StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { COMMUNITY_RULES, COMMUNITY_ZERO_TOLERANCE } from '../data/communityGuidelines';
import { communityStyles } from '../styles/communityStyles';

export default function CommunityRulesList() {
  return (
    <View style={communityStyles.card}>
      {COMMUNITY_RULES.map((rule) => (
        <View key={rule} style={styles.ruleRow}>
          <View style={styles.dot} />
          <Text style={styles.ruleText}>{rule}</Text>
        </View>
      ))}
      <Text style={styles.zeroTolerance}>{COMMUNITY_ZERO_TOLERANCE}</Text>
    </View>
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
