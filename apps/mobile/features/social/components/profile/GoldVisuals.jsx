import { useId } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { ENERGY_GLOW_RATIO, PROFILE_ASSETS } from './profileAssets';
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

/**
 * Purple energy left and right of the avatar (designed artwork). Drawn behind the avatar;
 * `width` is the full row width, `height` the avatar row height.
 */
export function EnergyGlow({ width, height }) {
  if (!width || !height) return null;
  const glowWidth = width * 0.46;
  const glowHeight = glowWidth / ENERGY_GLOW_RATIO;
  const top = height / 2 - glowHeight / 2 + height * 0.04;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image
        source={PROFILE_ASSETS.energyGlow}
        style={{ position: 'absolute', width: glowWidth, height: glowHeight, top, left: width * 0.3 - glowWidth / 2, opacity: 0.55 }}
        resizeMode="contain"
      />
      <Image
        source={PROFILE_ASSETS.energyGlow}
        style={{
          position: 'absolute',
          width: glowWidth,
          height: glowHeight,
          top,
          left: width * 0.7 - glowWidth / 2,
          opacity: 0.55,
          transform: [{ scaleX: -1 }, { scaleY: -1 }],
        }}
        resizeMode="contain"
      />
    </View>
  );
}
