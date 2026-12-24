import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { TrainingV2FixedHeader } from '../components/TrainingV2FixedHeader';
import { loadLibraryExercisesByIds, loadLibraryHome } from '../library/exerciseLibraryApi';
import { EQUIPMENT_GROUPS, GOALS, MUSCLE_GROUPS } from '../library/exerciseLibraryLabels';
import {
  ExerciseCard,
  LibraryFilterSheet,
  LibraryState,
  SectionHeader,
  useFavoriteToggle,
  withFavorite,
} from '../library/ExerciseLibraryParts';
import { openLibraryExercise, openLibraryList } from '../library/exerciseLibraryNavigation';
import { loadRecentExerciseIds } from '../library/exerciseLibraryRecent';
import { libraryStyles as styles } from '../library/exerciseLibraryStyles';

const LOAD_ERROR = 'Die Übungsbibliothek konnte nicht geladen werden.';

function countOf(list, key) {
  return list?.find((item) => item.key === key)?.count ?? null;
}

export default function TrainingV2LibraryScreen() {
  const [home, setHome] = useState(null);
  const [recent, setRecent] = useState([]);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const loadId = useRef(0);

  const load = useCallback(async ({ pull = false } = {}) => {
    const id = ++loadId.current;
    if (pull) setRefreshing(true);
    try {
      const [nextHome, recentIds] = await Promise.all([loadLibraryHome(), loadRecentExerciseIds()]);
      const recentCards = await loadLibraryExercisesByIds(recentIds).catch(() => []);
      if (id !== loadId.current) return;
      setHome(nextHome);
      setRecent(recentCards);
      setError(null);
    } catch {
      if (id === loadId.current) setError(LOAD_ERROR);
    } finally {
      if (id === loadId.current) setRefreshing(false);
    }
  }, []);

  // Reload on focus, so hearts and "Zuletzt angesehen" are current after the detail page.
  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  const updateFavorite = useCallback((exerciseId, isFavorite) => {
    setHome((current) => (current ? {
      ...current,
      popular: withFavorite(current.popular, exerciseId, isFavorite),
      favoriteCount: Math.max(0, current.favoriteCount + (isFavorite ? 1 : -1)),
    } : current));
    setRecent((current) => withFavorite(current, exerciseId, isFavorite));
  }, []);
  const toggleFavorite = useFavoriteToggle(updateFavorite);

  const submitSearch = () => {
    const text = search.trim();
    if (text) openLibraryList({ search: text });
  };

  const renderCard = ({ item }) => (
    <ExerciseCard card={item} onPress={openLibraryExercise} onToggleFavorite={toggleFavorite} />
  );

  return (
    <View style={styles.screen}>
      <TrainingV2FixedHeader>
        <View style={styles.headerRow}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={s(10)} style={styles.backButton}>
            <Text style={styles.backText}>‹ Zurück</Text>
          </Pressable>
        </View>
      </TrainingV2FixedHeader>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ pull: true })} tintColor={COLORS.gold} />}
      >
        <Text style={styles.title}>Übungsbibliothek</Text>
        <Text style={styles.subtitle}>Finde Übungen, lerne die richtige Technik und verstehe deine Muskulatur.</Text>

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={s(18)} color={COLORS.textDim} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              onSubmitEditing={submitSearch}
              placeholder="Übung suchen"
              placeholderTextColor={COLORS.textFaint}
              returnKeyType="search"
              maxLength={60}
              autoCorrect={false}
              style={styles.searchInput}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Filter"
            onPress={() => setFilterOpen(true)}
            style={styles.filterButton}
          >
            <Ionicons name="options-outline" size={s(20)} color={COLORS.gold} />
          </Pressable>
        </View>

        {!home ? (
          <LibraryState loading={!error} error={error} onRetry={() => load()} />
        ) : (
          <>
            {home.favoriteCount > 0 ? (
              <View style={[styles.chipRow, styles.section]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openLibraryList({ favorites: true })}
                  style={styles.chip}
                >
                  <Text style={styles.chipText}>♥  Meine Favoriten · {home.favoriteCount}</Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.section}>
              <SectionHeader title="Muskelgruppen" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.carouselBleed} contentContainerStyle={styles.carousel}>
                {MUSCLE_GROUPS.map((group) => (
                  <Pressable
                    key={group.key}
                    accessibilityRole="button"
                    accessibilityLabel={group.label}
                    onPress={() => openLibraryList({ muscleGroup: group.key })}
                    style={styles.muscleTile}
                  >
                    <View style={styles.muscleCircle}>
                      <Ionicons name={group.icon} size={s(26)} color={COLORS.gold} />
                    </View>
                    <Text style={styles.muscleLabel}>{group.label}</Text>
                    {countOf(home.muscleGroups, group.key) !== null ? (
                      <Text style={styles.muscleCount}>{countOf(home.muscleGroups, group.key)} Übungen</Text>
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {home.popular.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader title="Beliebte Übungen" actionLabel="Alle anzeigen" onAction={() => openLibraryList({})} />
                <FlatList
                  horizontal
                  initialNumToRender={4}
                  data={home.popular}
                  keyExtractor={(item) => item.id}
                  renderItem={renderCard}
                  showsHorizontalScrollIndicator={false}
                  style={styles.carouselBleed}
                  contentContainerStyle={styles.carousel}
                />
              </View>
            ) : null}

            <View style={styles.section}>
              <SectionHeader title="Nach Equipment" />
              <View style={styles.grid}>
                {EQUIPMENT_GROUPS.map((group) => (
                  <Pressable
                    key={group.key}
                    accessibilityRole="button"
                    accessibilityLabel={group.label}
                    onPress={() => openLibraryList({ equipmentGroup: group.key })}
                    style={({ pressed }) => [styles.equipmentTile, pressed && styles.cardPressed]}
                  >
                    <Ionicons name={group.icon} size={s(24)} color={COLORS.gold} />
                    <Text style={styles.equipmentLabel} numberOfLines={1}>{group.label}</Text>
                    {countOf(home.equipmentGroups, group.key) !== null ? (
                      <Text style={styles.equipmentCount}>{countOf(home.equipmentGroups, group.key)} Übungen</Text>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <SectionHeader title="Übung nach Ziel filtern" />
              <View style={styles.grid}>
                {GOALS.map((goal) => (
                  <Pressable
                    key={goal.key}
                    accessibilityRole="button"
                    accessibilityLabel={goal.label}
                    onPress={() => openLibraryList({ goal: goal.key })}
                    style={({ pressed }) => [styles.goalTile, pressed && styles.cardPressed]}
                  >
                    <View style={styles.goalIcon}>
                      <Ionicons name={goal.icon} size={s(17)} color={COLORS.gold} />
                    </View>
                    <View style={styles.goalTexts}>
                      <Text style={styles.goalLabel} numberOfLines={2}>{goal.label}</Text>
                      {countOf(home.goals, goal.key) !== null ? (
                        <Text style={styles.goalCount}>{countOf(home.goals, goal.key)} Übungen</Text>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <SectionHeader title="Zuletzt angesehen" />
              {recent.length > 0 ? (
                <FlatList
                  horizontal
                  initialNumToRender={4}
                  data={recent}
                  keyExtractor={(item) => item.id}
                  renderItem={renderCard}
                  showsHorizontalScrollIndicator={false}
                  style={styles.carouselBleed}
                  contentContainerStyle={styles.carousel}
                />
              ) : (
                <Text style={styles.emptyHint}>Übungen, die du öffnest, findest du hier wieder.</Text>
              )}
            </View>
            {error ? <Text style={[styles.errorText, styles.section]}>{error}</Text> : null}
          </>
        )}
      </ScrollView>
      <LibraryFilterSheet
        visible={filterOpen}
        value={{}}
        onClose={() => setFilterOpen(false)}
        onApply={(filter) => {
          setFilterOpen(false);
          openLibraryList({ ...filter, search });
        }}
      />
    </View>
  );
}
