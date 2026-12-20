import { Component } from 'react';
import { StyleSheet } from 'react-native';

import { strokePath } from '../utils/drawing';
import { loadSvg } from '../utils/nativeCapabilities';

/** Never let a drawing take the story down (e.g. SVG missing in an older build). */
class DrawingBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    // Nothing to report: the story shows without the drawing.
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * S17b-2: draws freehand strokes over the whole story box. Pen = solid line, marker = wide and
 * see-through, neon = coloured glow with a white core. Without react-native-svg (older build) the
 * drawing is skipped.
 */
export default function StoryDrawingLayer({ strokes, width, height }) {
  const svg = loadSvg();
  const Svg = svg?.Svg ?? svg?.default;
  const Path = svg?.Path;
  if (!Svg || !Path || !strokes?.length || !width || !height) return null;
  return (
    <DrawingBoundary>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        {strokes.map((stroke, index) => {
          const d = strokePath(stroke.points, width, height);
          const strokeWidth = Math.max(1, stroke.width * width);
          if (stroke.tool === 'neon') {
            return [
              <Path key={`${index}-glow`} d={d} stroke={stroke.color} strokeOpacity={0.45} strokeWidth={strokeWidth * 2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
              <Path key={`${index}-core`} d={d} stroke="#FFFFFF" strokeWidth={Math.max(1, strokeWidth * 0.6)} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
            ];
          }
          return (
            <Path
              key={index}
              d={d}
              stroke={stroke.color}
              strokeOpacity={stroke.tool === 'marker' ? 0.55 : 1}
              strokeWidth={stroke.tool === 'marker' ? strokeWidth * 1.8 : strokeWidth}
              strokeLinecap={stroke.tool === 'marker' ? 'square' : 'round'}
              strokeLinejoin="round"
              fill="none"
            />
          );
        })}
      </Svg>
    </DrawingBoundary>
  );
}
