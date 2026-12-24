import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';

/**
 * Looping, muted-by-default video for posts (S11). Plays only while `playing` (visible page),
 * a tap toggles the sound. The poster (thumbnail) shows until the first frame.
 * S17c: `silent` (music plays instead) keeps the video muted and hides its sound button.
 */
export default function PostVideo({ media, width, height, playing, onEnd, loop = true, contentFit = 'cover', silent = false }) {
  const [muted, setMuted] = useState(true);
  const player = useVideoPlayer(media.url ? { uri: media.url } : null, (instance) => {
    instance.loop = loop;
    instance.muted = true;
  });

  useEffect(() => {
    if (!player) return;
    if (playing) player.play(); else player.pause();
  }, [player, playing]);

  useEffect(() => {
    if (player) player.muted = silent || muted;
  }, [player, muted, silent]);

  useEffect(() => {
    if (!player || !onEnd) return undefined;
    const subscription = player.addListener('playToEnd', onEnd);
    return () => subscription.remove();
  }, [player, onEnd]);

  return (
    <View style={{ width, height, backgroundColor: COLORS.black }}>
      {media.thumbUrl ? <Image source={{ uri: media.thumbUrl }} style={StyleSheet.absoluteFill} resizeMode={contentFit} /> : null}
      <VideoView style={{ width, height }} player={player} contentFit={contentFit} nativeControls={false} />
      {silent ? null : (
      <Pressable
        onPress={() => setMuted((value) => !value)}
        style={styles.mute}
        hitSlop={s(10)}
        accessibilityRole="button"
        accessibilityLabel={muted ? 'Ton an' : 'Ton aus'}
      >
        <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={s(14)} color={COLORS.white} />
      </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  mute: {
    position: 'absolute',
    right: s(10),
    bottom: s(10),
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: s(14),
    padding: s(6),
  },
});
