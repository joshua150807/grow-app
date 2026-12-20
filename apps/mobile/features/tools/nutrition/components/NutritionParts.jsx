import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { s, sf, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { formatDecimal, formatInt, MEAL_ICONS, progress } from '../utils/nutritionFormat';

/** Icons der Makros, wie im Design (Bizeps, Ähre, Tropfen, Blatt). */
export const MACRO_ICONS = {
  kcal: { family: 'ion', name: 'flame-outline' },
  protein: { family: 'mci', name: 'arm-flex-outline' },
  carbs: { family: 'mci', name: 'barley' },
  fat: { family: 'ion', name: 'water-outline' },
  fiber: { family: 'ion', name: 'leaf-outline' },
  water: { family: 'mci', name: 'cup-water' },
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
            <Stop offset="0" stopColor="#FFE3A3" />
            <Stop offset="1" stopColor={N.goldDeep} />
          </LinearGradient>
        </Defs>
        <Circle cx={center} cy={center} r={radius} stroke={N.purpleSoft} strokeOpacity={0.45} strokeWidth={s(stroke)} fill="rgba(10,6,14,0.75)" />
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

/** Kachel "Protein 150 / 200 g – 75 %". */
export function MacroTile({ macro, label, value, goal, unit = 'g' }) {
  const pct = goal > 0 ? Math.round((value / goal) * 100) : 0;
  return (
    <View style={styles.macroTile}>
      <MacroIcon macro={macro} size={22} />
      <Text style={styles.macroLabel} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
      <Text style={styles.macroValue} numberOfLines={1} adjustsFontSizeToFit>
        {formatInt(value)} / {formatInt(goal)} {unit}
      </Text>
      <ProgressBar value={goal > 0 ? value / goal : 0} height={6} style={styles.macroBar} />
      <Text style={styles.macroPct}>{pct} %</Text>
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
    { macro: 'kcal', value: `${formatInt(totals?.kcal)} kcal`, label: null },
    { macro: 'protein', value: `${formatInt(totals?.protein_g)} g`, label: 'Protein' },
    { macro: 'carbs', value: `${formatInt(totals?.carbs_g)} g`, label: 'Kohlenhydrate' },
    { macro: 'fat', value: `${formatInt(totals?.fat_g)} g`, label: 'Fett' },
  ];
  return (
    <View style={styles.summary}>
      {cells.map((cell, index) => (
        <View key={cell.macro} style={[styles.summaryCell, index > 0 && styles.summaryCellBorder]}>
          <MacroIcon macro={cell.macro} size={compact ? 18 : 22} />
          <View>
            <Text style={[styles.summaryValue, compact && styles.summaryValueCompact]} numberOfLines={1} adjustsFontSizeToFit>{cell.value}</Text>
            {cell.label ? <Text style={styles.summaryLabel} numberOfLines={1} adjustsFontSizeToFit>{cell.label}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Bild eines Lebensmittels/Rezepts, sonst ein Icon (Mahlzeit oder Besteck). */
export function FoodThumb({ uri, meal, size = 64, icon }) {
  return (
    <View style={[nutritionStyles.thumb, { width: s(size), height: s(size) }]}>
      {uri ? (
        <Image source={{ uri }} style={nutritionStyles.thumbImage} resizeMode="cover" />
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
export function ActionTile({ icon, iconFamily = 'ion', title, subtitle, onPress, highlighted = false }) {
  const Icon = iconFamily === 'mci' ? MaterialCommunityIcons : Ionicons;
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.actionTile, highlighted && styles.actionTileHighlighted]}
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
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            style={[styles.segmentItem, selected && styles.segmentItemActive]}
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
    backgroundColor: N.card,
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: N.goldBorder,
    paddingVertical: sv(10),
    paddingHorizontal: s(8),
  },
  macroLabel: {
    color: N.text,
    fontSize: sf(13),
    fontWeight: '700',
  },
  macroValue: {
    color: N.text,
    fontSize: sf(13.5),
  },
  macroBar: {
    marginTop: sv(4),
  },
  macroPct: {
    alignSelf: 'flex-end',
    color: N.textSoft,
    fontSize: sf(11.5),
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  summaryCell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: s(6),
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
    fontSize: sf(13.5),
  },
  summaryLabel: {
    color: N.textDim,
    fontSize: sf(11),
  },
  actionTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: sv(5),
    minHeight: sv(92),
    backgroundColor: N.card,
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: N.goldBorder,
    paddingVertical: sv(12),
    paddingHorizontal: s(8),
  },
  actionTileHighlighted: {
    borderColor: N.goldBright,
    shadowColor: N.goldBright,
    shadowOpacity: 0.5,
    shadowRadius: s(12),
    shadowOffset: { width: 0, height: 0 },
  },
  actionTitle: {
    color: N.text,
    fontSize: sf(14.5),
    fontWeight: '700',
    textAlign: 'center',
  },
  actionSubtitle: {
    color: N.textSoft,
    fontSize: sf(11.5),
    textAlign: 'center',
  },
  segment: {
    flexDirection: 'row',
    borderRadius: s(26),
    borderWidth: 1,
    borderColor: N.goldBorderSoft,
    backgroundColor: 'rgba(10,6,14,0.65)',
    padding: s(4),
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    gap: s(5),
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: sv(9),
    borderRadius: s(22),
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segmentItemActive: {
    borderColor: N.gold,
    backgroundColor: N.goldFill,
  },
  segmentText: {
    color: N.textSoft,
    fontSize: sf(14),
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
