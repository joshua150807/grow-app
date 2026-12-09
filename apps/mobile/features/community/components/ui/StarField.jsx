import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

// Small deterministic generator, so a card keeps its pattern across renders.
function seeded(seed) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function hashSeed(text) {
  let hash = 7;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 2147483647;
  return hash;
}

/**
 * Background of the Grow cards: dark violet gradient, a soft purple nebula and a few stars,
 * plus a warm glow in one corner. Drawn with react-native-svg, so no new native dependency
 * (the redesign ships as an OTA update). `seed` varies the pattern per card.
 */
function StarField({ width, height, seed = 'grow', density = 1, nebula = 1 }) {
  const id = useMemo(() => `sf${hashSeed(String(seed))}`, [seed]);
  const stars = useMemo(() => {
    if (!width || !height) return [];
    const random = seeded(hashSeed(String(seed)) + 11);
    const count = Math.round(((width * height) / 2600) * density);
    return Array.from({ length: Math.min(count, 70) }, () => ({
      x: random() * width,
      y: random() * height,
      r: random() < 0.85 ? 0.5 + random() * 0.6 : 1 + random() * 0.6,
      o: 0.15 + random() * 0.55,
      warm: random() < 0.25,
    }));
  }, [density, height, seed, width]);

  const nebulaPos = useMemo(() => {
    const random = seeded(hashSeed(String(seed)) + 3);
    return { cx: 0.55 + random() * 0.4, cy: 0.1 + random() * 0.5 };
  }, [seed]);

  if (!width || !height) return null;

  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id={`${id}bg`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#1A0F20" />
          <Stop offset="0.55" stopColor="#100A15" />
          <Stop offset="1" stopColor="#0B070E" />
        </LinearGradient>
        <RadialGradient id={`${id}neb`} cx={nebulaPos.cx} cy={nebulaPos.cy} rx="0.55" ry="0.7" fx={nebulaPos.cx} fy={nebulaPos.cy}>
          <Stop offset="0" stopColor="#8A34A0" stopOpacity={0.36 * nebula} />
          <Stop offset="0.5" stopColor="#4A1A5C" stopOpacity={0.16 * nebula} />
          <Stop offset="1" stopColor="#000000" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient id={`${id}warm`} cx="0.96" cy="1" rx="0.35" ry="0.5" fx="0.96" fy="1">
          <Stop offset="0" stopColor="#E7A24A" stopOpacity="0.22" />
          <Stop offset="1" stopColor="#000000" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={width} height={height} fill={`url(#${id}bg)`} />
      {nebula > 0 ? <Rect x="0" y="0" width={width} height={height} fill={`url(#${id}neb)`} /> : null}
      <Rect x="0" y="0" width={width} height={height} fill={`url(#${id}warm)`} />
      {stars.map((star, index) => (
        <Circle
          // eslint-disable-next-line react/no-array-index-key
          key={index}
          cx={star.x}
          cy={star.y}
          r={star.r}
          fill={star.warm ? '#F2C77E' : '#E9C8F0'}
          opacity={star.o}
        />
      ))}
    </Svg>
  );
}

export default memo(StarField);
