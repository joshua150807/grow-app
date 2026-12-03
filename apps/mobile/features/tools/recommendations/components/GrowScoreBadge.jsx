import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { formatGrowScore } from '../utils/recommendationUtils';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationCardStyles';

// Redaktionelle Bewertung des Grow-Teams.
export default function GrowScoreBadge({ score, compact = false }) {
  if (!Number.isFinite(score)) return null;

  if (compact) {
    return (
      <View style={styles.scoreCompact}>
        <Ionicons name="sparkles" size={11} color={REC_THEME.gold} />
        <Text style={styles.scoreCompactText}>{formatGrowScore(score)}</Text>
      </View>
    );
  }

  return (
    <View style={styles.scoreBox}>
      <Text style={styles.scoreLabel}>GROW SCORE</Text>
      <Text style={styles.scoreValue}>
        {formatGrowScore(score)}
        <Text style={styles.scoreMax}> /10</Text>
      </Text>
    </View>
  );
}
