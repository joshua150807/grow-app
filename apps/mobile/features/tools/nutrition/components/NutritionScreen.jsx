import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { COLORS } from '../../../../constants/colors';
import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from './NutritionPressable';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { NUTRITION_IMAGES } from '../utils/nutritionImages';
import { FrameBackground } from './NutritionFrame';
import NutritionTabs from './NutritionTabs';

export function IconButton({ icon, onPress, label, family = 'ion', disabled = false }) {
  const Icon = family === 'mci' ? MaterialCommunityIcons : Ionicons;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      frame="pill"
      frameRadius={13}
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

const HEROES = {
  bowl: { source: NUTRITION_IMAGES.heroBowl, textInset: s(122), style: { right: -s(16), top: s(38), width: s(158), height: s(73) } },
  shaker: { source: NUTRITION_IMAGES.headerShaker, textInset: s(98), style: { right: -s(20), top: -s(4), width: s(168), height: s(108) } },
  mountains: { source: NUTRITION_IMAGES.headerMountains, style: { left: 0, right: 0, top: sv(26), width: '100%', height: s(98) } },
  galaxy: { source: NUTRITION_IMAGES.galaxy, style: { right: 0, top: -sv(10), width: s(150), height: s(108) } },
};

function MountainLogo() {
  return (
    <Svg width={s(40)} height={s(20)} viewBox="0 0 40 20">
      <Path d="M1 19 L10 8 L14 12 L20 2 L27 11 L30 8 L39 19 M14 12 L10 19 M20 2 L23 13 L27 11" stroke={N.gold} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** Weicher lila Schein hinter der Kopfzeile. */
function HeaderGlow() {
  return (
    <Svg width="100%" height={sv(330)} style={styles.glow}>
      <Defs>
        <RadialGradient id="headerGlow" cx="68%" cy="10%" rx="75%" ry="80%">
          <Stop offset="0" stopColor="#5A1670" stopOpacity={0.62} />
          <Stop offset="0.5" stopColor="#35093F" stopOpacity={0.3} />
          <Stop offset="1" stopColor="#0A0310" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#headerGlow)" />
    </Svg>
  );
}

/**
 * Rahmen aller Ernährungs-Screens: Hintergrund, Kopfzeile (Zurück, GROW, Aktionen), großer Titel
 * mit Icon und optional die Bereichs-Tabs (Übersicht / Tagebuch / Rezepte / Planer / Analyse).
 * `hero` legt ein Bild hinter den Titel, `centered` stellt Icon und Titel mittig (Kamera-Screens).
 */
export default function NutritionScreen({
  title,
  subtitle,
  icon,
  iconFamily = 'ion',
  activeTab = null,
  tabs = null,
  hero = 'galaxy',
  centered = false,
  iconFrame = 'circle',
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

  const heroConfig = hero ? HEROES[hero] : null;

  const header = (
    <>
      <View style={[styles.head, { paddingTop: insets.top + sv(6) }]}>
        {heroConfig && title ? (
          <View style={[styles.heroLayer, { top: insets.top + sv(6) }]} pointerEvents="none">
            <Image source={heroConfig.source} style={[styles.hero, heroConfig.style]} resizeMode="stretch" />
          </View>
        ) : null}
        <View style={styles.topBar}>
          <View style={styles.brandWrap} pointerEvents="none">
            {activeTab === 'overview' ? null : <MountainLogo />}
            <Text style={styles.brand}>GROW</Text>
          </View>
          <IconButton icon="chevron-back" label="Zurück" onPress={onBack ?? (() => router.back())} />
          <View style={styles.actions}>
            {actions.map((action) => (
              <IconButton key={action.label} {...action} />
            ))}
          </View>
        </View>
        {title && centered ? (
          <View style={styles.centered}>
            <View style={styles.centeredTitle}>
              {icon ? <Icon name={icon} size={s(30)} color={N.gold} /> : null}
              <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
            </View>
            {subtitle ? <Text style={[styles.subtitle, styles.subtitleCentered]}>{subtitle}</Text> : null}
          </View>
        ) : null}
        {title && !centered ? (
          <View style={styles.titleRow}>
            {icon ? (
              <View style={[styles.titleIcon, iconFrame === 'none' && styles.titleIconBare]}>
                {iconFrame === 'none' ? null : <FrameBackground variant="card" radius={iconFrame === 'square' ? 14 : 27} />}
                <Icon name={icon} size={s(iconFrame === 'none' ? 46 : 28)} color={N.gold} />
              </View>
            ) : null}
            <View style={[styles.titleText, heroConfig?.textInset ? { marginRight: heroConfig.textInset } : null]}>
              <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
          </View>
        ) : null}
      </View>
      {tabs}
      {activeTab ? <NutritionTabs active={activeTab} /> : null}
    </>
  );

  return (
    <View style={nutritionStyles.screen}>
      <HeaderGlow />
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
    </View>
  );
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  head: {
    gap: sv(10),
  },
  heroLayer: {
    position: 'absolute',
    left: -s(16),
    right: -s(16),
    height: 0,
  },
  hero: {
    position: 'absolute',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    color: '#F5D9A6',
    fontSize: sf(20),
    fontWeight: '500',
    letterSpacing: s(10),
    marginRight: -s(10),
  },
  actions: {
    flexDirection: 'row',
    gap: s(8),
  },
  iconButton: {
    width: s(40),
    height: s(40),
    borderRadius: s(13),
    backgroundColor: '#0A0610',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    minHeight: sv(62),
  },
  titleIcon: {
    width: s(54),
    height: s(54),
    borderRadius: s(27),
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleIconBare: {
    width: s(48),
  },
  titleText: {
    flex: 1,
  },
  title: {
    color: N.text,
    fontSize: sf(28),
    fontWeight: '800',
    flexShrink: 1,
  },
  subtitle: {
    color: N.textSoft,
    fontSize: sf(13.5),
    marginTop: sv(2),
  },
  centered: {
    alignItems: 'center',
    gap: sv(3),
  },
  centeredTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
  },
  subtitleCentered: {
    textAlign: 'center',
    maxWidth: s(300),
  },
  fill: {
    flex: 1,
  },
});
