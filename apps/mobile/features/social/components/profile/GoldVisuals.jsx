import { useId, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { GOLD_STOPS, PROFILE_THEME } from './profileTheme';

function useSvgId(prefix) {
  const raw = useId();
  return `${prefix}${raw.replace(/[^a-zA-Z0-9]/g, '')}`;
}

function GoldGradient({ id }) {
  return (
    <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      {GOLD_STOPS.map((stop) => <Stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />)}
    </LinearGradient>
  );
}

/** Metallic gold ring around round content (avatar, highlights). */
export function GoldRing({ size, width = 2.5, gap = 3, children, style }) {
  const id = useSvgId('ring');
  const inner = size - 2 * (width + gap);
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs><GoldGradient id={id} /></Defs>
        <Circle cx={size / 2} cy={size / 2} r={(size - width) / 2} stroke={`url(#${id})`} strokeWidth={width} fill="none" />
      </Svg>
      <View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden', backgroundColor: PROFILE_THEME.purpleDeep }}>
        {children}
      </View>
    </View>
  );
}

/**
 * Rounded rectangle with a gold gradient border. `fill="card"` paints the purple card
 * background with a soft nebula glow, `fill="button"` the dark button fill.
 */
export function GoldFrame({ width, height, radius = 16, strokeWidth = 1.5, fill = 'button', glow = false, children, style }) {
  const gold = useSvgId('frame');
  const bg = useSvgId('bg');
  const nebula = useSvgId('neb');
  const inset = strokeWidth / 2;
  return (
    <View style={[{ width, height }, style]}>
      {width > 0 && height > 0 ? (
        <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <GoldGradient id={gold} />
            <LinearGradient id={bg} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={fill === 'card' ? PROFILE_THEME.cardTop : PROFILE_THEME.buttonFill} />
              <Stop offset="1" stopColor={fill === 'card' ? PROFILE_THEME.cardBottom : '#070507'} />
            </LinearGradient>
            <RadialGradient id={nebula} cx="0.5" cy="0.55" rx="0.6" ry="0.55">
              <Stop offset="0" stopColor={PROFILE_THEME.purple} stopOpacity="0.28" />
              <Stop offset="1" stopColor={PROFILE_THEME.purple} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={inset} y={inset} width={width - strokeWidth} height={height - strokeWidth} rx={radius} fill={`url(#${bg})`} />
          {glow ? <Rect x={inset} y={inset} width={width - strokeWidth} height={height - strokeWidth} rx={radius} fill={`url(#${nebula})`} /> : null}
          <Rect
            x={inset}
            y={inset}
            width={width - strokeWidth}
            height={height - strokeWidth}
            rx={radius}
            fill="none"
            stroke={`url(#${gold})`}
            strokeWidth={strokeWidth}
          />
        </Svg>
      ) : null}
      {children}
    </View>
  );
}

// Deterministic jagged "lightning" lines so the effect does not flicker between renders.
function boltPath(fromX, toX, y, seed, amplitude) {
  let value = seed;
  const random = () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
  const steps = 9;
  let path = `M ${fromX} ${y}`;
  for (let i = 1; i <= steps; i += 1) {
    const x = fromX + ((toX - fromX) * i) / steps;
    const dy = (random() - 0.5) * amplitude * (1 - Math.abs(i / steps - 0.5));
    path += ` L ${x.toFixed(1)} ${(y + dy).toFixed(1)}`;
  }
  return path;
}

/**
 * Purple energy left and right of the avatar (placeholder until the designed artwork arrives).
 * Drawn behind the avatar; `width` is the full row width, `height` the avatar height.
 */
export function EnergyGlow({ width, height }) {
  const glow = useSvgId('glow');
  const paths = useMemo(() => {
    const centerY = height / 2;
    const left = [];
    const right = [];
    for (let i = 0; i < 4; i += 1) {
      const y = centerY + (i - 1.5) * height * 0.06;
      left.push(boltPath(width * 0.18, width * 0.42, y, 17 + i * 31, height * 0.32));
      right.push(boltPath(width * 0.58, width * 0.82, y, 71 + i * 23, height * 0.32));
    }
    return [...left, ...right];
  }, [height, width]);

  if (!width || !height) return null;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id={glow} cx="0.5" cy="0.5" rx="0.5" ry="0.5">
          <Stop offset="0" stopColor={PROFILE_THEME.purple} stopOpacity="0.55" />
          <Stop offset="0.5" stopColor={PROFILE_THEME.purpleSoft} stopOpacity="0.22" />
          <Stop offset="1" stopColor={PROFILE_THEME.purpleSoft} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx={width * 0.3} cy={height / 2} rx={width * 0.16} ry={height * 0.16} fill={`url(#${glow})`} />
      <Ellipse cx={width * 0.7} cy={height / 2} rx={width * 0.16} ry={height * 0.16} fill={`url(#${glow})`} />
      {paths.map((d, index) => (
        <Path
          key={d}
          d={d}
          stroke={index % 2 === 0 ? '#C77DFF' : '#8E2DE2'}
          strokeOpacity={index % 2 === 0 ? 0.75 : 0.5}
          strokeWidth={index % 2 === 0 ? 1.1 : 0.8}
          fill="none"
        />
      ))}
    </Svg>
  );
}
