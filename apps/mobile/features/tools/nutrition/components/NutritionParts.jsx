import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from './NutritionPressable';
import GlowCard, { FrameBackground } from './NutritionFrame';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { formatDecimal, formatInt, MEAL_ICONS, progress } from '../utils/nutritionFormat';
import { NUTRITION_IMAGES } from '../utils/nutritionImages';

/** Icons der Makros, wie im Design (Bizeps, Ähre, Tropfen, Blatt). */
export const MACRO_ICONS = {
  kcal: { family: 'mci', name: 'fire' },
  protein: { family: 'mci', name: 'arm-flex-outline' },
  carbs: { family: 'mci', name: 'barley' },
  fat: { family: 'ion', name: 'water-outline' },
  fiber: { family: 'ion', name: 'leaf-outline' },
  water: { family: 'mci', name: 'cup-water' },
  goal: { family: 'mci', name: 'bullseye-arrow' },
  weight: { family: 'mci', name: 'scale-bathroom' },
  training: { family: 'mci', name: 'dumbbell' },
};

export function MacroIcon({ macro, size = 20, color = N.gold }) {
  const config = MACRO_ICONS[macro] ?? MACRO_ICONS.kcal;
  const Icon = config.family === 'mci' ? MaterialCommunityIcons : Ionicons;
  return <Icon name={config.name} size={s(size)} color={color} />;
}

/** Fortschrittsring (SVG), Gold mit Verlauf. */
export function Ring({ value, size = 170, stroke = 12, children }) {
  const radius = (s(size) - s(stroke)) / 2;
  const circumference = 2 * Math.PI * radius;
  const fraction = Math.max(0, Math.min(1, value));
  const center = s(size) / 2;
  return (
    <View style={{ width: s(size), height: s(size), alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={s(size)} height={s(size)} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="ringGold" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFDDA0" />
            <Stop offset="1" stopColor="#E39C56" />
          </LinearGradient>
        </Defs>
        <Circle cx={center} cy={center} r={radius} stroke="#5B1F78" strokeOpacity={0.75} strokeWidth={s(stroke)} fill="#07030B" />
        <Circle cx={center} cy={center} r={radius + s(stroke) / 2 - 0.5} stroke={N.goldDeep} strokeOpacity={0.5} strokeWidth={1} fill="none" />
        {fraction > 0 ? (
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke="url(#ringGold)"
            strokeWidth={s(stroke)}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={circumference * (1 - fraction)}
            transform={`rotate(-90 ${center} ${center})`}
          />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

export function ProgressBar({ value, height = 8, color = N.goldBright, style }) {
  return (
    <View style={[styles.track, { height: s(height), borderRadius: s(height) }, style]}>
      <View style={[styles.fill, { width: `${Math.round(progress(value, 1) * 100)}%`, backgroundColor: color, borderRadius: s(height) }]} />
    </View>
  );
}

/** Große Karte mit Ring in der Mitte, je einem Wert links und rechts und den Bergen dahinter. */
export function RingCard({ value, left, right, children }) {
  return (
    <GlowCard style={styles.ringCard} radius={18}>
      <Image source={NUTRITION_IMAGES.mountainsLeft} style={[styles.mountains, styles.mountainsLeft]} resizeMode="stretch" />
      <Image source={NUTRITION_IMAGES.mountainsRight} style={[styles.mountains, styles.mountainsRight]} resizeMode="stretch" />
      <RingSide {...left} />
      <Ring value={value} size={146} stroke={11}>{children}</Ring>
      <RingSide {...right} />
    </GlowCard>
  );
}

function RingSide({ label, value, unit, labelBelow = false }) {
  const title = <Text style={styles.ringSideLabel}>{label}</Text>;
  return (
    <View style={styles.ringSide}>
      {labelBelow ? null : title}
      <Text style={styles.ringSideValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}{unit ? <Text style={styles.ringSideUnit}> {unit}</Text> : null}
      </Text>
      {labelBelow ? title : null}
    </View>
  );
}

/** Kleine Kachel mit Icon, Wert und Beschriftung (vier in einer Reihe). */
export function StatTile({ macro, value, label }) {
  return (
    <View style={styles.statTile}>
      <FrameBackground variant="tile" radius={16} />
      <MacroIcon macro={macro} size={25} />
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
    </View>
  );
}

/** Kachel "Protein 150 / 200 g – 75 %". */
export function MacroTile({ macro, label, value, goal, unit = 'g' }) {
  const pct = goal > 0 ? Math.round((value / goal) * 100) : 0;
  return (
    <View style={styles.macroTile}>
      <FrameBackground variant="tile" radius={16} />
      <MacroIcon macro={macro} size={23} />
      <Text style={styles.macroLabel} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
      <Text style={styles.macroValue} numberOfLines={1} adjustsFontSizeToFit>
        <Text style={styles.strong}>{formatInt(value)}</Text> / {formatInt(goal)} {unit}
      </Text>
      <View style={styles.macroFooter}>
        <ProgressBar value={goal > 0 ? value / goal : 0} height={6} style={styles.macroBar} />
        <Text style={styles.macroPct}>{pct} %</Text>
      </View>
    </View>
  );
}

/** Zeile "520 kcal | 40 g Protein | 62 g KH | 12 g Fett". */
export function MacroLine({ kcal, protein, carbs, fat, style }) {
  const parts = [
    `${formatInt(kcal)} kcal`,
    `${formatInt(protein)} g Protein`,
    `${formatInt(carbs)} g KH`,
    `${formatInt(fat)} g Fett`,
  ];
  return <Text style={[nutritionStyles.macroLineText, style]}>{parts.join('  |  ')}</Text>;
}

/** Vier Werte nebeneinander (kcal, Protein, KH, Fett) mit Icons, z. B. für Tageskarten. */
export function MacroSummary({ totals, compact = false }) {
  const cells = [
    { macro: 'kcal', value: formatInt(totals?.kcal), label: 'kcal' },
    { macro: 'protein', value: `${formatInt(totals?.protein_g)} g`, label: 'Protein' },
    { macro: 'carbs', value: `${formatInt(totals?.carbs_g)} g`, label: 'KH' },
    { macro: 'fat', value: `${formatInt(totals?.fat_g)} g`, label: 'Fett' },
  ];
  return (
    <View style={styles.summary}>
      {cells.map((cell, index) => (
        <View key={cell.macro} style={[styles.summaryCell, index > 0 && styles.summaryCellBorder]}>
          <MacroIcon macro={cell.macro} size={compact ? 20 : 24} />
          <Text style={[styles.summaryValue, compact && styles.summaryValueCompact]} numberOfLines={1} adjustsFontSizeToFit>{cell.value}</Text>
          <Text style={styles.summaryLabel} numberOfLines={1} adjustsFontSizeToFit>{cell.label}</Text>
        </View>
      ))}
    </View>
  );
}

/** Bild eines Lebensmittels/Rezepts, sonst ein Icon (Mahlzeit oder Besteck). */
export function FoodThumb({ source, meal, size = 64, icon }) {
  return (
    <View style={[nutritionStyles.thumb, { width: s(size), height: s(size) }]}>
      {source ? (
        <Image source={source} style={nutritionStyles.thumbImage} resizeMode="cover" />
      ) : (
        <Ionicons name={icon ?? (meal ? MEAL_ICONS[meal] : 'restaurant-outline')} size={s(size * 0.42)} color={N.gold} />
      )}
    </View>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <View style={nutritionStyles.errorBanner}>
      <Ionicons name="alert-circle-outline" size={s(18)} color={N.red} />
      <Text style={nutritionStyles.errorText}>{message}</Text>
      {onRetry ? (
        <PressableScale onPress={onRetry} activeScale={0.95} hitSlop={s(8)}>
          <Text style={nutritionStyles.sectionAction}>Erneut</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** Große Kachel mit Icon, Titel und Untertitel (Schnellaktionen, Tools). */
export function ActionTile({ icon, iconFamily = 'ion', title, subtitle, onPress, highlighted = false, galaxy = false }) {
  const Icon = iconFamily === 'mci' ? MaterialCommunityIcons : Ionicons;
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.actionTile, highlighted && styles.actionTileHighlighted]}
      frame={highlighted ? 'strong' : 'tile'}
      frameRadius={16}
      galaxy={galaxy}
      activeScale={0.97}
      haptic="light"
      accessibilityRole="button"
    >
      <Icon name={icon} size={s(30)} color={N.gold} />
      <Text style={styles.actionTitle} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
      {subtitle ? <Text style={styles.actionSubtitle} numberOfLines={2}>{subtitle}</Text> : null}
    </PressableScale>
  );
}

export function SegmentedControl({ options, value, onChange }) {
  return (
    <View style={styles.segment}>
      <FrameBackground variant="pill" radius={26} />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            style={[styles.segmentItem, selected && styles.segmentItemActive]}
            frame={selected ? 'active' : null}
            frameRadius={22}
            onPress={() => onChange(option.value)}
            activeScale={0.97}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            {option.icon ? <Ionicons name={option.icon} size={s(16)} color={selected ? N.goldBright : N.textSoft} /> : null}
            <Text style={[styles.segmentText, selected && styles.segmentTextActive]} numberOfLines={1} adjustsFontSizeToFit>{option.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

export function KcalValue({ value, size = 34 }) {
  return (
    <Text style={[styles.kcalValue, { fontSize: sf(size) }]}>
      {formatInt(value)}
      <Text style={styles.kcalUnit}> kcal</Text>
    </Text>
  );
}

export function GramsValue({ value }) {
  return <Text style={styles.gramsValue}>{formatDecimal(value, { keepZero: false })} g</Text>;
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    backgroundColor: N.track,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
  macroTile: {
    flex: 1,
    alignItems: 'center',
    gap: sv(3),
    backgroundColor: '#0A0510',
    borderRadius: s(16),
    shadowColor: '#E39A45',
    shadowOpacity: 0.28,
    shadowRadius: s(6),
    shadowOffset: { width: 0, height: 0 },
    paddingVertical: sv(10),
    paddingHorizontal: s(6),
  },
  macroLabel: {
    color: N.text,
    fontSize: sf(11.5),
    fontWeight: '600',
  },
  macroValue: {
    color: N.textSoft,
    fontSize: sf(12),
  },
  strong: {
    color: N.text,
    fontWeight: '700',
  },
  macroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: s(4),
    marginTop: sv(3),
  },
  macroBar: {
    flex: 1,
  },
  macroPct: {
    color: N.textSoft,
    fontSize: sf(10.5),
  },
  ringCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: sv(9),
    paddingHorizontal: s(6),
  },
  mountains: {
    position: 'absolute',
    bottom: 2,
    width: '36%',
    height: '46%',
  },
  mountainsLeft: {
    left: 3,
  },
  mountainsRight: {
    right: 3,
  },
  ringSide: {
    flex: 1,
    alignItems: 'center',
    gap: sv(2),
    marginBottom: sv(26),
  },
  ringSideLabel: {
    color: N.textSoft,
    fontSize: sf(13.5),
  },
  ringSideValue: {
    color: N.text,
    fontSize: sf(22),
    fontWeight: '800',
  },
  ringSideUnit: {
    color: N.textSoft,
    fontSize: sf(12.5),
    fontWeight: '400',
  },
  statTile: {
    flex: 1,
    alignItems: 'center',
    gap: sv(3),
    backgroundColor: '#0A0510',
    borderRadius: s(16),
    paddingVertical: sv(11),
    paddingHorizontal: s(4),
    shadowColor: '#E39A45',
    shadowOpacity: 0.28,
    shadowRadius: s(6),
    shadowOffset: { width: 0, height: 0 },
  },
  statValue: {
    color: N.text,
    fontSize: sf(15),
    fontWeight: '700',
  },
  statLabel: {
    color: N.textSoft,
    fontSize: sf(11.5),
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryCell: {
    flex: 1,
    alignItems: 'center',
    gap: sv(1),
    paddingHorizontal: s(4),
  },
  summaryCellBorder: {
    borderLeftWidth: 1,
    borderLeftColor: N.goldBorderSoft,
  },
  summaryValue: {
    color: N.text,
    fontSize: sf(15),
    fontWeight: '700',
  },
  summaryValueCompact: {
    fontSize: sf(15),
  },
  summaryLabel: {
    color: N.textDim,
    fontSize: sf(11.5),
  },
  actionTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: sv(5),
    minHeight: sv(80),
    backgroundColor: '#0A0510',
    borderRadius: s(16),
    shadowColor: '#E39A45',
    shadowOpacity: 0.28,
    shadowRadius: s(6),
    shadowOffset: { width: 0, height: 0 },
    paddingVertical: sv(11),
    paddingHorizontal: s(5),
  },
  actionTileHighlighted: {
    shadowColor: '#F0A24A',
    shadowOpacity: 0.6,
    shadowRadius: s(12),
    shadowOffset: { width: 0, height: 0 },
  },
  actionTitle: {
    color: N.text,
    fontSize: sf(12),
    fontWeight: '700',
    textAlign: 'center',
  },
  actionSubtitle: {
    color: N.textSoft,
    fontSize: sf(11),
    textAlign: 'center',
  },
  segment: {
    flexDirection: 'row',
    borderRadius: s(26),
    padding: s(3),
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    gap: s(5),
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: sv(9),
    borderRadius: s(22),
  },
  segmentItemActive: {
    backgroundColor: '#3A2210',
    shadowColor: '#F0A24A',
    shadowOpacity: 0.5,
    shadowRadius: s(7),
    shadowOffset: { width: 0, height: 0 },
  },
  segmentText: {
    color: N.textSoft,
    fontSize: sf(13.5),
  },
  segmentTextActive: {
    color: N.text,
    fontWeight: '700',
  },
  kcalValue: {
    color: N.text,
    fontWeight: '800',
  },
  kcalUnit: {
    fontSize: sf(17),
    fontWeight: '400',
  },
  gramsValue: {
    color: N.text,
    fontSize: sf(16),
    fontWeight: '700',
  },
});
