import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../../components/ui/PressableScale';
import { s } from '../../../../constants/layout';
import { RECOMMENDATIONS, RECOMMENDATION_TOPICS, RECOMMENDATION_TYPES } from '../data/recommendationsData';
import {
  FILTER_ALL,
  FILTER_SAVED,
  FILTER_VIEWED,
  FILTER_COMPLETED,
  filterRecommendations,
  countByTopic,
  countByType,
  getFeaturedRecommendations,
  getRecommendationsByType,
  sortRecommendations,
  SORT_MODES,
} from '../utils/recommendationUtils';
import { useRecommendationLibrary } from '../hooks/useRecommendationLibrary';
import { useRecommendationRatings } from '../hooks/useRecommendationRatings';
import RecommendationsHero from '../components/RecommendationsHero';
import CategoryTiles from '../components/CategoryTiles';
import FeaturedCarousel from '../components/FeaturedCarousel';
import RecommendationRail from '../components/RecommendationRail';
import RecommendationDetailSheet from '../components/RecommendationDetailSheet';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationsStyles';

const FEATURED = getFeaturedRecommendations(RECOMMENDATIONS);
const COUNTS = countByType(RECOMMENDATIONS);
// Reihen zeigen nur die stärksten Einträge, der Rest ist über „Alle anzeigen“ erreichbar.
const RAIL_LIMIT = 10;
const RAILS = RECOMMENDATION_TYPES.map((type) => ({
  type,
  items: sortRecommendations(getRecommendationsByType(RECOMMENDATIONS, type.key), SORT_MODES.score.key).slice(
    0,
    RAIL_LIMIT
  ),
}));

const TOPIC_COUNTS = countByTopic(RECOMMENDATIONS, RECOMMENDATION_TOPICS);
const TOPICS_WITH_ITEMS = RECOMMENDATION_TOPICS.filter((topic) => TOPIC_COUNTS[topic.key]);

function openCategory(filter) {
  router.push(`/tools/recommendations/${filter}`);
}

function openTopic(topic) {
  router.push(`/tools/recommendations/${FILTER_ALL}?topic=${topic}`);
}

export default function RecommendationsScreen() {
  const [selectedId, setSelectedId] = useState(null);
  const { savedIds, completedIds, viewedIds, toggleSaved, toggleCompleted, markViewed } =
    useRecommendationLibrary();
  const { enabled: ratingsEnabled, ratingsById, setRating } = useRecommendationRatings();

  const selectedItem = useMemo(
    () => RECOMMENDATIONS.find((item) => item.id === selectedId) ?? null,
    [selectedId]
  );

  const openDetail = useCallback(
    (item) => {
      setSelectedId(item.id);
      markViewed(item.id);
    },
    [markViewed]
  );

  // Counted from the current catalogue so removed items (e.g. deleted videos) are not counted.
  const libraryCounts = useMemo(() => ({
    saved: filterRecommendations(RECOMMENDATIONS, FILTER_SAVED, savedIds).length,
    viewed: filterRecommendations(RECOMMENDATIONS, FILTER_VIEWED, [], { viewedIds }).length,
    completed: filterRecommendations(RECOMMENDATIONS, FILTER_COMPLETED, [], { completedIds }).length,
  }), [completedIds, savedIds, viewedIds]);

  const closeDetail = useCallback(() => setSelectedId(null), []);
  const openSaved = useCallback(() => openCategory(FILTER_SAVED), []);
  const openViewed = useCallback(() => openCategory(FILTER_VIEWED), []);
  const openCompleted = useCallback(() => openCategory(FILTER_COMPLETED), []);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <RecommendationsHero
          savedCount={libraryCounts.saved}
          viewedCount={libraryCounts.viewed}
          completedCount={libraryCounts.completed}
          onPressSaved={openSaved}
          onPressViewed={openViewed}
          onPressCompleted={openCompleted}
        />

        <CategoryTiles types={RECOMMENDATION_TYPES} counts={COUNTS} onPressType={openCategory} />

        <Text style={styles.sectionKicker}>NACH THEMA</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.topicScroll}
          contentContainerStyle={styles.topicRow}
        >
          {TOPICS_WITH_ITEMS.map((topic) => (
            <PressableScale
              key={topic.key}
              onPress={() => openTopic(topic.key)}
              style={styles.topicChip}
              activeScale={0.95}
              haptic="light"
              accessibilityRole="button"
              accessibilityLabel={`${topic.label}, ${TOPIC_COUNTS[topic.key]} Empfehlungen`}
            >
              <Ionicons name={topic.icon} size={s(15)} color={REC_THEME.gold} />
              <Text style={styles.topicChipLabel}>{topic.label}</Text>
              <Text style={styles.topicChipCount}>{TOPIC_COUNTS[topic.key]}</Text>
            </PressableScale>
          ))}
        </ScrollView>

        <FeaturedCarousel
          items={FEATURED}
          savedIds={savedIds}
          onPressItem={openDetail}
          onToggleSaved={toggleSaved}
        />

        {RAILS.map(({ type, items }) => (
          <RecommendationRail
            key={type.key}
            title={type.railTitle}
            shape={type.coverShape}
            items={items}
            savedIds={savedIds}
            onPressItem={openDetail}
            onShowAll={() => openCategory(type.key)}
          />
        ))}

        <PressableScale onPress={() => openCategory(FILTER_ALL)} style={styles.footerNote} activeScale={0.99}>
          <Ionicons name="shield-checkmark-outline" size={18} color={REC_THEME.gold} />
          <Text style={styles.footerNoteText}>
            Jede Empfehlung ist vom Grow-Team ausgewählt und bewertet. Alle {RECOMMENDATIONS.length} Empfehlungen ansehen.
          </Text>
          <Ionicons name="chevron-forward" size={16} color={REC_THEME.textMuted} />
        </PressableScale>
      </ScrollView>

      {/* Rendered after the scroll view so it floats above it and stays put while scrolling. */}
      <View style={styles.topBar} pointerEvents="box-none">
        <PressableScale onPress={() => router.back()} style={styles.backButton} hitSlop={8}>
          <Ionicons name="chevron-back" size={s(24)} color={REC_THEME.softGold} />
          <Text style={styles.backText}>Tools</Text>
        </PressableScale>

      </View>

      <RecommendationDetailSheet
        item={selectedItem}
        saved={!!selectedItem && savedIds.includes(selectedItem.id)}
        completed={!!selectedItem && completedIds.includes(selectedItem.id)}
        onClose={closeDetail}
        onToggleSaved={toggleSaved}
        onToggleCompleted={toggleCompleted}
        showRatings={ratingsEnabled}
        ratingSummary={selectedItem ? ratingsById[selectedItem.id] : null}
        onRate={setRating}
      />
    </View>
  );
}
