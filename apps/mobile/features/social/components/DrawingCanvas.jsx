import { useMemo, useRef } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { DRAWING_TOOLS, DRAWING_WIDTHS, extendStroke, finishStroke, startStroke } from '../utils/drawing';
import { TEXT_COLORS } from '../utils/storyState';

const TOOL_LABELS = { pen: 'Stift', marker: 'Marker', neon: 'Neon' };
const TOOL_ICONS = { pen: 'pencil', marker: 'brush', neon: 'flash' };

/**
 * S17b-2: touch surface over the story box. Lives inside the box (same size), so touch positions
 * map straight to box units. `brush` = { tool, color, width }.
 */
export function DrawingSurface({ width, height, strokes, brush, onChange }) {
  const state = useRef({});
  state.current = { width, height, strokes, brush, onChange };
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      const { width: w, height: h, strokes: list, brush: b, onChange: change } = state.current;
      change(startStroke(list, b, event.nativeEvent.locationX / w, event.nativeEvent.locationY / h));
    },
    onPanResponderMove: (event) => {
      const { width: w, height: h, strokes: list, onChange: change } = state.current;
      change(extendStroke(list, event.nativeEvent.locationX / w, event.nativeEvent.locationY / h));
    },
    onPanResponderRelease: () => state.current.onChange(finishStroke(state.current.strokes)),
    onPanResponderTerminate: () => state.current.onChange(finishStroke(state.current.strokes)),
  }), []);
  return <View style={StyleSheet.absoluteFill} {...responder.panHandlers} accessibilityLabel="Zeichenfläche" />;
}

/** Top bar while drawing: undo, clear, done. */
export function DrawingTopBar({ canUndo, onUndo, onClear, onDone }) {
  return (
    <View style={styles.top}>
      <Pressable onPress={onUndo} disabled={!canUndo} style={[styles.chip, !canUndo && styles.disabled]} accessibilityRole="button" accessibilityLabel="Rückgängig">
        <Ionicons name="arrow-undo" size={s(18)} color={COLORS.white} />
      </Pressable>
      <Pressable onPress={onClear} disabled={!canUndo} style={[styles.chip, !canUndo && styles.disabled]} accessibilityRole="button">
        <Text style={styles.chipText}>Alles löschen</Text>
      </Pressable>
      <View style={styles.flex} />
      <Pressable onPress={onDone} style={[styles.chip, styles.chipDone]} accessibilityRole="button">
        <Text style={[styles.chipText, styles.chipDoneText]}>Fertig</Text>
      </Pressable>
    </View>
  );
}

/** Bottom bar while drawing: tool, width and colour. */
export function DrawingToolbar({ brush, onBrush }) {
  return (
    <View style={styles.bottom}>
      <View style={styles.row}>
        {DRAWING_TOOLS.map((tool) => (
          <Pressable
            key={tool}
            onPress={() => onBrush({ ...brush, tool })}
            style={[styles.tool, brush.tool === tool && styles.toolActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: brush.tool === tool }}
          >
            <Ionicons name={TOOL_ICONS[tool]} size={s(16)} color={brush.tool === tool ? COLORS.background : COLORS.white} />
            <Text style={[styles.toolText, brush.tool === tool && styles.toolTextActive]}>{TOOL_LABELS[tool]}</Text>
          </Pressable>
        ))}
        <View style={styles.widths}>
          {DRAWING_WIDTHS.map((width, index) => (
            <Pressable
              key={width}
              onPress={() => onBrush({ ...brush, width })}
              style={[styles.widthButton, brush.width === width && styles.widthActive]}
              hitSlop={s(4)}
              accessibilityRole="button"
              accessibilityLabel={['Dünn', 'Mittel', 'Dick'][index]}
            >
              <View style={[styles.widthDot, { width: s(6 + index * 5), height: s(6 + index * 5), borderRadius: s(8), backgroundColor: brush.color }]} />
            </Pressable>
          ))}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colors}>
        {TEXT_COLORS.map((color) => (
          <Pressable
            key={color}
            onPress={() => onBrush({ ...brush, color })}
            style={[styles.swatch, { backgroundColor: color }, brush.color === color && styles.swatchActive]}
            accessibilityRole="button"
            accessibilityLabel={`Farbe ${color}`}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: s(10), paddingHorizontal: s(14), height: sv(52) },
  chip: { minWidth: s(40), height: s(36), borderRadius: s(18), backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(12) },
  chipText: { color: COLORS.white, fontSize: sf(13), fontWeight: '800' },
  chipDone: { backgroundColor: COLORS.gold },
  chipDoneText: { color: COLORS.background },
  disabled: { opacity: 0.4 },
  bottom: { paddingHorizontal: s(14), paddingTop: sv(10), gap: sv(8) },
  row: { flexDirection: 'row', alignItems: 'center', gap: s(8) },
  tool: { flexDirection: 'row', alignItems: 'center', gap: s(4), borderRadius: s(16), paddingHorizontal: s(10), paddingVertical: sv(6), backgroundColor: 'rgba(255,255,255,0.12)' },
  toolActive: { backgroundColor: COLORS.gold },
  toolText: { color: COLORS.white, fontSize: sf(12), fontWeight: '800' },
  toolTextActive: { color: COLORS.background },
  widths: { flexDirection: 'row', alignItems: 'center', gap: s(6), marginLeft: 'auto' },
  widthButton: { width: s(30), height: s(30), borderRadius: s(15), alignItems: 'center', justifyContent: 'center' },
  widthActive: { backgroundColor: 'rgba(255,255,255,0.18)' },
  widthDot: {},
  colors: { gap: s(10), paddingVertical: sv(4) },
  swatch: { width: s(28), height: s(28), borderRadius: s(14), borderWidth: 2, borderColor: 'rgba(255,255,255,0.4)' },
  swatchActive: { borderColor: COLORS.white, transform: [{ scale: 1.15 }] },
});
