import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { isVideoAsset, MAX_VIDEO_SECONDS } from '../services/videoUpload';
import PhotoEditCanvas, { useSkiaImage } from './PhotoEditCanvas';
import PostEditTools from './PostEditTools';
import { assetKey, MAX_POST_IMAGES } from '../utils/postDraft';
import { POST_ASPECTS, defaultEdit, editMatrix } from '../utils/photoEdit';

/**
 * S22d step 1 of a new post: large preview of the selected photo (drag to move, pinch to zoom),
 * the format for the whole post, the selected media as a strip (tap to select, arrows to reorder)
 * and the filter/adjust tools. Videos are shown as a tile: they are shared without crop or filter.
 */

const RESERVED_HEIGHT = sv(330);
const STRIP_THUMB = s(56);
const DEFAULT_EDIT = defaultEdit();

export default function PostEditStep({
  assets,
  previews,
  edits,
  aspectId,
  aspect,
  selectedKey,
  cropAvailable,
  filtersAvailable,
  preparing,
  onSelect,
  onAspect,
  onEdit,
  onApplyAll,
  onRemove,
  onMove,
  onAdd,
  onClose,
  onNext,
}) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [livePreview, setLivePreview] = useState(null);

  const selected = assets.find((asset) => assetKey(asset) === selectedKey) ?? assets[0];
  const key = assetKey(selected);
  const isVideo = isVideoAsset(selected);
  const preview = isVideo ? null : previews[key];
  const edit = edits[key] ?? DEFAULT_EDIT;
  // Skia only draws an upright copy made by the manipulator (EXIF orientation is baked in there).
  const skImage = useSkiaImage(preview?.previewOf ? preview.uri : null);

  const available = window.height - insets.top - insets.bottom - RESERVED_HEIGHT;
  const frameWidth = Math.max(s(160), Math.min(window.width, Math.round(available * aspect)));
  const frameHeight = Math.round(frameWidth / aspect);
  const matrix = editMatrix(livePreview ?? edit);
  const busy = Boolean(preparing);

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.topBar}>
        <Pressable onPress={onClose} hitSlop={s(10)} disabled={busy} accessibilityRole="button" accessibilityLabel="Abbrechen">
          <Ionicons name="close" size={s(28)} color={COLORS.white} />
        </Pressable>
        <Text style={styles.topTitle}>Neuer Beitrag</Text>
        <Pressable onPress={onNext} hitSlop={s(10)} disabled={busy || assets.length === 0} accessibilityRole="button" accessibilityLabel="Weiter">
          <Text style={[styles.next, (busy || assets.length === 0) && styles.nextDisabled]}>Weiter</Text>
        </Pressable>
      </View>

      <View style={[styles.stage, { height: frameHeight }]}>
        {!selected ? (
          <Pressable onPress={onAdd} style={[styles.empty, { width: frameWidth, height: frameHeight }]} accessibilityRole="button">
            <Ionicons name="images-outline" size={s(40)} color={COLORS.softGold} />
            <Text style={styles.emptyText}>Fotos oder Videos auswählen</Text>
          </Pressable>
        ) : isVideo ? (
          <View style={[styles.empty, { width: frameWidth, height: frameHeight }]}>
            <Ionicons name="videocam" size={s(40)} color={COLORS.softGold} />
            <Text style={styles.emptyText}>Video{selected.duration ? ` · ${Math.round(selected.duration / 1000)} s` : ''}</Text>
            <Text style={styles.videoHint}>Videos werden ohne Zuschnitt und Filter geteilt (bis {MAX_VIDEO_SECONDS.post} s).</Text>
          </View>
        ) : preview ? (
          <PhotoEditCanvas
            key={key}
            photo={preview}
            skImage={skImage}
            aspect={aspect}
            edit={edit}
            matrix={matrix}
            width={frameWidth}
            interactive={cropAvailable && !busy}
            onChange={(next) => onEdit(key, { ...edit, zoom: next.zoom, cx: next.cx, cy: next.cy })}
          />
        ) : (
          <View style={[styles.empty, { width: frameWidth, height: frameHeight }]}>
            <ActivityIndicator color={COLORS.softGold} />
          </View>
        )}
        {preparing ? (
          <View style={styles.preparing}>
            <ActivityIndicator color={COLORS.softGold} />
            <Text style={styles.preparingText}>Foto {preparing.current} von {preparing.total} wird vorbereitet …</Text>
          </View>
        ) : null}
      </View>

      {cropAvailable && assets.length > 0 ? (
        <View style={styles.aspectRow}>
          {POST_ASPECTS.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => onAspect(item.id)}
              disabled={busy}
              style={[styles.aspectChip, aspectId === item.id && styles.aspectChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: aspectId === item.id }}
              accessibilityLabel={`Format ${item.label}`}
            >
              <Text style={[styles.aspectText, aspectId === item.id && styles.aspectTextActive]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} style={styles.stripScroll}>
        {assets.map((asset, index) => {
          const itemKey = assetKey(asset);
          const active = itemKey === key;
          return (
            <Pressable
              key={itemKey}
              onPress={() => onSelect(itemKey)}
              disabled={busy}
              style={[styles.stripItem, active && styles.stripItemActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${isVideoAsset(asset) ? 'Video' : 'Foto'} ${index + 1}`}
            >
              {isVideoAsset(asset) ? (
                <View style={[styles.stripThumb, styles.stripVideo]}><Ionicons name="videocam" size={s(18)} color={COLORS.softGold} /></View>
              ) : (
                <Image source={{ uri: (previews[itemKey] ?? asset).uri }} style={styles.stripThumb} />
              )}
              <View style={styles.stripIndex}><Text style={styles.stripIndexText}>{index + 1}</Text></View>
              {active && !busy ? (
                <Pressable onPress={() => onRemove(itemKey)} style={styles.stripRemove} hitSlop={s(6)} accessibilityRole="button" accessibilityLabel="Entfernen">
                  <Ionicons name="close" size={s(12)} color={COLORS.white} />
                </Pressable>
              ) : null}
            </Pressable>
          );
        })}
        {assets.length < MAX_POST_IMAGES && !busy ? (
          <Pressable onPress={onAdd} style={[styles.stripThumb, styles.stripAdd]} accessibilityRole="button" accessibilityLabel="Fotos oder Videos hinzufügen">
            <Ionicons name="add" size={s(24)} color={COLORS.softGold} />
          </Pressable>
        ) : null}
      </ScrollView>

      {assets.length > 1 && selected ? (
        <View style={styles.orderRow}>
          <Pressable onPress={() => onMove(key, -1)} disabled={busy || assets[0] === selected} hitSlop={s(6)} style={styles.orderButton} accessibilityLabel="Nach links verschieben">
            <Ionicons name="chevron-back" size={s(16)} color={assets[0] === selected ? COLORS.textFaint : COLORS.textSecondary} />
          </Pressable>
          <Text style={styles.orderText}>Reihenfolge</Text>
          <Pressable onPress={() => onMove(key, 1)} disabled={busy || assets[assets.length - 1] === selected} hitSlop={s(6)} style={styles.orderButton} accessibilityLabel="Nach rechts verschieben">
            <Ionicons name="chevron-forward" size={s(16)} color={assets[assets.length - 1] === selected ? COLORS.textFaint : COLORS.textSecondary} />
          </Pressable>
          {filtersAvailable && !isVideo ? (
            <Pressable onPress={() => onApplyAll(key)} disabled={busy} hitSlop={s(6)} style={styles.applyAll} accessibilityRole="button">
              <Ionicons name="copy-outline" size={s(14)} color={COLORS.gold} />
              <Text style={styles.applyAllText}>Look auf alle</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.tools}>
        {selected && !isVideo && preview ? (
          <PostEditTools
            key={key}
            photo={preview}
            skImage={skImage}
            aspect={aspect}
            edit={edit}
            filtersAvailable={filtersAvailable}
            cropAvailable={cropAvailable}
            onPreview={setLivePreview}
            onCommit={(next) => { setLivePreview(null); onEdit(key, next); }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: s(14), height: sv(48) },
  topTitle: { color: COLORS.textPrimary, fontSize: sf(17), fontWeight: '800' },
  next: { color: COLORS.gold, fontSize: sf(16), fontWeight: '800' },
  nextDisabled: { opacity: 0.4 },
  stage: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.black },
  empty: { alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.darkCard, paddingHorizontal: s(24) },
  emptyText: { color: COLORS.softGold, fontSize: sf(14), fontWeight: '800', marginTop: sv(8) },
  videoHint: { color: COLORS.textDim, fontSize: sf(12), textAlign: 'center', marginTop: sv(6), lineHeight: sf(17) },
  preparing: {
    ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center',
  },
  preparingText: { color: COLORS.textSecondary, fontSize: sf(13), marginTop: sv(10) },
  aspectRow: { flexDirection: 'row', justifyContent: 'center', gap: s(8), paddingTop: sv(10) },
  aspectChip: {
    paddingHorizontal: s(12), paddingVertical: sv(5), borderRadius: s(14), borderWidth: 1, borderColor: COLORS.borderMid,
  },
  aspectChipActive: { borderColor: COLORS.gold, backgroundColor: 'rgba(231,201,138,0.12)' },
  aspectText: { color: COLORS.textDim, fontSize: sf(12), fontWeight: '800' },
  aspectTextActive: { color: COLORS.gold },
  stripScroll: { flexGrow: 0 },
  strip: { paddingHorizontal: s(12), paddingVertical: sv(10), gap: s(8), alignItems: 'center' },
  stripItem: { borderRadius: s(8), borderWidth: 2, borderColor: 'transparent' },
  stripItemActive: { borderColor: COLORS.gold },
  stripThumb: { width: STRIP_THUMB, height: STRIP_THUMB, borderRadius: s(6), backgroundColor: COLORS.darkCard },
  stripVideo: { alignItems: 'center', justifyContent: 'center' },
  stripIndex: {
    position: 'absolute', top: s(3), left: s(3), minWidth: s(16), height: s(16), borderRadius: s(8),
    backgroundColor: COLORS.gold, alignItems: 'center', justifyContent: 'center',
  },
  stripIndexText: { color: COLORS.background, fontSize: sf(10), fontWeight: '900' },
  stripRemove: {
    position: 'absolute', top: s(3), right: s(3), width: s(18), height: s(18), borderRadius: s(9),
    backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center',
  },
  stripAdd: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.goldBorder },
  orderRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: s(14), gap: s(8) },
  orderButton: { padding: s(4) },
  orderText: { color: COLORS.textDim, fontSize: sf(12), fontWeight: '700' },
  applyAll: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: s(5) },
  applyAllText: { color: COLORS.gold, fontSize: sf(12), fontWeight: '800' },
  tools: { flex: 1, justifyContent: 'flex-end' },
});
