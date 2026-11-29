import { memo } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../../components/ui/PressableScale';
import { s } from '../../../../constants/layout';
import RecommendationCover from './RecommendationCover';
import GrowScoreBadge from './GrowScoreBadge';
import RatingStars from './RatingStars';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationCardStyles';

const COVER_WIDTH = s(92);
const COVER_HEIGHT = s(132);

function RecommendationListCard({ item, saved, completed, showRatings = false, ratingSummary, onPress, onToggleSaved }) {
  return (
    <PressableScale onPress={() => onPress(item)} style={styles.listCard} activeScale={0.99}>
      <RecommendationCover item={item} width={COVER_WIDTH} height={COVER_HEIGHT} />

      <View style={styles.listCardBody}>
        <View style={styles.listCardTopRow}>
          <View style={styles.categoryPill}>
            <Text style={styles.categoryPillText} numberOfLines={1}>
              {item.category}
            </Text>
          </View>

          <PressableScale
            onPress={() => onToggleSaved(item.id)}
            style={[styles.saveButton, saved && styles.saveButtonActive]}
            hitSlop={8}
            activeScale={0.9}
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Aus Gemerkt entfernen' : 'Empfehlung merken'}
          >
            <Ionicons
              name={saved ? 'bookmark' : 'bookmark-outline'}
              size={s(17)}
              color={saved ? REC_THEME.black : REC_THEME.gold}
            />
          </PressableScale>
        </View>

        <Text style={styles.listCardTitle} numberOfLines={2}>
          {item.title}
        </Text>
        {item.originalTitle ? (
          <Text style={styles.originalTitle} numberOfLines={1}>
            Original: {item.originalTitle}
          </Text>
        ) : null}
        <Text style={styles.listCardCreator} numberOfLines={1}>
          {item.creator}
        </Text>

        <View style={styles.listCardScoreRow}>
          <GrowScoreBadge score={item.growScore} />
          {completed ? (
            <View style={styles.completedTag}>
              <Ionicons name="checkmark-circle" size={s(14)} color={REC_THEME.gold} />
              <Text style={styles.completedTagText}>Erledigt</Text>
            </View>
          ) : null}
        </View>

        {showRatings ? <RatingStars summary={ratingSummary} /> : null}

        <Text style={styles.listCardTagline} numberOfLines={3}>
          {item.tagline}
        </Text>

        <View style={styles.metaRow}>
          <MetaPill icon="trending-up-outline" label={item.level} />
          <MetaPill icon="time-outline" label={item.duration} />
          {item.badge ? <MetaPill icon="flame-outline" label={item.badge} /> : null}
        </View>
      </View>
    </PressableScale>
  );
}

export function MetaPill({ icon, label }) {
  if (!label) return null;

  return (
    <View style={styles.metaPill}>
      <Ionicons name={icon} size={11} color={REC_THEME.textMuted} />
      <Text style={styles.metaPillText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export default memo(RecommendationListCard);
