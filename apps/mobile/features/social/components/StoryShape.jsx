import { View } from 'react-native';

import { loadSvg } from '../utils/nativeCapabilities';
import { SVG_SHAPES, shapeSize } from '../utils/storyState';

// Paths in a 100×100 box (the arrow in 100×50).
const PATHS = {
  heart: 'M50 90 C22 70 4 53 4 31 C4 16 15 5 29 5 C38 5 45 10 50 18 C55 10 62 5 71 5 C85 5 96 16 96 31 C96 53 78 70 50 90 Z',
  star: 'M50 4 L61.8 36.5 L96 37.6 L69 58.6 L78.5 91.5 L50 72 L21.5 91.5 L31 58.6 L4 37.6 L38.2 36.5 Z',
  arrow: 'M4 19 L66 19 L66 5 L96 25 L66 45 L66 31 L4 31 Z',
};

/** Heart, star and arrow need react-native-svg (native build); the editor hides them without it. */
export function canDrawShape(shape, svg = loadSvg()) {
  if (!SVG_SHAPES.includes(shape)) return true;
  return Boolean((svg?.Svg ?? svg?.default) && svg?.Path);
}

/**
 * S22h: a shape layer (square, circle, heart, star, arrow, line), filled or as an outline, in the
 * layer's colour. Squares, circles and lines are plain views; the others are SVG paths. Without
 * SVG (old build) heart/star/arrow fall back to a circle/square, so nothing disappears.
 */
export default function StoryShape({ overlay, boxWidth }) {
  const { width, height } = shapeSize(overlay.shape, boxWidth);
  const color = overlay.color ?? '#FFFFFF';
  const outline = overlay.style === 'outline' && overlay.shape !== 'line';
  const stroke = Math.max(2, width * 0.05);

  if (SVG_SHAPES.includes(overlay.shape) && canDrawShape(overlay.shape)) {
    const svg = loadSvg();
    const Svg = svg.Svg ?? svg.default;
    const { Path } = svg;
    const viewHeight = overlay.shape === 'arrow' ? 50 : 100;
    return (
      <Svg width={width} height={height} viewBox={`0 0 100 ${viewHeight}`}>
        <Path
          d={PATHS[overlay.shape]}
          fill={outline ? 'none' : color}
          stroke={outline ? color : 'none'}
          strokeWidth={outline ? (stroke * 100) / width : 0}
          strokeLinejoin="round"
        />
      </Svg>
    );
  }

  const round = overlay.shape === 'circle' || overlay.shape === 'heart';
  const size = overlay.shape === 'line' ? { width, height } : { width, height: overlay.shape === 'arrow' ? height : width };
  return (
    <View
      style={[
        size,
        {
          borderRadius: overlay.shape === 'line' ? height / 2 : round ? width / 2 : width * 0.06,
          backgroundColor: outline ? 'transparent' : color,
          borderWidth: outline ? stroke : 0,
          borderColor: color,
        },
      ]}
    />
  );
}
