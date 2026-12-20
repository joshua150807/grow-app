import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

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

export function ChartLegend() {
  return (
    <View style={styles.legend}>
      {SEGMENTS.map((segment) => (
        <View key={segment.key} style={styles.legendItem}>
          <View style={[styles.legendSwatch, { backgroundColor: MACRO_COLORS[segment.key] }]} />
          <Text style={nutritionStyles.textDim}>{segment.label}</Text>
        </View>
      ))}
      <View style={styles.legendItem}>
        <View style={styles.legendGoal} />
        <Text style={nutritionStyles.textDim}>Ziel</Text>
      </View>
    </View>
  );
}

/**
 * Gestapelte Balken (kcal aus Protein / KH / Fett) mit Ziellinie. Antippen eines Balkens zeigt
 * die Werte darüber an (Touch-Ersatz für den Hover-Tooltip).
 */
export function StackedKcalChart({ bars, goalKcal, width, height = 180, weekly = false }) {
  const [active, setActive] = useState(null);
  const chartHeight = s(height);
  const max = Math.max(goalKcal || 0, ...bars.map((bar) => bar.protein + bar.carbs + bar.fat), 1) * 1.1;
  const slot = bars.length > 0 ? width / bars.length : width;
  const barWidth = Math.max(2, Math.min(s(26), slot * 0.62));
  const y = (value) => chartHeight - (value / max) * chartHeight;
  const goalY = goalKcal ? y(goalKcal) : null;
  const selected = active !== null ? bars[active] : null;
  const labelEvery = Math.ceil(bars.length / 7);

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
          <Text style={nutritionStyles.textDim}>Tippe auf einen Balken für Details.</Text>
        )}
      </View>
      <Svg width={width} height={chartHeight}>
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
                fill={MACRO_COLORS[segment.key]}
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
      <View style={styles.axis}>
        {bars.map((bar, index) => (
          <Text key={`label-${bar.day}`} style={[styles.axisLabel, { width: slot }]} numberOfLines={1}>
            {index % labelEvery === 0 ? (weekly || bars.length > 7 ? shortDate(bar.day) : weekdayShort(bar.day)) : ''}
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
export function WeightChart({ points, width, height = 140 }) {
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
  const selected = active !== null ? points[active] : points[points.length - 1];

  return (
    <View>
      <Text style={[nutritionStyles.text, styles.tooltip]}>
        {shortDate(selected.day)}: {formatDecimal(selected.weight_kg)} kg
      </Text>
      <Svg width={width} height={chartHeight}>
        <Path d={path} stroke={N.goldBright} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        {xy.map((p, index) => (
          <Circle
            key={points[index].day}
            cx={p.x}
            cy={p.y}
            r={active === index ? 6 : 4}
            fill={N.goldBright}
            stroke="#160C1E"
            strokeWidth={2}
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
    </View>
  );
}

/** Ring für die Körperzusammensetzung (Fett- und Magermasse), mit Beschriftung daneben. */
export function BodyDonut({ body, size = 120 }) {
  const r = s(size) / 2 - s(10);
  const c = 2 * Math.PI * r;
  const fat = Math.max(0, Math.min(100, body.body_fat_pct)) / 100;
  const center = s(size) / 2;
  return (
    <View style={styles.donutRow}>
      <Svg width={s(size)} height={s(size)}>
        <Circle cx={center} cy={center} r={r} stroke={MACRO_COLORS.fat} strokeWidth={s(14)} fill="none" />
        <Circle
          cx={center}
          cy={center}
          r={r}
          stroke={MACRO_COLORS.protein}
          strokeWidth={s(14)}
          fill="none"
          strokeDasharray={`${c * fat} ${c}`}
          transform={`rotate(-90 ${center} ${center})`}
        />
      </Svg>
      <View style={styles.donutLegend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, { backgroundColor: MACRO_COLORS.protein }]} />
          <Text style={nutritionStyles.text}>Fettmasse {formatDecimal(body.fat_mass_kg)} kg ({formatDecimal(body.body_fat_pct)} %)</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, { backgroundColor: MACRO_COLORS.fat }]} />
          <Text style={nutritionStyles.text}>Magermasse {formatDecimal(body.lean_mass_kg)} kg</Text>
        </View>
        <Text style={nutritionStyles.textDim}>Stand {shortDate(body.day)}, aus deinem Eintrag.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(12),
    marginTop: sv(10),
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
  },
  legendSwatch: {
    width: s(10),
    height: s(10),
    borderRadius: s(3),
  },
  legendGoal: {
    width: s(14),
    height: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: N.text,
  },
  tooltip: {
    minHeight: sv(22),
    marginBottom: sv(6),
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
  donutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(16),
  },
  donutLegend: {
    flex: 1,
    gap: sv(6),
  },
});
