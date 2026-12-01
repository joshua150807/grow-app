import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationCardStyles';

function starIcon(average, index) {
  if (average >= index + 0.75) return 'star';
  if (average >= index + 0.25) return 'star-half';
  return 'star-outline';
}

export function formatRatingCount(count) {
  return count === 1 ? '1 Bewertung' : `${count} Bewertungen`;
}

// Anzeige der echten Nutzerbewertungen (nur, wenn es welche gibt).
export default function RatingStars({ summary }) {
  if (!summary || summary.count === 0) {
    return <Text style={styles.ratingEmpty}>Noch keine Bewertungen</Text>;
  }

  return (
    <View style={styles.ratingRow}>
      <View style={styles.ratingStars}>
        {[0, 1, 2, 3, 4].map((index) => (
          <Ionicons key={index} name={starIcon(summary.average, index)} size={12} color={REC_THEME.gold} />
        ))}
      </View>
      <Text style={styles.ratingText}>
        {summary.average.toFixed(1).replace('.', ',')} ({formatRatingCount(summary.count)})
      </Text>
    </View>
  );
}
