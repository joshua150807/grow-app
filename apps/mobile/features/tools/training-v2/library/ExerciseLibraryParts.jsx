import { useCallback, useRef, useState } from 'react';
import { Alert, Animated, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../../constants/colors';
import { s, sv } from '../../../../constants/layout';
import { setLibraryFavorite } from './exerciseLibraryApi';
import {
  CATEGORY_LABELS,
  EQUIPMENT_GROUPS,
  GOALS,
  MUSCLE_GROUPS,
  cardMuscleText,
  equipmentText,
} from './exerciseLibraryLabels';
import { libraryStyles as styles } from './exerciseLibraryStyles';

/**
 * Image of an exercise (cards get a ~30 KB thumbnail), or a placeholder until the designer's
 * pictures are uploaded. resizeMethod "resize" keeps the decoded bitmap small on Android.
 */
export function ExerciseImage({ card, style, iconSize = s(30), showLabel = true }) {
  const [failed, setFailed] = useState(false);
  if (card?.imageUrl && !failed) {
    return (
      <Image
        source={{ uri: card.imageUrl }}
        style={style}
        resizeMode="cover"
        resizeMethod="resize"
        onError={() => setFailed(true)}
      />
    );
  }
  const icon = card?.category === 'cardio' ? 'heart-outline' : card?.category === 'stretching' || card?.category === 'mobility' ? 'leaf-outline' : 'barbell-outline';
  return (
    <View style={[style, styles.placeholder]} accessibilityLabel="Bild folgt">
      <Ionicons name={icon} size={iconSize} color={COLORS.mutedGold} />
      {showLabel ? <Text style={styles.placeholderLabel}>{CATEGORY_LABELS[card?.category] ?? 'Übung'}</Text> : null}
    </View>
  );
}

export function FavoriteHeart({ active, onPress, style, size = s(17) }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen'}
      accessibilityState={{ selected: Boolean(active) }}
      hitSlop={s(8)}
      onPress={onPress}
      style={style}
    >
      <Ionicons name={active ? 'heart' : 'heart-outline'} size={size} color={active ? COLORS.gold : COLORS.softGold} />
    </Pressable>
  );
}

/** Card for the horizontal carousels (Beliebte Übungen, Zuletzt angesehen). */
export function ExerciseCard({ card, onPress, onToggleFavorite }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.name}
      onPress={() => onPress(card)}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View>
        <ExerciseImage card={card} style={styles.cardImage} />
        {card.hasVideo ? (
          <View style={styles.videoBadge}>
            <Ionicons name="play" size={s(10)} color={COLORS.softGold} />
            <Text style={styles.videoBadgeText}>Video</Text>
          </View>
        ) : null}
        <FavoriteHeart active={card.isFavorite} onPress={() => onToggleFavorite(card)} style={styles.heart} />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardName} numberOfLines={2}>{card.name}</Text>
        <Text style={styles.cardMeta} numberOfLines={1}>{cardMuscleText(card)}</Text>
        <Text style={styles.cardEquipment} numberOfLines={1}>{equipmentText(card.equipment)}</Text>
      </View>
    </Pressable>
  );
}

/** Row for the filtered list. */
export function ExerciseRow({ card, onPress, onToggleFavorite }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.name}
      onPress={() => onPress(card)}
      style={({ pressed }) => [styles.row, pressed && styles.cardPressed]}
    >
      <ExerciseImage card={card} style={styles.rowImage} iconSize={s(22)} showLabel={false} />
      <View style={styles.rowBody}>
        <Text style={styles.cardName} numberOfLines={2}>{card.name}</Text>
        <Text style={styles.cardMeta} numberOfLines={1}>{cardMuscleText(card)}</Text>
        <Text style={styles.cardEquipment} numberOfLines={1}>
          {equipmentText(card.equipment, 3)}{card.hasVideo ? '  ·  Video' : ''}
        </Text>
      </View>
      <FavoriteHeart active={card.isFavorite} onPress={() => onToggleFavorite(card)} style={styles.rowHeart} size={s(20)} />
    </Pressable>
  );
}

export function SectionHeader({ title, actionLabel, onAction }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {actionLabel ? (
        <Text accessibilityRole="button" onPress={onAction} style={styles.sectionLink}>{actionLabel}</Text>
      ) : null}
    </View>
  );
}

export function LibraryState({ loading, error, onRetry, emptyText }) {
  if (loading) return <View style={styles.stateBox}><Text style={styles.stateText}>Lädt …</Text></View>;
  if (error) {
    return (
      <View style={styles.stateBox}>
        <Text style={styles.errorText}>{error}</Text>
        {onRetry ? (
          <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryButton}>
            <Text style={styles.retryText}>Erneut versuchen</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  return emptyText ? <View style={styles.stateBox}><Text style={styles.stateText}>{emptyText}</Text></View> : null;
}

/**
 * Optimistic heart: flips the card everywhere `update` reaches, calls the API and flips back with a
 * message when that fails. Taps on an exercise that is still saving are ignored.
 */
export function useFavoriteToggle(update) {
  const pending = useRef(new Set());
  return useCallback(async (card) => {
    if (!card?.id || pending.current.has(card.id)) return;
    const next = !card.isFavorite;
    pending.current.add(card.id);
    update(card.id, next);
    try {
      await setLibraryFavorite(card.id, next);
    } catch {
      update(card.id, !next);
      Alert.alert('Favorit nicht gespeichert', 'Bitte versuche es gleich noch einmal.');
    } finally {
      pending.current.delete(card.id);
    }
  }, [update]);
}

/** Applies a favorite change to a list of cards. */
export function withFavorite(cards, id, isFavorite) {
  return Array.isArray(cards) ? cards.map((card) => (card.id === id ? { ...card, isFavorite } : card)) : cards;
}

function ChipGroup({ options, value, onChange }) {
  return (
    <View style={styles.chipRow}>
      {options.map((option) => {
        const active = value === option.key;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(active ? null : option.key)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Filter sheet: one muscle group, one equipment group, one goal, favorites only. */
export function LibraryFilterSheet({ visible, value, onApply, onClose }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(value ?? {});
  const set = (key) => (next) => setDraft((current) => ({ ...current, [key]: next }));
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onShow={() => setDraft(value ?? {})}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Filter schließen">
        <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, sv(16)) + sv(8) }]} onPress={() => undefined}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.sheetTitle}>Filter</Text>
            <Text style={styles.sheetLabel}>Muskelgruppe</Text>
            <ChipGroup options={MUSCLE_GROUPS} value={draft.muscleGroup ?? null} onChange={set('muscleGroup')} />
            <Text style={styles.sheetLabel}>Equipment</Text>
            <ChipGroup options={EQUIPMENT_GROUPS} value={draft.equipmentGroup ?? null} onChange={set('equipmentGroup')} />
            <Text style={styles.sheetLabel}>Ziel</Text>
            <ChipGroup options={GOALS} value={draft.goal ?? null} onChange={set('goal')} />
            <Text style={styles.sheetLabel}>Sonstiges</Text>
            <ChipGroup
              options={[{ key: 'favorites', label: 'Nur Favoriten' }]}
              value={draft.favorites ? 'favorites' : null}
              onChange={(next) => setDraft((current) => ({ ...current, favorites: next === 'favorites' }))}
            />
            <View style={styles.sheetActions}>
              <Pressable accessibilityRole="button" onPress={() => setDraft({})} style={styles.sheetButton}>
                <Text style={styles.sheetButtonText}>Zurücksetzen</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => onApply(draft)}
                style={[styles.sheetButton, styles.sheetButtonPrimary]}
              >
                <Text style={[styles.sheetButtonText, styles.sheetButtonTextPrimary]}>Anzeigen</Text>
              </Pressable>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * Big image on the detail page: the thumbnail (already in the image cache from the card) shows at
 * once, the full image fades in over it when loaded. Without any image: the placeholder.
 */
export function ExerciseDetailImage({ exercise, style }) {
  const [fullFailed, setFullFailed] = useState(false);
  const [fullLoaded, setFullLoaded] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  const thumb = exercise?.thumbUrl ?? null;
  const full = fullFailed ? null : exercise?.imageUrl ?? null;
  if (!thumb && !full) return <ExerciseImage card={exercise} style={style} iconSize={s(54)} />;
  return (
    <View style={style}>
      {thumb && !fullLoaded ? (
        <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={1} />
      ) : null}
      {full ? (
        <Animated.Image
          source={{ uri: full }}
          style={[StyleSheet.absoluteFill, { opacity }]}
          resizeMode="cover"
          onError={() => setFullFailed(true)}
          onLoad={() => {
            Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start(() => setFullLoaded(true));
          }}
        />
      ) : null}
    </View>
  );
}
