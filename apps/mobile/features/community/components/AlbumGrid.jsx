import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { albumLayout, singleImageSize } from '../utils/chatImages';

export const ALBUM_WIDTH = s(240);
const GAP = s(3);
const BLUR_RADIUS = 28;

function RemovedTile({ compact }) {
  return (
    <View style={[styles.fill, styles.removed]}>
      <Ionicons name="image-outline" size={s(compact ? 20 : 26)} color="#8E8794" />
      <Text style={styles.removedText}>Foto entfernt</Text>
    </View>
  );
}

/**
 * One tile. 'sensitive' (the automatic check was unsure) stays blurred until the person taps
 * "Tippen zum Ansehen", like WhatsApp; 'removed' shows a placeholder.
 */
function Tile({ image, index, width, height, extra, revealed, onOpen, onReveal, onLongPress, onError }) {
  const hidden = image.state === 'sensitive' && !revealed;
  const label = image.state === 'removed'
    ? 'Foto entfernt'
    : hidden ? 'Unscharfes Foto. Tippen zum Ansehen' : `Foto ${index + 1} öffnen`;
  const onPress = image.state === 'removed'
    ? undefined
    : hidden ? () => onReveal?.(image.id) : () => onOpen?.(index);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.tile, { width, height }]}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={label}
    >
      {image.state === 'removed' || !(image.thumbUrl || image.url) ? (
        image.state === 'removed' ? <RemovedTile compact={width < s(150)} /> : <View style={[styles.fill, styles.empty]} />
      ) : (
        <Image
          source={{ uri: image.thumbUrl ?? image.url }}
          style={styles.fill}
          resizeMode="cover"
          blurRadius={hidden ? BLUR_RADIUS : 0}
          onError={onError}
          accessibilityIgnoresInvertColors
        />
      )}
      {hidden ? (
        <View style={[styles.fill, styles.sensitive]} pointerEvents="none">
          <Ionicons name="eye-off-outline" size={s(width < s(150) ? 20 : 26)} color={COLORS.white} />
          <Text style={styles.sensitiveText}>Tippen zum Ansehen</Text>
        </View>
      ) : null}
      {extra > 0 ? (
        <View style={[styles.fill, styles.extra]} pointerEvents="none">
          <Text style={styles.extraText}>+{extra}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * B4: photos of an album message as a WhatsApp-like grid (1 · 2 · 1+2 · 2×2 with "+N").
 * `upload` ({ done, total }) shows the progress while an own album is still being sent.
 * `revealAll`: own photos are never blurred for the sender.
 */
export default function AlbumGrid({ images, revealedIds, revealAll = false, upload = null, onOpen, onReveal, onLongPress, onImageError }) {
  const list = Array.isArray(images) ? images : [];
  const { rows, extra } = albumLayout(list.length);
  if (!rows.length) return null;
  const single = list.length === 1
    ? singleImageSize(list[0].width, list[0].height, { maxWidth: ALBUM_WIDTH, maxHeight: s(320), minHeight: s(120) })
    : null;
  const rowHeight = rows.length === 1 && rows[0].length === 2 ? s(170) : s(124);
  const lastShown = rows[rows.length - 1][rows[rows.length - 1].length - 1];

  return (
    <View style={[styles.grid, single && { width: single.width }]}>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={[styles.row, rowIndex > 0 && { marginTop: GAP }]}>
          {row.map((index, column) => {
            const tileWidth = single ? single.width : (ALBUM_WIDTH - GAP * (row.length - 1)) / row.length;
            const tileHeight = single ? single.height : (row.length === 1 ? s(150) : rowHeight);
            return (
              <View key={list[index].id} style={column > 0 ? { marginLeft: GAP } : null}>
                <Tile
                  image={list[index]}
                  index={index}
                  width={tileWidth}
                  height={tileHeight}
                  extra={index === lastShown ? extra : 0}
                  revealed={revealAll || Boolean(revealedIds?.has?.(list[index].id))}
                  onOpen={onOpen}
                  onReveal={onReveal}
                  onLongPress={onLongPress}
                  onError={onImageError}
                />
              </View>
            );
          })}
        </View>
      ))}
      {upload ? (
        <View style={[styles.fill, styles.uploading]} pointerEvents="none">
          <ActivityIndicator color={COLORS.white} />
          {upload.total > 1 ? <Text style={styles.uploadText}>{Math.min(upload.done, upload.total)} / {upload.total}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    width: ALBUM_WIDTH,
    borderRadius: s(14),
    overflow: 'hidden',
  },
  row: { flexDirection: 'row' },
  tile: {
    overflow: 'hidden',
    backgroundColor: '#140D18',
  },
  fill: { ...StyleSheet.absoluteFillObject },
  empty: { backgroundColor: '#140D18' },
  removed: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1A1220',
  },
  removedText: { color: '#8E8794', fontSize: sf(12.5), marginTop: sv(4) },
  sensitive: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,6,12,0.35)',
  },
  sensitiveText: {
    color: COLORS.white,
    fontSize: sf(13),
    fontWeight: '700',
    marginTop: sv(6),
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  extra: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,6,12,0.55)',
  },
  extraText: { color: COLORS.white, fontSize: sf(26), fontWeight: '700' },
  uploading: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10,6,12,0.45)',
  },
  uploadText: { color: COLORS.white, fontSize: sf(13), fontWeight: '700', marginTop: sv(6) },
});
