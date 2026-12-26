import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { s, sf, sv } from '../../../../constants/layout';
import { N, nutritionStyles } from '../styles/nutritionStyles';
import { MACRO_COLORS } from '../utils/nutritionAnalytics';
import { formatDecimal, formatInt, shortDate, weekdayShort } from '../utils/nutritionFormat';

const SEGMENTS = [
  { key: 'protein', label: 'Protein', grams: 'protein_g' },
  { key: 'carbs', label: 'Kohlenhydrate', grams: 'carbs_g' },
  { key: 'fat', label: 'Fett', grams: 'fat_g' },
];

const GAP = 2;

/** Durchschnittswerte neben dem Diagramm, zugleich die Farblegende. */
export function AverageLegend({ average }) {
  const kcalPer = { protein: 4, carbs: 4, fat: 9 };
  const total = SEGMENTS.reduce((sum, segment) => sum + (average?.[segment.grams] ?? 0) * kcalPer[segment.key], 0);
  return (
    <View style={styles.average}>
      <Text style={styles.averageTitle}>Ø pro Tag</Text>
      <Text style={styles.averageKcal} numberOfLines={1} adjustsFontSizeToFit>{average ? `${formatInt(average.kcal)} kcal` : '–'}</Text>
      {SEGMENTS.map((segment) => (
        <View key={segment.key} style={styles.averageItem}>
          <View style={[styles.legendSwatch, { backgroundColor: MACRO_COLORS[segment.key] }]} />
          <View style={styles.averageText}>
            <Text style={styles.averageLabel} numberOfLines={1} adjustsFontSizeToFit>{segment.label}</Text>
            <Text style={styles.averageValue} numberOfLines={1} adjustsFontSizeToFit>
              {average ? `${formatInt(average[segment.grams])} g${total > 0 ? ` (${Math.round((average[segment.grams] * kcalPer[segment.key] * 100) / total)} %)` : ''}` : '–'}
            </Text>
          </View>
        </View>
      ))}
      <View style={styles.averageItem}>
        <View style={styles.legendGoal} />
        <Text style={styles.averageLabel}>Ziel</Text>
      </View>
    </View>
  );
}

/** Runder Schritt für 3 bis 5 Achsenwerte. */
function axisStep(max) {
  return [250, 500, 1000, 2000, 5000].find((step) => max / step <= 5) ?? Math.ceil(max / 5);
}

/**
 * Gestapelte Balken (kcal aus Protein / KH / Fett) mit Ziellinie. Antippen eines Balkens zeigt
 * die Werte darüber an (Touch-Ersatz für den Hover-Tooltip).
 */
export function StackedKcalChart({ bars, goalKcal, width: fullWidth, height = 170, weekly = false }) {
  const [active, setActive] = useState(null);
  const chartHeight = s(height);
  const axisWidth = s(34);
  const width = Math.max(0, fullWidth - axisWidth);
  const max = Math.max(goalKcal || 0, ...bars.map((bar) => bar.protein + bar.carbs + bar.fat), 1) * 1.1;
  const slot = bars.length > 0 ? width / bars.length : width;
  const barWidth = Math.max(2, Math.min(s(26), slot * 0.62));
  const y = (value) => chartHeight - (value / max) * chartHeight;
  const goalY = goalKcal ? y(goalKcal) : null;
  const selected = active !== null ? bars[active] : null;
  const labelEvery = Math.ceil(bars.length / (bars.length > 7 ? 4 : 7));
  const step = axisStep(max);
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, index) => index * step);

  return (
    <View>
      <View style={styles.tooltip}>
        {selected ? (
          <Text style={nutritionStyles.text}>
            {weekly ? `Woche ab ${shortDate(selected.day)}` : `${weekdayShort(selected.day)} ${shortDate(selected.day)}`}
            {': '}
            {selected.logged ? `${formatInt(selected.kcal)} kcal · ${formatInt(selected.protein_g)} g P · ${formatInt(selected.carbs_g)} g KH · ${formatInt(selected.fat_g)} g F` : 'nichts erfasst'}
          </Text>
        ) : (
          <Text style={nutritionStyles.textDim}>Tippe auf einen Balken.</Text>
        )}
      </View>
      <View style={styles.plot}>
      <View style={{ width: axisWidth, height: chartHeight }}>
        {ticks.map((tick) => (
          <Text key={tick} style={[styles.tick, { top: Math.max(0, y(tick) - s(tick === 0 ? 11 : 6)) }]}>{formatInt(tick)}</Text>
        ))}
      </View>
      <Svg width={width} height={chartHeight}>
        <Defs>
          {SEGMENTS.map((segment) => (
            <LinearGradient key={segment.key} id={`bar-${segment.key}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={MACRO_COLORS[segment.key]} />
              <Stop offset="1" stopColor={MACRO_COLORS[segment.key]} stopOpacity={0.78} />
            </LinearGradient>
          ))}
        </Defs>
        {ticks.map((tick) => (
          <Line key={tick} x1={0} x2={width} y1={y(tick)} y2={y(tick)} stroke={N.track} strokeWidth={0.5} />
        ))}
        <Line x1={0} x2={width} y1={chartHeight} y2={chartHeight} stroke={N.track} strokeWidth={1} />
        {bars.map((bar, index) => {
          const x = index * slot + (slot - barWidth) / 2;
          let base = chartHeight;
          const dim = active !== null && active !== index;
          return SEGMENTS.map((segment, segmentIndex) => {
            const value = bar[segment.key];
            if (!value) return null;
            const h = (value / max) * chartHeight;
            const top = base - h;
            const isTop = SEGMENTS.slice(segmentIndex + 1).every((next) => !bar[next.key]);
            const rectHeight = Math.max(0, h - (base === chartHeight ? 0 : GAP));
            base = top;
            const radius = isTop ? Math.min(4, barWidth / 2, rectHeight) : 0;
            return (
              <Path
                key={`${bar.day}-${segment.key}`}
                d={roundedTopRect(x, top, barWidth, rectHeight, radius)}
                fill={`url(#bar-${segment.key})`}
                opacity={dim ? 0.4 : 1}
              />
            );
          });
        })}
        {goalY !== null ? (
          <Line x1={0} x2={width} y1={goalY} y2={goalY} stroke={N.text} strokeWidth={1} strokeDasharray="4 4" opacity={0.7} />
        ) : null}
        {bars.map((bar, index) => (
          <Rect
            key={`hit-${bar.day}`}
            x={index * slot}
            y={0}
            width={slot}
            height={chartHeight}
            fill="transparent"
            onPress={() => setActive(active === index ? null : index)}
          />
        ))}
      </Svg>
      </View>
      <View style={[styles.axis, { marginLeft: axisWidth }]}>
        {bars.map((bar, index) => (
          <Text key={`label-${bar.day}`} style={[styles.axisLabel, { width: slot }]} numberOfLines={1}>
            {index % labelEvery === 0 ? (bars.length > 7 ? shortDate(bar.day) : weekdayShort(bar.day)) : ''}
          </Text>
        ))}
      </View>
    </View>
  );
}

function roundedTopRect(x, y, w, h, r) {
  if (h <= 0) return '';
  if (r <= 0) return `M${x},${y + h}V${y}H${x + w}V${y + h}Z`;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Gewichtsverlauf als Linie mit Punkten; Antippen zeigt den Wert. */
export function WeightChart({ points, width, height = 104 }) {
  const [active, setActive] = useState(null);
  const chartHeight = s(height);
  if (points.length === 0) return null;
  const values = points.map((point) => point.weight_kg);
  const min = Math.min(...values) - 0.5;
  const max = Math.max(...values) + 0.5;
  const pad = s(8);
  const step = points.length > 1 ? (width - pad * 2) / (points.length - 1) : 0;
  const xy = points.map((point, index) => ({
    x: points.length > 1 ? pad + index * step : width / 2,
    y: pad + (1 - (point.weight_kg - min) / (max - min)) * (chartHeight - pad * 2),
  }));
  const path = xy.map((p, index) => `${index === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
  const area = `${path} L${xy[xy.length - 1].x},${chartHeight} L${xy[0].x},${chartHeight} Z`;
  const selected = active !== null ? points[active] : points[points.length - 1];

  return (
    <View>
      <View style={styles.weightNow}>
        <Text style={styles.weightValue}>{formatDecimal(selected.weight_kg)} kg</Text>
        <Text style={nutritionStyles.textDim}>{shortDate(selected.day)}</Text>
      </View>
      <Svg width={width} height={chartHeight}>
        <Defs>
          <LinearGradient id="weightArea" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#B04FB0" stopOpacity={0.75} />
            <Stop offset="1" stopColor="#5B1F78" stopOpacity={0.12} />
          </LinearGradient>
        </Defs>
        <Path d={area} fill="url(#weightArea)" />
        <Path d={path} stroke="#F0A6A0" strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        {xy.map((p, index) => (
          <Circle
            key={points[index].day}
            cx={p.x}
            cy={p.y}
            r={active === index ? 5 : 3.2}
            fill={N.goldBright}
            stroke="#160C1E"
            strokeWidth={1}
          />
        ))}
        {xy.map((p, index) => (
          <Rect
            key={`hit-${points[index].day}`}
            x={p.x - Math.max(step, s(24)) / 2}
            y={0}
            width={Math.max(step, s(24))}
            height={chartHeight}
            fill="transparent"
            onPress={() => setActive(index)}
          />
        ))}
      </Svg>
      <View style={nutritionStyles.rowBetween}>
        <Text style={styles.axisLabel}>{shortDate(points[0].day)}</Text>
        {points.length > 1 ? <Text style={styles.axisLabel}>{shortDate(points[points.length - 1].day)}</Text> : null}
      </View>
    </View>
  );
}

/** Ring für die Körperzusammensetzung (Fett- und Magermasse), mit Beschriftung darunter. */
export function BodyDonut({ body, size = 104 }) {
  const r = s(size) / 2 - s(8);
  const c = 2 * Math.PI * r;
  const fat = Math.max(0, Math.min(100, body.body_fat_pct)) / 100;
  const center = s(size) / 2;
  return (
    <View style={styles.donut}>
      <View style={[styles.donutRing, { width: s(size), height: s(size) }]}>
        <Svg width={s(size)} height={s(size)} style={StyleSheet.absoluteFill}>
          <Circle cx={center} cy={center} r={r} stroke={MACRO_COLORS.protein} strokeWidth={s(12)} fill="none" />
          <Circle
            cx={center}
            cy={center}
            r={r}
            stroke={MACRO_COLORS.carbs}
            strokeWidth={s(12)}
            fill="none"
            strokeDasharray={`${c * fat} ${c}`}
            transform={`rotate(-90 ${center} ${center})`}
          />
        </Svg>
        <Text style={styles.averageKcal}>{formatDecimal(body.body_fat_pct)} %</Text>
        <Text style={styles.averageLabel}>Körperfett</Text>
      </View>
      <View style={styles.donutLegend}>
        <View style={styles.averageItem}>
          <View style={[styles.legendSwatch, { backgroundColor: MACRO_COLORS.protein }]} />
          <Text style={styles.averageValue}>Magermasse {formatDecimal(body.lean_mass_kg)} kg</Text>
        </View>
        <View style={styles.averageItem}>
          <View style={[styles.legendSwatch, { backgroundColor: MACRO_COLORS.carbs }]} />
          <Text style={styles.averageValue}>Fettmasse {formatDecimal(body.fat_mass_kg)} kg</Text>
        </View>
        <Text style={styles.averageLabel}>Stand {shortDate(body.day)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  legendSwatch: {
    width: s(10),
    height: s(10),
    borderRadius: s(5),
  },
  legendGoal: {
    width: s(14),
    height: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: N.text,
  },
  tooltip: {
    minHeight: sv(18),
    marginTop: sv(4),
    marginBottom: sv(6),
  },
  plot: {
    flexDirection: 'row',
  },
  tick: {
    position: 'absolute',
    left: 0,
    color: N.textDim,
    fontSize: sf(9.5),
  },
  average: {
    width: s(104),
    borderRadius: s(12),
    borderWidth: 1,
    borderColor: N.goldBorderSoft,
    padding: s(9),
    gap: sv(8),
    alignSelf: 'flex-end',
  },
  averageTitle: {
    color: '#F5D9A6',
    fontSize: sf(11.5),
    fontWeight: '600',
  },
  averageKcal: {
    color: N.text,
    fontSize: sf(14.5),
    fontWeight: '800',
  },
  averageItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
  },
  averageText: {
    flex: 1,
  },
  averageLabel: {
    color: N.textDim,
    fontSize: sf(10.5),
  },
  averageValue: {
    color: N.text,
    fontSize: sf(11),
  },
  weightNow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: s(6),
    marginTop: sv(4),
    marginBottom: sv(4),
  },
  weightValue: {
    color: N.text,
    fontSize: sf(17),
    fontWeight: '800',
  },
  axis: {
    flexDirection: 'row',
    marginTop: sv(4),
  },
  axisLabel: {
    color: N.textDim,
    fontSize: sf(10),
    textAlign: 'center',
  },
  donut: {
    alignItems: 'center',
    gap: sv(8),
    marginTop: sv(8),
  },
  donutRing: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutLegend: {
    alignSelf: 'stretch',
    gap: sv(4),
  },
});
