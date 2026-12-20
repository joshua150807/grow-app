import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv } from '../../../../constants/layout';
import { TrainingV2FixedHeader } from '../components/TrainingV2FixedHeader';
import { loadLibraryExercises } from '../library/exerciseLibraryApi';
import { activeFilterCount, filterFromParams } from '../library/exerciseLibraryFilter';
import { filterTitle } from '../library/exerciseLibraryLabels';
import {
  ExerciseRow,
  LibraryFilterSheet,
  LibraryState,
  useFavoriteToggle,
  withFavorite,
} from '../library/ExerciseLibraryParts';
import { openLibraryExercise } from '../library/exerciseLibraryNavigation';
import { libraryStyles as styles } from '../library/exerciseLibraryStyles';

const SEARCH_DELAY_MS = 350;
const LOAD_ERROR = 'Die Übungen konnten nicht geladen werden.';

export default function TrainingV2LibraryListScreen() {
  const params = useLocalSearchParams();
  const [filter, setFilter] = useState(() => filterFromParams(params));
  const [searchText, setSearchText] = useState(filter.search);
  const [exercises, setExercises] = useState([]);
  const [nextOffset, setNextOffset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const requestId = useRef(0);

  // Debounced search.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilter((current) => (current.search === searchText.trim() ? current : { ...current, search: searchText.trim() }));
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  const loadFirst = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const page = await loadLibraryExercises(filter, 0);
      if (id !== requestId.current) return;
      setExercises(page.exercises);
      setNextOffset(page.nextOffset);
    } catch {
      if (id === requestId.current) setError(LOAD_ERROR);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadFirst();
  }, [loadFirst]);

  const loadMore = async () => {
    if (loading || loadingMore || nextOffset === null) return;
    const id = requestId.current;
    setLoadingMore(true);
    try {
      const page = await loadLibraryExercises(filter, nextOffset);
      if (id !== requestId.current) return;
      setExercises((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...page.exercises.filter((item) => !seen.has(item.id))];
      });
      setNextOffset(page.nextOffset);
    } catch {
      // The next scroll to the end tries again.
    } finally {
      setLoadingMore(false);
    }
  };

  const updateFavorite = useCallback((exerciseId, isFavorite) => {
    setExercises((current) => {
      const next = withFavorite(current, exerciseId, isFavorite);
      // In "Favoriten" an exercise disappears once it is no longer a favorite.
      return filter.favorites && !isFavorite ? next.filter((item) => item.id !== exerciseId) : next;
    });
  }, [filter.favorites]);
  const toggleFavorite = useFavoriteToggle(updateFavorite);

  const filterCount = activeFilterCount(filter);
  const emptyText = filter.favorites && !filter.search
    ? 'Du hast noch keine Favoriten. Tippe auf das Herz einer Übung.'
    : 'Keine Übungen gefunden. Versuche einen anderen Suchbegriff oder Filter.';

  return (
    <View style={styles.screen}>
      <TrainingV2FixedHeader>
        <View style={styles.headerRow}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={s(10)} style={styles.backButton}>
            <Text style={styles.backText}>‹ Zurück</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>{filterTitle(filter)}</Text>
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={s(18)} color={COLORS.textDim} />
            <TextInput
              value={searchText}
              onChangeText={setSearchText}
              placeholder="Übung suchen"
              placeholderTextColor={COLORS.textFaint}
              returnKeyType="search"
              maxLength={60}
              autoCorrect={false}
              style={styles.searchInput}
            />
            {searchText ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Suche leeren" hitSlop={s(8)} onPress={() => setSearchText('')}>
                <Ionicons name="close-circle" size={s(18)} color={COLORS.textDim} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={filterCount ? `Filter (${filterCount} aktiv)` : 'Filter'}
            onPress={() => setFilterOpen(true)}
            style={[styles.filterButton, filterCount > 0 && styles.filterButtonActive]}
          >
            <Ionicons name="options-outline" size={s(20)} color={filterCount > 0 ? COLORS.background : COLORS.gold} />
          </Pressable>
        </View>
      </TrainingV2FixedHeader>
      <FlatList
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingTop: sv(10) }]}
        data={loading ? [] : exercises}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => (
          <ExerciseRow card={item} onPress={openLibraryExercise} onToggleFavorite={toggleFavorite} />
        )}
        // Small render window: only rows near the screen are mounted (and their thumbnails loaded).
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={(
          <LibraryState loading={loading} error={error} onRetry={loadFirst} emptyText={emptyText} />
        )}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={COLORS.gold} style={{ marginVertical: sv(14) }} /> : null}
      />
      <LibraryFilterSheet
        visible={filterOpen}
        value={filter}
        onClose={() => setFilterOpen(false)}
        onApply={(next) => {
          setFilterOpen(false);
          setFilter((current) => ({
            ...current,
            muscleGroup: next.muscleGroup ?? null,
            equipmentGroup: next.equipmentGroup ?? null,
            goal: next.goal ?? null,
            favorites: Boolean(next.favorites),
          }));
        }}
      />
    </View>
  );
}
