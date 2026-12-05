import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import VideoRatingSlider from '../../feed/components/VideoRatingSlider';
import { useVideoRating } from '../../feed/hooks/useVideoRating';
import ShareVideoSheet from '../components/ShareVideoSheet';
import { useCurrentUserId } from '../hooks/useCurrentUserId';
import { useMountedRef } from '../hooks/useMountedRef';
import { getSharedVideo } from '../services/videoShareApi';
import { getCommunityErrorMessage } from '../utils/communityErrors';
import { getVideoDisplayTitle } from '../utils/videoTitle';

function VideoPlayer({ source }) {
  const [paused, setPaused] = useState(false);
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = true;
    instance.play();
  });

  const togglePlayback = useCallback(() => {
    if (paused) {
      player.play();
    } else {
      player.pause();
    }
    setPaused((value) => !value);
  }, [paused, player]);

  return (
    <Pressable style={styles.videoWrap} onPress={togglePlayback} accessibilityLabel={paused ? 'Abspielen' : 'Pausieren'}>
      <VideoView style={styles.video} player={player} contentFit="contain" nativeControls={false} />
      {paused ? (
        <View style={styles.playOverlay} pointerEvents="none">
          <Ionicons name="play" size={s(40)} color={COLORS.white} />
        </View>
      ) : null}
    </Pressable>
  );
}

export default function SingleVideoScreen() {
  const { videoId: rawId } = useLocalSearchParams();
  const videoId = Array.isArray(rawId) ? rawId[0] : rawId;
  const mountedRef = useMountedRef();
  const requestIdRef = useRef(0);
  const [video, setVideo] = useState(null);
  const [error, setError] = useState(null);
  const [shareVideo, setShareVideo] = useState(null);
  const userId = useCurrentUserId();
  const { height } = useWindowDimensions();
  // Same rating as in the feed (video_ratings), so a video opened from a chat can be rated too.
  const { activeRating, rate } = useVideoRating({ userId, videoId: video?.id ?? null, isActive: Boolean(video) });
  const displayTitle = getVideoDisplayTitle(video?.title);
  const ratingTop = Math.max(sv(230), Math.min(height * 0.32, height - sv(390)));

  const load = useCallback(async () => {
    if (!videoId) return;
    const requestId = ++requestIdRef.current;
    setError(null);
    try {
      const next = await getSharedVideo(videoId);
      if (mountedRef.current && requestId === requestIdRef.current) setVideo(next);
    } catch (err) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setError(getCommunityErrorMessage(err, 'Video konnte nicht geladen werden.'));
      }
    }
  }, [mountedRef, videoId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ animation: 'fade', gestureEnabled: true }} />
      {video ? <VideoPlayer source={video.source} /> : null}

      {!video && !error ? <ActivityIndicator color={COLORS.gold} style={styles.spinner} /> : null}
      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="videocam-off-outline" size={s(40)} color={COLORS.textDim} />
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={load} style={styles.retryButton}>
            <Text style={styles.retryText}>Erneut versuchen</Text>
          </Pressable>
        </View>
      ) : null}

      {video && userId ? (
        <View style={[styles.ratingSide, { top: ratingTop }]} pointerEvents="box-none">
          <VideoRatingSlider
            currentRating={activeRating}
            onRatingSubmit={rate}
            onRatingClear={() => rate(null)}
          />
        </View>
      ) : null}

      <SafeAreaView style={styles.topBar} edges={['top']} pointerEvents="box-none">
        <Pressable onPress={() => router.back()} style={styles.iconButton} hitSlop={s(8)} accessibilityLabel="Schließen">
          <Ionicons name="close" size={s(26)} color={COLORS.white} />
        </Pressable>
        {video ? (
          <Pressable onPress={() => setShareVideo(video)} style={styles.iconButton} hitSlop={s(8)} accessibilityLabel="Video teilen">
            <Ionicons name="paper-plane-outline" size={s(24)} color={COLORS.gold} />
          </Pressable>
        ) : null}
      </SafeAreaView>

      {displayTitle ? (
        <SafeAreaView style={styles.bottomBar} edges={['bottom']} pointerEvents="none">
          <Text style={styles.title} numberOfLines={2}>{displayTitle}</Text>
        </SafeAreaView>
      ) : null}

      <ShareVideoSheet video={shareVideo} onClose={() => setShareVideo(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  videoWrap: {
    ...StyleSheet.absoluteFillObject,
  },
  video: {
    flex: 1,
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinner: {
    flex: 1,
  },
  ratingSide: {
    position: 'absolute',
    right: s(5),
    alignItems: 'center',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: s(12),
  },
  iconButton: {
    width: s(44),
    height: s(44),
    borderRadius: s(22),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    marginTop: sv(6),
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: s(20),
    paddingBottom: sv(16),
  },
  title: {
    color: COLORS.white,
    fontSize: sf(16),
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: s(4),
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(30),
  },
  errorText: {
    color: COLORS.textSecondary,
    fontSize: sf(15),
    textAlign: 'center',
    marginTop: sv(12),
  },
  retryButton: {
    marginTop: sv(16),
    paddingHorizontal: s(18),
    paddingVertical: sv(10),
    borderRadius: s(12),
    backgroundColor: COLORS.gold,
  },
  retryText: {
    color: COLORS.background,
    fontSize: sf(14),
    fontWeight: '800',
  },
});
