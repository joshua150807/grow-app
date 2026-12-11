import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import { gifBubbleSize, gifPreviewText } from '../utils/chatGifs';

/** Full view of a GIF/sticker in the larger GIPHY rendition; tap anywhere closes it. */
function GifViewer({ gif, onClose }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (!gif) return null;
  const maxWidth = width - s(32);
  const maxHeight = height - insets.top - insets.bottom - sv(120);
  let w = maxWidth;
  let h = (maxWidth * gif.height) / gif.width;
  if (h > maxHeight) {
    h = maxHeight;
    w = (maxHeight * gif.width) / gif.height;
  }
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.viewer} onPress={onClose} accessibilityLabel="Schließen">
        <Pressable onPress={onClose} hitSlop={s(10)} style={[styles.viewerClose, { top: insets.top + sv(12) }]} accessibilityRole="button" accessibilityLabel="Schließen">
          <Ionicons name="close" size={s(28)} color={COLORS.white} />
        </Pressable>
        <Image source={{ uri: gif.largeUrl }} style={{ width: w, height: h }} resizeMode="contain" accessibilityLabel={gif.title ?? gifPreviewText(gif.type)} />
        <Text style={[styles.viewerAttribution, { bottom: insets.bottom + sv(16) }]}>Powered by GIPHY</Text>
      </Pressable>
    </Modal>
  );
}

/**
 * B6: a GIF or sticker in the chat. No bubble frame (like WhatsApp); stickers keep their
 * transparency. Tap opens the full view, a failed send retries. If GIPHY removed the GIF, a
 * placeholder takes its place.
 */
export default function GifBubble({ message, onPressFailed, onLongPress, meta }) {
  const gif = message.gif;
  const [failedLoad, setFailedLoad] = useState(false);
  const [open, setOpen] = useState(false);
  const size = gifBubbleSize(gif);
  const sticker = gif.type === 'sticker';
  const sendFailed = message.status === 'failed';
  const pending = message.status === 'pending';

  const handlePress = () => {
    if (sendFailed) onPressFailed?.(message);
    else if (!pending && !failedLoad) setOpen(true);
  };

  return (
    <View>
      <Pressable
        onPress={handlePress}
        onLongPress={onLongPress ? () => onLongPress(message) : undefined}
        delayLongPress={350}
        style={[styles.frame, sticker ? styles.stickerFrame : styles.gifFrame, size, pending && styles.pending]}
        accessibilityRole="imagebutton"
        accessibilityLabel={`${gifPreviewText(gif.type)}${gif.title ? `: ${gif.title}` : ''}`}
        accessibilityHint={sendFailed ? 'Tippen zum Wiederholen' : 'Öffnet das GIF groß'}
      >
        {failedLoad ? (
          <View style={styles.missing}>
            <Ionicons name="image-outline" size={s(26)} color={COLORS.textDim} />
            <Text style={styles.missingText}>{sticker ? 'Sticker' : 'GIF'} nicht mehr verfügbar</Text>
          </View>
        ) : (
          <Image source={{ uri: gif.url }} style={size} resizeMode={sticker ? 'contain' : 'cover'} onError={() => setFailedLoad(true)} />
        )}
        {!sticker && !failedLoad ? <Text style={styles.badge}>GIF</Text> : null}
      </Pressable>
      <View style={[styles.meta, sticker && styles.stickerMeta]}>{meta}</View>
      {open ? <GifViewer gif={gif} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: s(16), overflow: 'hidden' },
  gifFrame: { backgroundColor: 'rgba(255,255,255,0.06)' },
  stickerFrame: { backgroundColor: 'transparent' },
  pending: { opacity: 0.6 },
  badge: {
    position: 'absolute',
    left: s(8),
    top: sv(8),
    paddingHorizontal: s(6),
    paddingVertical: sv(1),
    borderRadius: s(6),
    overflow: 'hidden',
    backgroundColor: 'rgba(10,6,12,0.6)',
    color: COLORS.white,
    fontSize: sf(10),
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  meta: {
    position: 'absolute',
    right: s(6),
    bottom: s(6),
    paddingHorizontal: s(8),
    paddingVertical: sv(2),
    borderRadius: s(10),
    backgroundColor: 'rgba(10,6,12,0.6)',
  },
  stickerMeta: { position: 'relative', right: 0, bottom: 0, alignSelf: 'flex-end', marginTop: sv(2) },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: sv(6),
    paddingHorizontal: s(10),
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  missingText: { color: COLORS.textDim, fontSize: sf(12), textAlign: 'center' },
  viewer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(4,2,6,0.94)',
  },
  viewerClose: { position: 'absolute', right: s(18) },
  viewerAttribution: { position: 'absolute', color: '#9C94A3', fontSize: sf(11), fontWeight: '600' },
});
