import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { TrainingV2FixedHeader } from '../components/TrainingV2FixedHeader';
import { loadLibraryExercise } from '../library/exerciseLibraryApi';
import {
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  EQUIPMENT_LABELS,
  goalLabel,
  muscleGroupLabel,
  muscleLabel,
} from '../library/exerciseLibraryLabels';
import {
  ExerciseCard,
  ExerciseDetailImage,
  FavoriteHeart,
  LibraryState,
  SectionHeader,
  useFavoriteToggle,
  withFavorite,
} from '../library/ExerciseLibraryParts';
import { openLibraryExercise } from '../library/exerciseLibraryNavigation';
import { rememberRecentExercise } from '../library/exerciseLibraryRecent';
import { libraryStyles as styles } from '../library/exerciseLibraryStyles';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Looping, muted demo video; paused while the screen is not focused. The image stays visible
 * underneath until the first frame is rendered, so there is never a black box while it loads.
 */
function ExerciseVideo({ exercise }) {
  const focused = useIsFocused();
  const [frameShown, setFrameShown] = useState(false);
  const player = useVideoPlayer(exercise.videoUrl, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  useEffect(() => {
    if (focused) player.play();
    else player.pause();
  }, [focused, player]);
  return (
    <View style={styles.mediaFill}>
      <ExerciseDetailImage exercise={exercise} style={StyleSheet.absoluteFill} />
      <VideoView
        player={player}
        style={[StyleSheet.absoluteFill, !frameShown && styles.videoHidden]}
        contentFit="cover"
        nativeControls={frameShown}
        allowsFullscreen
        onFirstFrameRender={() => setFrameShown(true)}
      />
    </View>
  );
}

function InfoRow({ label, value }) {
  if (!value) return null;
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const join = (values, labels) => values.map((value) => labels(value)).filter(Boolean).join(', ');

export default function TrainingV2LibraryExerciseScreen() {
  const params = useLocalSearchParams();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const exerciseId = typeof rawId === 'string' && UUID.test(rawId) ? rawId : null;
  const [exercise, setExercise] = useState(null);
  const [error, setError] = useState(exerciseId ? null : 'Diese Übung gibt es nicht.');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    if (!exerciseId) return;
    const id = ++requestId.current;
    setError(null);
    try {
      const detail = await loadLibraryExercise(exerciseId);
      if (id !== requestId.current) return;
      if (!detail) throw new Error('empty');
      setExercise(detail);
      rememberRecentExercise(detail.id);
    } catch (loadError) {
      if (id !== requestId.current) return;
      setError(loadError?.status === 404 ? 'Diese Übung gibt es nicht mehr.' : 'Die Übung konnte nicht geladen werden.');
    }
  }, [exerciseId]);

  useEffect(() => {
    load();
  }, [load]);

  const updateFavorite = useCallback((id, isFavorite) => {
    setExercise((current) => {
      if (!current) return current;
      const next = current.id === id ? { ...current, isFavorite } : current;
      return { ...next, similar: withFavorite(next.similar, id, isFavorite) };
    });
  }, []);
  const toggleFavorite = useFavoriteToggle(updateFavorite);

  const tags = exercise ? [
    muscleGroupLabel(exercise.muscleGroup) ?? CATEGORY_LABELS[exercise.category],
    DIFFICULTY_LABELS[exercise.difficulty],
    ...exercise.goals.map(goalLabel),
  ].filter(Boolean) : [];

  return (
    <View style={styles.screen}>
      <TrainingV2FixedHeader>
        <View style={styles.headerRow}>
          <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={s(10)} style={styles.backButton}>
            <Text style={styles.backText}>‹ Zurück</Text>
          </Pressable>
        </View>
      </TrainingV2FixedHeader>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        {!exercise ? (
          <LibraryState loading={!error} error={error} onRetry={exerciseId ? load : null} />
        ) : (
          <>
            <View style={styles.media}>
              {exercise.videoUrl ? (
                <ExerciseVideo exercise={exercise} />
              ) : (
                <ExerciseDetailImage exercise={exercise} style={styles.mediaFill} />
              )}
            </View>
            {!exercise.videoUrl ? <Text style={styles.mediaHint}>Das Technik-Video folgt bald.</Text> : null}

            <View style={styles.detailTitleRow}>
              <Text style={styles.detailTitle}>{exercise.name}</Text>
              <FavoriteHeart
                active={exercise.isFavorite}
                onPress={() => toggleFavorite(exercise)}
                style={styles.detailHeart}
                size={s(21)}
              />
            </View>
            {tags.length > 0 ? (
              <View style={styles.tagRow}>
                {tags.map((tag) => <View key={tag} style={styles.tag}><Text style={styles.tagText}>{tag}</Text></View>)}
              </View>
            ) : null}

            <View style={styles.section}>
              <SectionHeader title="Muskulatur & Equipment" />
              <View style={styles.infoCard}>
                <InfoRow label="Hauptmuskel" value={muscleLabel(exercise.mainMuscle)} />
                <InfoRow label="Unterstützend" value={join(exercise.supportingMuscles, muscleLabel)} />
                <InfoRow
                  label="Equipment"
                  value={exercise.equipment.length ? join(exercise.equipment, (item) => EQUIPMENT_LABELS[item]) : 'Ohne Equipment'}
                />
                <InfoRow label="Ort" value={[exercise.isGym && 'Gym', exercise.isHome && 'Zuhause'].filter(Boolean).join(' & ')} />
              </View>
            </View>

            {exercise.steps.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader title="So geht's" />
                <View style={styles.infoCard}>
                  {exercise.steps.map((step, index) => (
                    <View key={`step-${index}`} style={styles.stepRow}>
                      <View style={styles.stepNumber}><Text style={styles.stepNumberText}>{index + 1}</Text></View>
                      <Text style={styles.stepText}>{step}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {exercise.commonMistakes.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader title="Häufige Fehler" />
                <View style={styles.infoCard}>
                  {exercise.commonMistakes.map((mistake, index) => (
                    <View key={`mistake-${index}`} style={styles.stepRow}>
                      <Ionicons name="close-circle-outline" size={s(20)} color={COLORS.error} />
                      <Text style={styles.stepText}>{mistake}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {exercise.safetyNotes ? (
              <View style={styles.section}>
                <View style={styles.safetyCard}>
                  <Ionicons name="shield-checkmark-outline" size={s(20)} color={COLORS.errorLight} />
                  <Text style={styles.safetyText}>{exercise.safetyNotes}</Text>
                </View>
              </View>
            ) : null}

            {exercise.similar.length > 0 ? (
              <View style={styles.section}>
                <SectionHeader title="Ähnliche Übungen" />
                <FlatList
                  horizontal
                  data={exercise.similar}
                  keyExtractor={(item) => item.id}
                  renderItem={({ item }) => (
                    <ExerciseCard card={item} onPress={openLibraryExercise} onToggleFavorite={toggleFavorite} />
                  )}
                  showsHorizontalScrollIndicator={false}
                  style={styles.carouselBleed}
                  contentContainerStyle={styles.carousel}
                />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
