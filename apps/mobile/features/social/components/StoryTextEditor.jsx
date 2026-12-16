import { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import {
  MAX_OVERLAY_TEXT,
  TEXT_ALIGNS,
  TEXT_ANIMATIONS,
  TEXT_BACKGROUNDS,
  TEXT_COLORS,
  TEXT_FONTS,
  sliderToTextScale,
  textScaleToSlider,
} from '../utils/storyState';
import StoryAnimatedText from './StoryAnimatedText';
import { TEXT_FONT_STYLES, overlayFontSize, overlayTextStyle } from './StoryOverlayLayer';

const FONT_LABELS = {
  classic: 'Klassisch', bold: 'Fett', serif: 'Serif', mono: 'Mono', script: 'Schreibschrift',
  marker: 'Marker', typewriter: 'Schreibmaschine', condensed: 'Schmal', elegant: 'Elegant', neon: 'Neon',
};
const ANIMATION_LABELS = { none: 'Keine', typewriter: 'Tippen', pop: 'Pop', fade: 'Einblenden', pulse: 'Puls', wobble: 'Wackeln', float: 'Schweben' };
const ALIGN_ICONS = { center: 'format-align-center', left: 'format-align-left', right: 'format-align-right' };
const BACKGROUND_LABELS = { none: 'Ohne Hintergrund', solid: 'Voller Hintergrund', soft: 'Halbtransparenter Hintergrund' };

const next = (list, value) => list[(list.indexOf(value) + 1) % list.length];

/**
 * Full-screen text editor of the story editor. Top: alignment, colour mode, background, animation
 * mode, done. Left: size slider. Above the keyboard: fonts, colours or (S22g) animations; the
 * chosen animation plays in its chip and on the story once the text is placed.
 * `value` = { id, text, color, font, background, align, scale, animation }.
 */
export default function StoryTextEditor({ value, boxWidth, onChange, onDone, onCancel }) {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState('fonts');
  const set = (patch) => onChange({ ...value, ...patch });
  const scale = value.scale ?? 1;
  const animation = TEXT_ANIMATIONS.includes(value.animation) ? value.animation : 'none';
  const animated = animation !== 'none';

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top + sv(8) }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* S22f: tapping next to the text finishes, like in the big story apps. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onDone} accessibilityLabel="Fertig" accessibilityRole="button" />
      <View style={styles.top} pointerEvents="box-none">
        {/* X discards this edit: a new text is dropped, an existing one stays as it was. */}
        <View style={styles.closeWrap}>
          <Pressable
            onPress={onCancel ?? onDone}
            hitSlop={s(10)}
            style={styles.topButton}
            accessibilityRole="button"
            accessibilityLabel="Abbrechen"
          >
            <Ionicons name="close" size={s(22)} color={COLORS.white} />
          </Pressable>
        </View>
        <View style={styles.topTools}>
          <Pressable
            onPress={() => set({ align: next(TEXT_ALIGNS, value.align ?? 'center') })}
            style={styles.topButton}
            hitSlop={s(6)}
            accessibilityRole="button"
            accessibilityLabel="Ausrichtung wechseln"
          >
            <MaterialCommunityIcons name={ALIGN_ICONS[value.align ?? 'center']} size={s(22)} color={COLORS.white} />
          </Pressable>
          <Pressable
            onPress={() => setMode((current) => (current === 'colors' ? 'fonts' : 'colors'))}
            style={styles.topButton}
            hitSlop={s(6)}
            accessibilityRole="button"
            accessibilityLabel={mode === 'colors' ? 'Schriften zeigen' : 'Farben zeigen'}
            accessibilityState={{ selected: mode === 'colors' }}
          >
            <View style={[styles.colorDot, { backgroundColor: value.color }, mode === 'colors' && styles.colorDotActive]} />
          </Pressable>
          <Pressable
            onPress={() => set({ background: next(TEXT_BACKGROUNDS, value.background) })}
            style={[styles.topButton, value.background !== 'none' && styles.topButtonActive]}
            hitSlop={s(6)}
            accessibilityRole="button"
            accessibilityLabel={`Hintergrund wechseln, jetzt: ${BACKGROUND_LABELS[value.background]}`}
          >
            <MaterialCommunityIcons
              name={value.background === 'none' ? 'format-text' : 'alpha-a-box'}
              size={s(22)}
              color={value.background !== 'none' ? COLORS.background : COLORS.white}
            />
          </Pressable>
          <Pressable
            onPress={() => setMode((current) => (current === 'animations' ? 'fonts' : 'animations'))}
            style={[styles.topButton, (mode === 'animations' || animated) && styles.topButtonActive]}
            hitSlop={s(6)}
            accessibilityRole="button"
            accessibilityLabel={`Animationen ${mode === 'animations' ? 'ausblenden' : 'zeigen'}, jetzt: ${ANIMATION_LABELS[animation]}`}
            accessibilityState={{ selected: mode === 'animations' }}
          >
            <MaterialCommunityIcons
              name="animation-play-outline"
              size={s(22)}
              color={mode === 'animations' || animated ? COLORS.background : COLORS.white}
            />
          </Pressable>
        </View>
        <Pressable onPress={onDone} hitSlop={s(10)} style={styles.done} accessibilityRole="button">
          <Text style={styles.doneText}>Fertig</Text>
        </Pressable>
      </View>

      <View style={styles.body} pointerEvents="box-none">
        <SizeSlider value={textScaleToSlider(scale)} onChange={(position) => set({ scale: sliderToTextScale(position) })} />
        <View style={styles.inputWrap} pointerEvents="box-none">
          <TextInput
            value={value.text}
            onChangeText={(text) => set({ text })}
            autoFocus
            multiline
            maxLength={MAX_OVERLAY_TEXT}
            placeholder="Text eingeben …"
            placeholderTextColor="rgba(255,255,255,0.55)"
            style={[overlayTextStyle(value, boxWidth), { fontSize: overlayFontSize(boxWidth) * scale }, styles.input]}
            accessibilityLabel="Story-Text"
          />
        </View>
      </View>

      {mode === 'animations' ? (
        <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={styles.strip} showsHorizontalScrollIndicator={false}>
          {TEXT_ANIMATIONS.map((item) => (
            <Pressable
              key={item}
              onPress={() => set({ animation: item })}
              style={[styles.fontChip, animation === item && styles.fontChipActive]}
              accessibilityRole="button"
              accessibilityLabel={`Animation ${ANIMATION_LABELS[item]}`}
              accessibilityState={{ selected: animation === item }}
            >
              <StoryAnimatedText
                text={ANIMATION_LABELS[item]}
                animation={item}
                still={animation !== item}
                style={[styles.fontChipText, styles.animationChipText, animation === item && styles.fontChipTextActive]}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : mode === 'colors' ? (
        <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={styles.strip} showsHorizontalScrollIndicator={false}>
          {TEXT_COLORS.map((color) => (
            <Pressable
              key={color}
              onPress={() => set({ color })}
              style={[styles.swatch, { backgroundColor: color }, value.color === color && styles.swatchActive]}
              accessibilityRole="button"
              accessibilityLabel={`Farbe ${color}`}
              accessibilityState={{ selected: value.color === color }}
            />
          ))}
        </ScrollView>
      ) : (
        <ScrollView horizontal keyboardShouldPersistTaps="always" contentContainerStyle={styles.strip} showsHorizontalScrollIndicator={false}>
          {TEXT_FONTS.map((font) => (
            <Pressable
              key={font}
              onPress={() => set({ font })}
              style={[styles.fontChip, value.font === font && styles.fontChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: value.font === font }}
            >
              <Text style={[styles.fontChipText, TEXT_FONT_STYLES[font], value.font === font && styles.fontChipTextActive]}>{FONT_LABELS[font]}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

/** Vertical slider (0 = bottom, 1 = top). */
function SizeSlider({ value, onChange }) {
  const trackRef = useRef(null);
  const frame = useRef({ top: 0, height: 1 });
  const latest = useRef(onChange);
  latest.current = onChange;

  const responder = useMemo(() => {
    const update = (pageY) => {
      const { top, height } = frame.current;
      latest.current(1 - Math.min(1, Math.max(0, (pageY - top) / height)));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => update(event.nativeEvent.pageY),
      onPanResponderMove: (event) => update(event.nativeEvent.pageY),
    });
  }, []);

  const measure = () => {
    trackRef.current?.measureInWindow((_x, y, _width, height) => {
      if (height > 0) frame.current = { top: y, height };
    });
  };

  return (
    <View
      ref={trackRef}
      onLayout={measure}
      style={styles.slider}
      hitSlop={{ left: s(10), right: s(14) }}
      accessibilityRole="adjustable"
      accessibilityLabel="Textgröße"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => onChange(Math.min(1, Math.max(0, value + (event.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))))}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={styles.track} />
      <View pointerEvents="none" style={[styles.thumb, { top: `${(1 - value) * 100}%` }]} />
    </View>
  );
}

const SLIDER_WIDTH = s(30);
const THUMB = s(22);

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.62)' },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(14), minHeight: s(44) },
  closeWrap: { minWidth: s(60), alignItems: 'flex-start' },
  topTools: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: s(14) },
  topButton: {
    width: s(40), height: s(40), borderRadius: s(20), alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  topButtonActive: { backgroundColor: COLORS.white },
  colorDot: { width: s(22), height: s(22), borderRadius: s(11), borderWidth: 2, borderColor: COLORS.white },
  colorDotActive: { transform: [{ scale: 1.15 }] },
  done: { minWidth: s(60), alignItems: 'flex-end' },
  doneText: { color: COLORS.white, fontSize: sf(17), fontWeight: '900' },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  slider: { width: SLIDER_WIDTH, height: '62%', marginLeft: s(10), alignItems: 'center' },
  track: { position: 'absolute', top: 0, bottom: 0, width: s(4), borderRadius: s(2), backgroundColor: 'rgba(255,255,255,0.45)' },
  thumb: {
    position: 'absolute', width: THUMB, height: THUMB, borderRadius: THUMB / 2, marginTop: -THUMB / 2,
    backgroundColor: COLORS.white, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 3,
  },
  inputWrap: { flex: 1, justifyContent: 'center', paddingLeft: s(8), paddingRight: s(24) },
  input: { minHeight: sv(60) },
  strip: { paddingHorizontal: s(14), paddingVertical: sv(12), gap: s(10), alignItems: 'center' },
  swatch: { width: s(30), height: s(30), borderRadius: s(15), borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)' },
  swatchActive: { borderColor: COLORS.white, transform: [{ scale: 1.18 }] },
  fontChip: {
    height: s(34), borderRadius: s(17), paddingHorizontal: s(14), alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
  },
  fontChipActive: { backgroundColor: COLORS.white, borderColor: COLORS.white },
  fontChipText: { color: COLORS.white, fontSize: sf(14) },
  fontChipTextActive: { color: COLORS.background },
  animationChipText: { fontWeight: '700' },
});
