import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../../components/ui/PressableScale';
import { s } from '../../../../constants/layout';
import { RECOMMENDATION_TYPES } from '../data/recommendationsData';
import { formatGrowScore, getGrowScoreExplanation, getRecommendationTypeConfig } from '../utils/recommendationUtils';
import RecommendationCover from './RecommendationCover';
import GrowScoreBadge from './GrowScoreBadge';
import { MetaPill } from './RecommendationListCard';
import RatingStars from './RatingStars';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationDetailStyles';
import { ratingStyles } from '../styles/recommendationCardStyles';

const COVER_WIDTH = s(104);
const COVER_HEIGHT = s(150);

export default function RecommendationDetailSheet({
  item,
  saved,
  completed,
  onClose,
  onToggleSaved,
  onToggleCompleted,
  showRatings = false,
  ratingSummary,
  onRate,
}) {
  const typeConfig = item ? getRecommendationTypeConfig(RECOMMENDATION_TYPES, item.type) : null;
  const [scoreInfoFor, setScoreInfoFor] = useState(null);
  const scoreInfoOpen = Boolean(item) && scoreInfoFor === item.id;

  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropPress} onPress={onClose} accessibilityLabel="Schließen" />

        {item ? (
          <View style={styles.sheet}>
            <View style={styles.handle} />

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetContent}>
              <View style={styles.headerRow}>
                <View style={styles.typePill}>
                  <Ionicons name={typeConfig.icon} size={12} color={REC_THEME.pillText} />
                  <Text style={styles.typePillText}>
                    {typeConfig.label} · {item.category}
                  </Text>
                </View>
                <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Schließen">
                  <Ionicons name="close" size={s(24)} color={REC_THEME.text} />
                </Pressable>
              </View>

              <View style={styles.introRow}>
                <RecommendationCover item={item} width={COVER_WIDTH} height={COVER_HEIGHT} />
                <View style={styles.introText}>
                  <Text style={styles.title}>{item.title}</Text>
                  {item.originalTitle ? (
                    <Text style={styles.originalTitle}>Original: {item.originalTitle}</Text>
                  ) : null}
                  <Text style={styles.creator}>{item.creator}</Text>
                  <View style={styles.scoreWrap}>
                    <GrowScoreBadge
                      score={item.growScore}
                      infoOpen={scoreInfoOpen}
                      onInfo={() => setScoreInfoFor(scoreInfoOpen ? null : item.id)}
                    />
                  </View>
                </View>
              </View>

              {scoreInfoOpen ? (
                <View style={styles.whyCard}>
                  <View style={styles.sectionHeader}>
                    <Ionicons name="information-circle" size={15} color={REC_THEME.gold} />
                    <Text style={styles.sectionTitle}>Warum {formatGrowScore(item.growScore)}/10?</Text>
                  </View>
                  <Text style={styles.bodyText}>{getGrowScoreExplanation(item)}</Text>
                </View>
              ) : null}

              <View style={styles.metaRow}>
                <MetaPill icon="trending-up-outline" label={item.level} />
                <MetaPill icon="time-outline" label={item.duration} />
                {item.badge ? <MetaPill icon="flame-outline" label={item.badge} /> : null}
              </View>

              <View style={styles.whyCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="sparkles" size={15} color={REC_THEME.gold} />
                  <Text style={styles.sectionTitle}>Warum Grow?</Text>
                </View>
                <Text style={styles.bodyText}>{item.why}</Text>
              </View>

              {showRatings ? (
                <RatingInput
                  key={item.id}
                  summary={ratingSummary}
                  onRate={(rating) => onRate?.(item.id, rating)}
                />
              ) : null}

              <Text style={styles.sectionTitlePlain}>Kurz gesagt</Text>
              <Text style={styles.bodyText}>{item.tagline}</Text>

              <PressableScale
                onPress={() => onToggleSaved(item.id)}
                style={styles.primaryButton}
                haptic="light"
              >
                <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={18} color={REC_THEME.black} />
                <Text style={styles.primaryButtonText}>
                  {saved ? 'Aus Gemerkt entfernen' : 'Empfehlung merken'}
                </Text>
              </PressableScale>

              <PressableScale
                onPress={() => onToggleCompleted(item.id)}
                style={[styles.secondaryButton, completed && styles.secondaryButtonActive]}
                haptic="light"
              >
                <Ionicons
                  name={completed ? 'checkmark-circle' : 'checkmark-circle-outline'}
                  size={18}
                  color={REC_THEME.gold}
                />
                <Text style={styles.secondaryButtonText}>
                  {completed ? 'Erledigt' : 'Als erledigt markieren'}
                </Text>
              </PressableScale>
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function RatingInput({ summary, onRate }) {
  const myRating = summary?.myRating ?? null;
  const [saveFailed, setSaveFailed] = useState(false);

  const handleRate = async (value) => {
    setSaveFailed(false);
    const ok = await onRate(value);
    if (ok === false) setSaveFailed(true);
  };

  return (
    <View style={ratingStyles.inputCard}>
      <View style={ratingStyles.inputHeader}>
        <Text style={ratingStyles.inputTitle}>Deine Bewertung</Text>
        <View style={ratingStyles.inputStars}>
          {[1, 2, 3, 4, 5].map((value) => {
            const active = myRating !== null && value <= myRating;

            return (
              <Pressable
                key={value}
                // Erneutes Tippen auf die eigene Bewertung entfernt sie.
                onPress={() => handleRate(value === myRating ? null : value)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`${value} von 5 Sternen`}
                accessibilityState={{ selected: active }}
              >
                <Ionicons name={active ? 'star' : 'star-outline'} size={s(24)} color={REC_THEME.gold} />
              </Pressable>
            );
          })}
        </View>
      </View>
      <RatingStars summary={summary} />
      {saveFailed ? (
        <Text style={ratingStyles.inputError}>
          Bewertung konnte nicht gespeichert werden. Bitte versuche es später erneut.
        </Text>
      ) : null}
      <Text style={ratingStyles.inputHint}>
        {myRating ? 'Tippe erneut auf deinen Stern, um die Bewertung zu entfernen.' : 'Wie hilfreich war diese Empfehlung für dich?'}
      </Text>
    </View>
  );
}
