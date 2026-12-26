import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { s } from '../../../../constants/layout';
import { nutritionStyles } from '../styles/nutritionStyles';
import { NUTRITION_IMAGES } from '../utils/nutritionImages';

const GOLD_LINE = [['0', '#FFDFA0', 1], ['0.2', '#C98F4E', 0.75], ['0.5', '#7A5230', 0.6], ['0.8', '#C98F4E', 0.75], ['1', '#FFD08A', 1]];
const SOFT_LINE = [['0', '#D9A766', 0.8], ['0.5', '#6A4A34', 0.5], ['1', '#C08A50', 0.75]];
const BUTTON_FILL = [['0', '#C4893F', 1], ['0.5', '#FFDD9C', 1], ['1', '#C4893F', 1]];

/** Aussehen der Rahmen. Farbverläufe kommen aus react-native-svg, ohne neues natives Modul. */
const VARIANTS = {
  card: { line: GOLD_LINE, width: 1.3, base: '#0A0510', tint: '#4A1257', tintOpacity: 0.55, cx: '85%', cy: '0%' },
  tile: { line: GOLD_LINE, width: 1.2, base: '#0A0510', tint: '#3A0E48', tintOpacity: 0.6, cx: '100%', cy: '100%' },
  soft: { line: SOFT_LINE, width: 1, base: '#0A0510', tint: '#2A0B36', tintOpacity: 0.5, cx: '100%', cy: '0%' },
  strong: { line: [['0', '#FFE3AC', 1], ['0.5', '#E8A65C', 1], ['1', '#FFE3AC', 1]], width: 1.6, base: '#1B0726', tint: '#8A2BA0', tintOpacity: 0.6, cx: '50%', cy: '110%' },
  active: { line: [['0', '#FFE0A6', 1], ['0.5', '#E3A85F', 1], ['1', '#FFD594', 1]], width: 1.4, base: '#3A2210', tint: '#C9853B', tintOpacity: 0.55, cx: '50%', cy: '110%' },
  pill: { line: SOFT_LINE, width: 1, base: '#0A0610', tint: '#1D0A26', tintOpacity: 0.6, cx: '50%', cy: '0%' },
  button: { line: [['0', '#FFE9BF', 1], ['1', '#E0A65C', 1]], width: 1.2, fill: BUTTON_FILL },
};

/** Füllt die umgebende View: dunkler Verlauf, goldener Rand und auf Wunsch der lila Nebel. */
export function FrameBackground({ variant = 'card', radius = 18, galaxy = false }) {
  const [size, setSize] = useState(null);
  const look = VARIANTS[variant] ?? VARIANTS.card;
  const inset = look.width / 2;
  const width = size ? Math.max(0, size.width - look.width) : 0;
  const height = size ? Math.max(0, size.height - look.width) : 0;
  const corner = Math.min(s(radius), height / 2, width / 2);
  const shape = { x: inset, y: inset, width, height, rx: corner, ry: corner };

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.clip, { borderRadius: size ? corner + inset : s(radius) }]}
      pointerEvents="none"
      onLayout={(event) => {
        const next = event.nativeEvent.layout;
        setSize((current) => (current?.width === next.width && current?.height === next.height
          ? current
          : { width: next.width, height: next.height }));
      }}
    >
      {size ? (
        <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`line-${variant}`} x1="0" y1="0" x2="1" y2="1">
              {look.line.map(([offset, color, opacity]) => <Stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />)}
            </LinearGradient>
            {look.fill ? (
              <LinearGradient id={`fill-${variant}`} x1="0" y1="0" x2="1" y2="0">
                {look.fill.map(([offset, color]) => <Stop key={offset} offset={offset} stopColor={color} />)}
              </LinearGradient>
            ) : (
              <RadialGradient id={`fill-${variant}`} cx={look.cx} cy={look.cy} rx="90%" ry="110%">
                <Stop offset="0" stopColor={look.tint} stopOpacity={look.tintOpacity} />
                <Stop offset="1" stopColor={look.tint} stopOpacity={0} />
              </RadialGradient>
            )}
          </Defs>
          {look.base ? <Rect {...shape} fill={look.base} /> : null}
          <Rect {...shape} fill={`url(#fill-${variant})`} />
        </Svg>
      ) : null}
      {galaxy ? <Image source={NUTRITION_IMAGES.galaxy} style={styles.galaxy} resizeMode="stretch" /> : null}
      {size ? (
        <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`edge-${variant}`} x1="0" y1="0" x2="1" y2="1">
              {look.line.map(([offset, color, opacity]) => <Stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />)}
            </LinearGradient>
          </Defs>
          <Rect {...shape} fill="none" stroke={`url(#edge-${variant})`} strokeWidth={look.width} />
        </Svg>
      ) : null}
    </View>
  );
}

/** Karte mit goldenem Leuchtrand. */
export default function GlowCard({ children, style, variant = 'card', radius = 18, galaxy = false, ...props }) {
  return (
    <View {...props} style={[variant === 'soft' ? nutritionStyles.cardSoft : nutritionStyles.card, style]}>
      <FrameBackground variant={variant} radius={radius} galaxy={galaxy} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  galaxy: {
    position: 'absolute',
    right: 0,
    top: 0,
    width: '62%',
    height: '100%',
    opacity: 0.5,
  },
});
