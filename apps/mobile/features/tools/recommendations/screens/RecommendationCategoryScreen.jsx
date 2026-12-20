import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../../components/ui/PressableScale';
import ToolStateCard from '../../../../components/ui/ToolStateCard';
import { s } from '../../../../constants/layout';
import { RECOMMENDATIONS, RECOMMENDATION_TOPICS, RECOMMENDATION_TYPES } from '../data/recommendationsData';
import {
  FILTER_ALL,
  FILTER_SAVED,
  FILTER_VIEWED,
  FILTER_COMPLETED,
  SORT_MODES,
  TOPIC_ALL,
  countByTopic,
  countByType,
  filterRecommendations,
  filterRecommendationsByTopic,
  isValidFilter,
  isValidTopic,
  sortRecommendations,
} from '../utils/recommendationUtils';
import { useRecommendationLibrary } from '../hooks/useRecommendationLibrary';
import { useRecommendationRatings } from '../hooks/useRecommendationRatings';
import RecommendationListCard from '../components/RecommendationListCard';
import RecommendationDetailSheet from '../components/RecommendationDetailSheet';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationCategoryStyles';

const TYPE_COUNTS = countByType(RECOMMENDATIONS);

const CHIP_INACTIVE_ICONS = {
  book: 'book-outline',
  podcast: 'mic-outline',
  youtube: 'logo-youtube',
  doku: 'film-outline',
  product: 'bag-handle-outline',
};

const FILTER_CHIPS = [
  ...RECOMMENDATION_TYPES.map((type) => ({
    key: type.key,
    label: type.label,
    icon: type.icon,
    inactiveIcon: CHIP_INACTIVE_ICONS[type.key] ?? type.icon,
  })),
  { key: FILTER_ALL, label: 'Alle', icon: 'grid', inactiveIcon: 'grid-outline' },
  { key: FILTER_SAVED, label: 'Gemerkt', icon: 'bookmark', inactiveIcon: 'bookmark-outline' },
  { key: FILTER_VIEWED, label: 'Angesehen', icon: 'eye', inactiveIcon: 'eye-outline' },
  { key: FILTER_COMPLETED, label: 'Erledigt', icon: 'checkmark-circle', inactiveIcon: 'checkmark-circle-outline' },
];

const SECTION_TITLES = {
  [FILTER_SAVED]: 'Deine gemerkten Empfehlungen',
  [FILTER_VIEWED]: 'Von dir angesehen',
  [FILTER_COMPLETED]: 'Von dir erledigt',
};

const LIBRARY_EMPTY_STATES = {
  [FILTER_SAVED]: {
    icon: 'bookmark-outline',
    title: 'Noch nichts gemerkt',
    subtitle: 'Merke dir Bücher, Podcasts, Videos oder Produkte, die du später ansehen möchtest.',
  },
  [FILTER_VIEWED]: {
    icon: 'eye-outline',
    title: 'Noch nichts angesehen',
    subtitle: 'Sobald du eine Empfehlung öffnest, findest du sie hier wieder.',
  },
  [FILTER_COMPLETED]: {
    icon: 'checkmark-circle-outline',
    title: 'Noch nichts erledigt',
    subtitle: 'Markiere Empfehlungen als erledigt, wenn du sie gelesen, gehört oder gesehen hast.',
  },
};

function goBack() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/tools/recommendations');
  }
}

export default function RecommendationCategoryScreen({ initialFilter, initialTopic }) {
  const [filter, setFilter] = useState(() =>
    isValidFilter(RECOMMENDATION_TYPES, initialFilter) ? initialFilter : FILTER_ALL
  );
  const [topic, setTopic] = useState(() =>
    isValidTopic(RECOMMENDATION_TOPICS, initialTopic) ? initialTopic : TOPIC_ALL
  );
  const [sortMode, setSortMode] = useState(SORT_MODES.score.key);
  const [selectedId, setSelectedId] = useState(null);
  const { savedIds, completedIds, viewedIds, toggleSaved, toggleCompleted, markViewed } = useRecommendationLibrary();
  const { enabled: ratingsEnabled, ratingsById, setRating } = useRecommendationRatings();

  const counts = useMemo(
    () => ({
      ...TYPE_COUNTS,
      [FILTER_ALL]: RECOMMENDATIONS.length,
      [FILTER_SAVED]: filterRecommendations(RECOMMENDATIONS, FILTER_SAVED, savedIds).length,
      [FILTER_VIEWED]: filterRecommendations(RECOMMENDATIONS, FILTER_VIEWED, [], { viewedIds }).length,
      [FILTER_COMPLETED]: filterRecommendations(RECOMMENDATIONS, FILTER_COMPLETED, [], { completedIds }).length,
    }),
    [completedIds, savedIds, viewedIds]
  );

  const typeFilteredItems = useMemo(
    () => filterRecommendations(RECOMMENDATIONS, filter, savedIds, { viewedIds, completedIds }),
    [completedIds, filter, savedIds, viewedIds]
  );

  // Themen-Chips zeigen nur Themen, die es in der gewählten Art (Bücher, Videos …) gibt.
  const topicCounts = useMemo(() => countByTopic(typeFilteredItems, RECOMMENDATION_TOPICS), [typeFilteredItems]);
  const topicChips = useMemo(
    () => [
      { key: TOPIC_ALL, label: 'Alle Themen', icon: 'apps-outline', count: typeFilteredItems.length },
      ...RECOMMENDATION_TOPICS
        .filter((entry) => topicCounts[entry.key] || entry.key === topic)
        .map((entry) => ({ key: entry.key, label: entry.label, icon: entry.icon, count: topicCounts[entry.key] ?? 0 })),
    ],
    [topic, topicCounts, typeFilteredItems.length]
  );

  const visibleItems = useMemo(
    () => sortRecommendations(filterRecommendationsByTopic(typeFilteredItems, RECOMMENDATION_TOPICS, topic), sortMode),
    [sortMode, topic, typeFilteredItems]
  );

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

  const closeDetail = useCallback(() => setSelectedId(null), []);

  const toggleSort = useCallback(() => {
    setSortMode((current) => (current === SORT_MODES.score.key ? SORT_MODES.alpha.key : SORT_MODES.score.key));
  }, []);

  const renderItem = useCallback(
    ({ item }) => (
      <RecommendationListCard
        item={item}
        saved={savedIds.includes(item.id)}
        completed={completedIds.includes(item.id)}
        onPress={openDetail}
        onToggleSaved={toggleSaved}
        showRatings={ratingsEnabled}
        ratingSummary={ratingsById[item.id]}
      />
    ),
    [completedIds, openDetail, ratingsById, ratingsEnabled, savedIds, toggleSaved]
  );

  const header = (
    <View>
      <Text style={styles.kicker}>GROW EMPFEHLUNGEN</Text>
      <Text style={styles.title}>Deine Bibliothek</Text>
      <Text style={styles.subtitle}>Kuratierte Empfehlungen, die dich wirklich weiterbringen.</Text>

      <View style={styles.curatedBadge}>
        <Ionicons name="shield-checkmark" size={14} color={REC_THEME.gold} />
        <Text style={styles.curatedBadgeText}>Kuratierte Auswahl</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chipsRow}
      >
        {FILTER_CHIPS.map((chip) => {
          const active = chip.key === filter;

          return (
            <PressableScale
              key={chip.key}
              onPress={() => setFilter(chip.key)}
              style={[styles.chip, active && styles.chipActive]}
              activeScale={0.95}
              haptic="light"
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Ionicons
                name={active ? chip.icon : chip.inactiveIcon}
                size={s(20)}
                color={active ? REC_THEME.gold : REC_THEME.textMuted}
              />
              <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{chip.label}</Text>
              <Text style={styles.chipCount}>{counts[chip.key] ?? 0}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.topicScroll}
        contentContainerStyle={styles.topicRow}
      >
        {topicChips.map((chip) => {
          const active = chip.key === topic;

          return (
            <PressableScale
              key={chip.key}
              onPress={() => setTopic(chip.key)}
              style={[styles.topicChip, active && styles.topicChipActive]}
              activeScale={0.95}
              haptic="light"
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={chip.icon} size={s(14)} color={active ? REC_THEME.gold : REC_THEME.textMuted} />
              <Text style={[styles.topicChipLabel, active && styles.topicChipLabelActive]}>{chip.label}</Text>
              <Text style={styles.topicChipCount}>{chip.count}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>
          {SECTION_TITLES[filter] ?? 'Empfehlungen für dich'}
        </Text>
        <Pressable onPress={toggleSort} hitSlop={8} style={styles.sortButton}>
          <Text style={styles.sortLabel}>
            Sortiert nach: <Text style={styles.sortValue}>{SORT_MODES[sortMode].label}</Text>
          </Text>
          <Ionicons name="swap-vertical" size={14} color={REC_THEME.textMuted} />
        </Pressable>
      </View>
    </View>
  );

  const emptyState =
    LIBRARY_EMPTY_STATES[filter] && topic === TOPIC_ALL ? (
      <ToolStateCard
        icon={LIBRARY_EMPTY_STATES[filter].icon}
        title={LIBRARY_EMPTY_STATES[filter].title}
        subtitle={LIBRARY_EMPTY_STATES[filter].subtitle}
        actionLabel="Alle Empfehlungen ansehen"
        onAction={() => setFilter(FILTER_ALL)}
      />
    ) : (
      <ToolStateCard
        icon="compass-outline"
        title="Keine Empfehlungen gefunden"
        subtitle={topic !== TOPIC_ALL
          ? 'Zu diesem Thema gibt es hier aktuell noch keine Empfehlungen.'
          : 'Für diese Kategorie gibt es aktuell noch keine Empfehlungen.'}
        actionLabel={topic !== TOPIC_ALL ? 'Alle Themen anzeigen' : undefined}
        onAction={topic !== TOPIC_ALL ? () => setTopic(TOPIC_ALL) : undefined}
      />
    );

  return (
    <View style={styles.screen}>
      <View style={styles.topBar}>
        <PressableScale onPress={goBack} style={styles.backButton} hitSlop={8}>
          <Ionicons name="chevron-back" size={s(24)} color={REC_THEME.softGold} />
          <Text style={styles.backText}>Empfehlungen</Text>
        </PressableScale>
      </View>

      <FlatList
        data={visibleItems}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyState}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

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
