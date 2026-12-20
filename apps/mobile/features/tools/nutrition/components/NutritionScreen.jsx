import { ImageBackground, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../../constants/colors';
import { s, sf, sv } from '../../../../constants/layout';
import { TRAINING_PAGE_BG } from '../../../../constants/toolAssets';
import PressableScale from '../../../../components/ui/PressableScale';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import NutritionTabs from './NutritionTabs';

export function IconButton({ icon, onPress, label, family = 'ion', disabled = false }) {
  const Icon = family === 'mci' ? MaterialCommunityIcons : Ionicons;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      style={[styles.iconButton, disabled && nutritionStyles.disabled]}
      activeScale={0.94}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={s(6)}
    >
      <Icon name={icon} size={s(21)} color={N.gold} />
    </PressableScale>
  );
}

/**
 * Rahmen aller Ernährungs-Screens: Hintergrund, Kopfzeile (Zurück, GROW, Aktionen), großer Titel
 * mit Icon und optional die Bereichs-Tabs (Übersicht / Tagebuch / Rezepte / Planer / Analyse).
 */
export default function NutritionScreen({
  title,
  subtitle,
  icon,
  iconFamily = 'ion',
  activeTab = null,
  actions = [],
  onBack,
  refreshing = false,
  onRefresh,
  scroll = true,
  children,
  footer = null,
}) {
  const insets = useSafeAreaInsets();
  const Icon = iconFamily === 'mci' ? MaterialCommunityIcons : Ionicons;

  const header = (
    <>
      <View style={[styles.topBar, { paddingTop: insets.top + sv(6) }]}>
        <IconButton icon="chevron-back" label="Zurück" onPress={onBack ?? (() => router.back())} />
        <Text style={styles.brand}>G R O W</Text>
        <View style={styles.actions}>
          {actions.map((action) => (
            <IconButton key={action.label} {...action} />
          ))}
          {actions.length === 0 ? <View style={styles.iconPlaceholder} /> : null}
        </View>
      </View>
      {title ? (
        <View style={styles.titleRow}>
          {icon ? (
            <View style={styles.titleIcon}>
              <Icon name={icon} size={s(26)} color={N.gold} />
            </View>
          ) : null}
          <View style={styles.titleText}>
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
        </View>
      ) : null}
      {activeTab ? <NutritionTabs active={activeTab} /> : null}
    </>
  );

  return (
    <ImageBackground
      source={TRAINING_PAGE_BG}
      style={nutritionStyles.screen}
      imageStyle={nutritionStyles.backgroundImage}
      resizeMode="cover"
    >
      <View style={nutritionStyles.pageOverlay} pointerEvents="none" />
      <View style={styles.nebula} pointerEvents="none" />
      {scroll ? (
        <ScrollView
          contentContainerStyle={nutritionStyles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? (
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.gold} />
          ) : undefined}
        >
          {header}
          {children}
        </ScrollView>
      ) : (
        <View style={[nutritionStyles.content, styles.fill]}>
          {header}
          {children}
        </View>
      )}
      {footer}
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  nebula: {
    position: 'absolute',
    top: -sv(80),
    right: -s(80),
    width: s(320),
    height: s(320),
    borderRadius: s(160),
    backgroundColor: N.purpleGlow,
    opacity: 0.7,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: {
    color: N.gold,
    fontSize: sf(22),
    fontWeight: '500',
    letterSpacing: s(6),
  },
  actions: {
    flexDirection: 'row',
    gap: s(10),
    minWidth: s(40),
    justifyContent: 'flex-end',
  },
  iconButton: {
    width: s(42),
    height: s(42),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: N.goldBorder,
    backgroundColor: 'rgba(10,6,14,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPlaceholder: {
    width: s(42),
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginTop: sv(4),
  },
  titleIcon: {
    width: s(52),
    height: s(52),
    borderRadius: s(26),
    borderWidth: 1,
    borderColor: N.goldBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,6,14,0.6)',
  },
  titleText: {
    flex: 1,
  },
  title: {
    color: N.text,
    fontSize: sf(31),
    fontWeight: '800',
  },
  subtitle: {
    color: N.textSoft,
    fontSize: sf(14),
    marginTop: sv(2),
  },
  fill: {
    flex: 1,
  },
});
