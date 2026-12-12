import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { RECOMMENDATIONS_PAGE_BG } from '../../../../constants/toolAssets';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationsStyles';

// Einfacher Verlauf ins Schwarz ohne zusätzliche Gradient-Library.
const FADE_STEPS = StyleSheet.create({
  s1: { opacity: 0.15 },
  s2: { opacity: 0.35 },
  s3: { opacity: 0.55 },
  s4: { opacity: 0.75 },
  s5: { opacity: 0.92 },
});

export default function RecommendationsHero({
  savedCount,
  viewedCount,
  completedCount,
  onPressSaved,
  onPressViewed,
  onPressCompleted,
}) {
  return (
    <View style={styles.hero}>
      {/* Hintergrundbild so beschnitten, dass der Kompass rechts oben sitzt */}
      <Image source={RECOMMENDATIONS_PAGE_BG} style={styles.heroImage} resizeMode="cover" />
      <View style={styles.heroShade} />
      <View style={styles.heroFade} pointerEvents="none">
        {Object.entries(FADE_STEPS).map(([key, stepStyle]) => (
          <View key={key} style={[styles.heroFadeStep, stepStyle]} />
        ))}
      </View>

      <View style={styles.heroContent}>
        <Text style={styles.kicker}>GROW EMPFEHLUNGEN</Text>
        <Text style={styles.title}>{'Wissen.\nInspiration.\nWeiterkommen.'}</Text>
        <Text style={styles.subtitle}>
          Kuratierte Bücher, Podcasts, Videos, Dokus und Produkte für dein Wachstum.
        </Text>

        <View style={styles.statsRow}>
          {/* Einziger Weg zu den gespeicherten Empfehlungen, deshalb klar als Button erkennbar. */}
          <Pressable
            onPress={onPressSaved}
            hitSlop={12}
            style={({ pressed }) => [styles.statItem, pressed && styles.statItemPressed]}
            accessibilityRole="button"
            accessibilityLabel={`${savedCount} gespeichert, gespeicherte Empfehlungen öffnen`}
          >
            <Ionicons name="bookmark-outline" size={17} color={REC_THEME.gold} />
            <View>
              <Text style={styles.statValue}>{savedCount}</Text>
              <Text style={styles.statLabel}>Gespeichert</Text>
            </View>
            <Ionicons name="chevron-forward" size={14} color={REC_THEME.gold} />
          </Pressable>
          <View style={styles.statDivider} />
          <Pressable
            onPress={onPressViewed}
            hitSlop={12}
            style={({ pressed }) => [styles.statItem, pressed && styles.statItemPressed]}
            accessibilityRole="button"
            accessibilityLabel={`${viewedCount} angesehen, angesehene Empfehlungen öffnen`}
          >
            <Ionicons name="eye-outline" size={17} color={REC_THEME.gold} />
            <View>
              <Text style={styles.statValue}>{viewedCount}</Text>
              <Text style={styles.statLabel}>Angesehen</Text>
            </View>
          </Pressable>
          <View style={styles.statDivider} />
          <Pressable
            onPress={onPressCompleted}
            hitSlop={12}
            style={({ pressed }) => [styles.statItem, pressed && styles.statItemPressed]}
            accessibilityRole="button"
            accessibilityLabel={`${completedCount} erledigt, erledigte Empfehlungen öffnen`}
          >
            <Ionicons name="checkmark-circle-outline" size={17} color={REC_THEME.gold} />
            <View>
              <Text style={styles.statValue}>{completedCount}</Text>
              <Text style={styles.statLabel}>Erledigt</Text>
            </View>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
