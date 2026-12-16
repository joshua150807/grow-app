import { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { LookImage } from './PhotoEditCanvas';
import {
  ADJUSTMENTS,
  POST_FILTERS,
  adjustToSlider,
  displayRect,
  setAdjust,
  sliderToAdjust,
} from '../utils/photoEdit';

/**
 * S22d: the tools under the post preview: filter tiles (tap the active one again for its strength)
 * and the adjustment list (tap a tool → slider with Abbrechen/Fertig), like the familiar editor.
 */

/** Horizontal 0..1 slider; `centered` draws the zero mark in the middle for −100…100 tools. */
export function EditSlider({ value, onChange, onEnd, centered = false, label }) {
  const trackRef = useRef(null);
  const frame = useRef({ x: 0, width: 1 });
  const callbacks = useRef({});
  callbacks.current = { onChange, onEnd };

  const responder = useMemo(() => {
    const update = (pageX) => {
      const position = Math.min(1, Math.max(0, (pageX - frame.current.x) / frame.current.width));
      callbacks.current.onChange?.(position);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const { pageX } = event.nativeEvent;
        trackRef.current?.measureInWindow((x, _y, width) => {
          frame.current = { x, width: Math.max(1, width) };
          update(pageX);
        });
      },
      onPanResponderMove: (event) => update(event.nativeEvent.pageX),
      onPanResponderRelease: () => callbacks.current.onEnd?.(),
      onPanResponderTerminate: () => callbacks.current.onEnd?.(),
    });
  }, []);

  const position = Math.min(1, Math.max(0, value));
  const fillLeft = centered ? Math.min(position, 0.5) : 0;
  const fillWidth = centered ? Math.abs(position - 0.5) : position;

  return (
    <View style={styles.sliderWrap} {...responder.panHandlers}>
      {label != null ? <Text style={styles.sliderValue}>{label}</Text> : null}
      <View ref={trackRef} style={styles.track} accessibilityRole="adjustable">
        <View style={[styles.trackFill, { left: `${fillLeft * 100}%`, width: `${fillWidth * 100}%` }]} />
        {centered ? <View style={styles.centerMark} /> : null}
        <View style={[styles.thumb, { left: `${position * 100}%` }]} />
      </View>
    </View>
  );
}

const TILE = s(76);

export function FilterStrip({ photo, skImage, aspect, edit, onPick }) {
  const tileHeight = Math.round(TILE / Math.max(aspect, 0.8));
  const rect = displayRect(TILE, tileHeight, photo, aspect, edit);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
      {POST_FILTERS.map((filter) => {
        const active = (edit.filter ?? 'normal') === filter.id;
        return (
          <Pressable
            key={filter.id}
            onPress={() => onPick(filter.id, active)}
            style={styles.filterTile}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Filter ${filter.label}`}
          >
            <Text style={[styles.filterLabel, active && styles.filterLabelActive]} numberOfLines={1}>{filter.label}</Text>
            <View style={[styles.filterThumb, active && styles.filterThumbActive]}>
              <LookImage uri={photo.uri} skImage={skImage} rect={rect} matrix={filter.matrix} width={TILE} height={tileHeight} />
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function AdjustList({ edit, onOpen }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.adjustRow}>
      {ADJUSTMENTS.map((tool) => {
        const value = edit.adjust?.[tool.id] ?? 0;
        return (
          <Pressable key={tool.id} onPress={() => onOpen(tool.id)} style={styles.adjustTile} accessibilityRole="button" accessibilityLabel={tool.label}>
            <Text style={styles.adjustLabel}>{tool.label}</Text>
            <View style={[styles.adjustIcon, value !== 0 && styles.adjustIconActive]}>
              <Ionicons name={tool.icon} size={s(26)} color={value !== 0 ? COLORS.gold : COLORS.textSecondary} />
            </View>
            {value !== 0 ? <View style={styles.adjustDot} /> : <View style={styles.adjustDotSpace} />}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * A focused slider for one value (an adjustment or the filter strength). Keeps a local copy and
 * reports every change via onPreview; Abbrechen restores the value it opened with.
 */
export function ValuePanel({ title, initial, toSlider, fromSlider, centered, onPreview, onDone, onCancel }) {
  const [value, setValue] = useState(initial);
  return (
    <View style={styles.panel}>
      <EditSlider
        value={toSlider(value)}
        centered={centered}
        label={String(value)}
        onChange={(position) => {
          const next = fromSlider(position);
          setValue(next);
          onPreview(next);
        }}
      />
      <View style={styles.panelBar}>
        <Pressable onPress={onCancel} hitSlop={s(8)} accessibilityRole="button">
          <Text style={styles.panelCancel}>Abbrechen</Text>
        </Pressable>
        <Text style={styles.panelTitle}>{title}</Text>
        <Pressable onPress={() => onDone(value)} hitSlop={s(8)} accessibilityRole="button">
          <Text style={styles.panelDone}>Fertig</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Filter + adjust tabs with their panels. `edit` is the selected photo's edit. */
export default function PostEditTools({ photo, skImage, aspect, edit, onPreview, onCommit, filtersAvailable, cropAvailable }) {
  const [tab, setTab] = useState('filter');
  const [panel, setPanel] = useState(null);
  const openedWith = useRef(edit);

  if (!filtersAvailable) {
    return (
      <View style={styles.unavailable}>
        <Ionicons name="color-filter-outline" size={s(20)} color={COLORS.textDim} />
        <Text style={styles.unavailableText}>
          {cropAvailable
            ? 'Filter und Anpassungen gibt es nach dem nächsten App-Update aus dem Store. Zuschneiden geht schon jetzt.'
            : 'Zuschneiden, Filter und Anpassungen gibt es nach dem nächsten App-Update aus dem Store.'}
        </Text>
      </View>
    );
  }

  const open = (next) => {
    openedWith.current = edit;
    setPanel(next);
  };

  if (panel?.type === 'adjust') {
    const tool = ADJUSTMENTS.find((item) => item.id === panel.id);
    return (
      <ValuePanel
        key={panel.id}
        title={tool.label}
        initial={edit.adjust?.[tool.id] ?? 0}
        centered={tool.min < 0}
        toSlider={(value) => adjustToSlider(tool.id, value)}
        fromSlider={(position) => sliderToAdjust(tool.id, position)}
        onPreview={(value) => onPreview(setAdjust(openedWith.current, tool.id, value))}
        onDone={(value) => { onCommit(setAdjust(openedWith.current, tool.id, value)); setPanel(null); }}
        onCancel={() => { onCommit(openedWith.current); setPanel(null); }}
      />
    );
  }

  if (panel?.type === 'strength') {
    return (
      <ValuePanel
        key="strength"
        title={POST_FILTERS.find((item) => item.id === edit.filter)?.label ?? 'Filter'}
        initial={edit.strength ?? 100}
        toSlider={(value) => value / 100}
        fromSlider={(position) => Math.round(position * 100)}
        onPreview={(value) => onPreview({ ...openedWith.current, strength: value })}
        onDone={(value) => { onCommit({ ...openedWith.current, strength: value }); setPanel(null); }}
        onCancel={() => { onCommit(openedWith.current); setPanel(null); }}
      />
    );
  }

  return (
    <View>
      {tab === 'filter' ? (
        <FilterStrip
          photo={photo}
          skImage={skImage}
          aspect={aspect}
          edit={edit}
          onPick={(id, active) => {
            if (active && id !== 'normal') open({ type: 'strength' });
            else onCommit({ ...edit, filter: id, strength: 100 });
          }}
        />
      ) : (
        <AdjustList edit={edit} onOpen={(id) => open({ type: 'adjust', id })} />
      )}
      <View style={styles.tabs}>
        {[['filter', 'Filter'], ['adjust', 'Bearbeiten']].map(([id, label]) => (
          <Pressable key={id} onPress={() => setTab(id)} style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: tab === id }}>
            <Text style={[styles.tabText, tab === id && styles.tabTextActive]}>{label}</Text>
            {tab === id ? <View style={styles.tabLine} /> : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sliderWrap: { paddingHorizontal: s(28), paddingVertical: sv(14) },
  sliderValue: { color: COLORS.textPrimary, fontSize: sf(14), fontWeight: '800', textAlign: 'center', marginBottom: sv(12) },
  track: { height: s(3), borderRadius: s(2), backgroundColor: 'rgba(255,255,255,0.22)', justifyContent: 'center' },
  trackFill: { position: 'absolute', top: 0, bottom: 0, backgroundColor: COLORS.gold, borderRadius: s(2) },
  centerMark: { position: 'absolute', left: '50%', width: s(2), height: s(10), marginLeft: -s(1), backgroundColor: COLORS.textSecondary },
  thumb: {
    position: 'absolute', width: s(22), height: s(22), borderRadius: s(11), marginLeft: -s(11),
    backgroundColor: COLORS.white, borderWidth: 2, borderColor: COLORS.gold,
  },
  filterRow: { paddingHorizontal: s(12), paddingVertical: sv(12), gap: s(10) },
  filterTile: { alignItems: 'center', width: TILE },
  filterLabel: { color: COLORS.textDim, fontSize: sf(12), fontWeight: '700', marginBottom: sv(6) },
  filterLabelActive: { color: COLORS.gold },
  filterThumb: { borderRadius: s(6), overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  filterThumbActive: { borderColor: COLORS.gold },
  adjustRow: { paddingHorizontal: s(12), paddingVertical: sv(12), gap: s(14) },
  adjustTile: { alignItems: 'center', width: s(78) },
  adjustLabel: { color: COLORS.textSecondary, fontSize: sf(12), fontWeight: '700', marginBottom: sv(8) },
  adjustIcon: {
    width: s(62), height: s(62), borderRadius: s(31), borderWidth: 1, borderColor: COLORS.borderMid,
    alignItems: 'center', justifyContent: 'center',
  },
  adjustIconActive: { borderColor: COLORS.gold },
  adjustDot: { width: s(5), height: s(5), borderRadius: s(3), backgroundColor: COLORS.gold, marginTop: sv(6) },
  adjustDotSpace: { height: s(5), marginTop: sv(6) },
  panel: { paddingTop: sv(10) },
  panelBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(18), paddingVertical: sv(12),
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: COLORS.borderSubtle,
  },
  panelCancel: { color: COLORS.textSecondary, fontSize: sf(15), fontWeight: '600' },
  panelTitle: { color: COLORS.textPrimary, fontSize: sf(15), fontWeight: '800' },
  panelDone: { color: COLORS.gold, fontSize: sf(15), fontWeight: '800' },
  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderColor: COLORS.borderSubtle },
  tab: { flex: 1, alignItems: 'center', paddingVertical: sv(12) },
  tabText: { color: COLORS.textDim, fontSize: sf(15), fontWeight: '700' },
  tabTextActive: { color: COLORS.textPrimary },
  tabLine: { position: 'absolute', bottom: 0, height: 2, width: '60%', backgroundColor: COLORS.gold },
  unavailable: { flexDirection: 'row', alignItems: 'center', gap: s(10), padding: s(16) },
  unavailableText: { flex: 1, color: COLORS.textDim, fontSize: sf(13), lineHeight: sf(18) },
});
