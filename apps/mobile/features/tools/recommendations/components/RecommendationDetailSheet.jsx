import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, Linking, Modal, PanResponder, Pressable, ScrollView, Text, View } from 'react-native';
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
// Swipe down this far (or fast) on the top area to close the sheet.
const CLOSE_DISTANCE = 110;
const CLOSE_VELOCITY = 0.9;

const READING_TIME_INFO =
  'Die Lesezeit ist ein Richtwert: Sie basiert auf dem Umfang des Buchs und einem durchschnittlichen '
  + 'Lesetempo von etwa 200–250 Wörtern pro Minute. Wer schneller liest oder Abschnitte überspringt, ist '
  + 'früher fertig. Wer Notizen macht und Übungen mitmacht, braucht länger.';

const LINK_LABELS = {
  youtube: 'Auf YouTube ansehen',
  podcast: 'Podcast anhören',
  doku: 'Ansehen',
};

function openExternalLink(url) {
  Linking.openURL(url).catch(() => {});
}

/** Drag-to-close for the sheet; returns the animated offset and the handlers for the drag area. */
function useSwipeToClose(visible, onClose) {
  const translateY = useRef(new Animated.Value(0)).current;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) translateY.setValue(0);
  }, [visible, translateY]);

  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderMove: (_, gesture) => {
      translateY.setValue(Math.max(0, gesture.dy));
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > CLOSE_DISTANCE || gesture.vy > CLOSE_VELOCITY) {
        Animated.timing(translateY, {
          toValue: Dimensions.get('window').height,
          duration: 180,
          useNativeDriver: true,
        }).start(() => onCloseRef.current?.());
        return;
      }
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    },
    onPanResponderTerminate: () => {
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    },
  }), [translateY]);

  return { translateY, panHandlers: panResponder.panHandlers };
}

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
  const [readingInfoFor, setReadingInfoFor] = useState(null);
  const readingInfoOpen = Boolean(item) && readingInfoFor === item.id;
  const { translateY, panHandlers } = useSwipeToClose(Boolean(item), onClose);
  const linkLabel = item?.url ? (LINK_LABELS[item.type] ?? 'Öffnen') : null;

  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropPress} onPress={onClose} accessibilityLabel="Schließen" />

        {item ? (
          <Animated.View style={[styles.sheet, { transform: [{ translateY }] }]}>
            {/* Fixed top area: drag it down to close. */}
            <View style={styles.dragArea} {...panHandlers}>
              <View style={styles.handle} />
              <View style={styles.headerRow}>
                <View style={styles.typePill}>
                  <Ionicons name={typeConfig.icon} size={12} color={REC_THEME.pillText} />
                  <Text style={styles.typePillText}>
                    {typeConfig.label} · {item.category}
                  </Text>
                </View>
                <Pressable
                  onPress={onClose}
                  hitSlop={12}
                  style={({ pressed }) => [styles.closeButton, pressed && styles.closeButtonPressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Schließen"
                >
                  <Ionicons name="close" size={s(24)} color={REC_THEME.text} />
                </Pressable>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetContent}>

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
                {item.type === 'book' ? (
                  <Pressable
                    onPress={() => setReadingInfoFor(readingInfoOpen ? null : item.id)}
                    hitSlop={8}
                    style={styles.readingTimeButton}
                    accessibilityRole="button"
                    accessibilityLabel={`Lesezeit ${item.duration}, Erklärung ${readingInfoOpen ? 'ausblenden' : 'anzeigen'}`}
                  >
                    <MetaPill icon="time-outline" label={item.duration} />
                    <Ionicons
                      name={readingInfoOpen ? 'information-circle' : 'information-circle-outline'}
                      size={16}
                      color={REC_THEME.gold}
                    />
                  </Pressable>
                ) : (
                  <MetaPill icon="time-outline" label={item.duration} />
                )}
                {item.badge ? <MetaPill icon="flame-outline" label={item.badge} /> : null}
              </View>

              {readingInfoOpen ? (
                <View style={styles.whyCard}>
                  <View style={styles.sectionHeader}>
                    <Ionicons name="information-circle" size={15} color={REC_THEME.gold} />
                    <Text style={styles.sectionTitle}>Wie entsteht die Lesezeit?</Text>
                  </View>
                  <Text style={styles.bodyText}>{READING_TIME_INFO}</Text>
                </View>
              ) : null}

              {linkLabel ? (
                <PressableScale onPress={() => openExternalLink(item.url)} style={styles.linkButton} haptic="light">
                  <Ionicons name={item.type === 'youtube' ? 'logo-youtube' : 'open-outline'} size={18} color={REC_THEME.gold} />
                  <Text style={styles.linkButtonText}>{linkLabel}</Text>
                  <Ionicons name="open-outline" size={14} color={REC_THEME.textMuted} />
                </PressableScale>
              ) : null}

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
          </Animated.View>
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
