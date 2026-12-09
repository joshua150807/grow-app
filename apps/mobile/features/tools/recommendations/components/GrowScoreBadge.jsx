import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { formatGrowScore } from '../utils/recommendationUtils';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationCardStyles';

// Redaktionelle Bewertung des Grow-Teams.
export default function GrowScoreBadge({ score, compact = false, onInfo, infoOpen = false }) {
  if (!Number.isFinite(score)) return null;

  if (compact) {
    return (
      <View style={styles.scoreCompact}>
        <Ionicons name="sparkles" size={11} color={REC_THEME.gold} />
        <Text style={styles.scoreCompactText}>{formatGrowScore(score)}</Text>
      </View>
    );
  }

  const box = (
    <View style={styles.scoreBox}>
      <View style={styles.scoreLabelRow}>
        <Text style={styles.scoreLabel}>GROW SCORE</Text>
        {onInfo ? (
          <Ionicons
            name={infoOpen ? 'information-circle' : 'information-circle-outline'}
            size={14}
            color={REC_THEME.gold}
            style={styles.scoreInfoIcon}
          />
        ) : null}
      </View>
      <Text style={styles.scoreValue}>
        {formatGrowScore(score)}
        <Text style={styles.scoreMax}> /10</Text>
      </Text>
    </View>
  );

  if (!onInfo) return box;

  // The small "i": tap the score to see why the Grow team rated it like this.
  return (
    <Pressable
      onPress={onInfo}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`Grow Score ${formatGrowScore(score)} von 10, Erklärung ${infoOpen ? 'ausblenden' : 'anzeigen'}`}
    >
      {box}
    </Pressable>
  );
}
