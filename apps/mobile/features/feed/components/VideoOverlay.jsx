import { useEffect, useRef } from 'react';
import { Animated, View, Text, StyleSheet, TouchableOpacity, Image, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sv, sf } from '../../../constants/layout';
import TourTarget from '../../onboarding/components/TourTarget';
import VideoRatingSlider from './VideoRatingSlider';
import { GROW_POINTS_ICON } from '../../../constants/toolAssets';
import UserAvatar from '../../community/components/UserAvatar';

export default function VideoOverlay({
  saved = false,
  onToggleSaved = () => {},
  isPaused = false,
  onResume = () => {},
  onMuteAndResume = () => {},
  isMuted = false,
  showPointReward = false,
  activeRating = null,
  onRate = () => {},
  onRatingDragStart = () => {},
  onRatingDragEnd = () => {},
  isActive = false,
  onShare = null,
  reposted = false,
  onToggleRepost = null,
  creator = null,
  onOpenCreator = null,
}) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pointFlyY = useRef(new Animated.Value(0)).current;
  const pointOpacity = useRef(new Animated.Value(0)).current;
  const pointScale = useRef(new Animated.Value(0.86)).current;

  useEffect(() => {
    if (!showPointReward) {
      pointFlyY.setValue(0);
      pointOpacity.setValue(0);
      pointScale.setValue(0.86);
      return;
    }

    pointFlyY.setValue(0);
    pointOpacity.setValue(0);
    pointScale.setValue(0.86);

    Animated.parallel([
      Animated.timing(pointFlyY, {
        toValue: -sv(54),
        duration: 900,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(pointOpacity, {
          toValue: 1,
          duration: 120,
          useNativeDriver: true,
        }),
        Animated.timing(pointOpacity, {
          toValue: 0,
          duration: 520,
          delay: 260,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.spring(pointScale, {
          toValue: 1.12,
          speed: 18,
          bounciness: 8,
          useNativeDriver: true,
        }),
        Animated.timing(pointScale, {
          toValue: 0.96,
          duration: 560,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [pointFlyY, pointOpacity, pointScale, showPointReward]);

  const handleClearRating = () => {
    onRate(null);
  };

  const rightSideTop = Math.max(sv(230), Math.min(height * 0.32, height - sv(390)));

  return (
    <View style={styles.container} pointerEvents="box-none">
      {creator ? (
        // Creator-System: who made this video; a tap opens the profile.
        <TouchableOpacity
          style={[styles.creatorChip, { bottom: insets.bottom + sv(64) }]}
          onPress={onOpenCreator ?? undefined}
          disabled={!onOpenCreator}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`Profil von ${creator.username} öffnen`}
        >
          <UserAvatar uri={creator.avatarUrl} username={creator.username} size={s(30)} />
          <Text style={styles.creatorName} numberOfLines={1}>{creator.username}</Text>
          <Ionicons name="checkmark-circle" size={s(14)} color={COLORS.gold} />
        </TouchableOpacity>
      ) : null}
      <View style={[styles.rightSide, { top: rightSideTop }]} pointerEvents="box-none">
        <TourTarget
          id={isActive ? 'feed-actions' : null}
          style={styles.actionsTarget}
          pointerEvents="box-none"
        >
          <VideoRatingSlider
            currentRating={activeRating}
            onRatingSubmit={onRate}
            onRatingClear={handleClearRating}
            onDragStart={onRatingDragStart}
            onDragEnd={onRatingDragEnd}
          />

          <TouchableOpacity
            style={styles.saveButton}
            onPress={onToggleSaved}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {saved ? (
              <Ionicons name="bookmark" size={s(31)} color={COLORS.gold} />
            ) : (
              <Feather name="bookmark" size={s(31)} color={COLORS.gold} />
            )}
          </TouchableOpacity>

          {onToggleRepost ? (
            <TouchableOpacity
              style={styles.shareButton}
              onPress={onToggleRepost}
              activeOpacity={0.8}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityState={{ selected: reposted }}
              accessibilityLabel={reposted ? 'Repost entfernen' : 'Auf deinem Profil reposten'}
            >
              <Ionicons name={reposted ? 'repeat' : 'repeat-outline'} size={s(30)} color={reposted ? COLORS.warmGold : COLORS.gold} />
              {reposted ? <View style={styles.repostDot} /> : null}
            </TouchableOpacity>
          ) : null}

          {onShare ? (
            <TouchableOpacity
              style={styles.shareButton}
              onPress={onShare}
              activeOpacity={0.8}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Video teilen"
            >
              <Ionicons name="paper-plane-outline" size={s(28)} color={COLORS.gold} />
            </TouchableOpacity>
          ) : null}

          {showPointReward && (
            <Animated.View
              style={[
                styles.pointBubble,
                {
                  opacity: pointOpacity,
                  transform: [
                    { translateY: pointFlyY },
                    { scale: pointScale },
                  ],
                },
              ]}
              pointerEvents="none"
            >
              <Image
                source={GROW_POINTS_ICON}
                style={styles.pointBubbleImage}
                resizeMode="contain"
              />
              <Text style={styles.pointBubbleText}>+1</Text>
            </Animated.View>
          )}
        </TourTarget>
      </View>

      {isPaused && (
        <View style={styles.pauseOverlay} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.muteResumeButton}
            onPress={onMuteAndResume}
            activeOpacity={0.85}
          >
            <Ionicons
              name={isMuted ? 'volume-mute' : 'volume-high'}
              size={s(18)}
              color={COLORS.white}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.playButton}
            onPress={onResume}
            activeOpacity={0.85}
          >
            <Ionicons name="play" size={s(34)} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  creatorChip: {
    position: 'absolute',
    left: s(14),
    maxWidth: '62%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: sv(4),
    paddingLeft: s(4),
    paddingRight: s(10),
    borderRadius: s(20),
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },

  creatorName: {
    color: COLORS.white,
    fontSize: sf(14),
    fontWeight: '800',
    marginHorizontal: s(6),
    flexShrink: 1,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 3,
  },

  rightSide: {
    position: 'absolute',
    right: s(5),
    alignItems: 'center',
  },

  actionsTarget: {
    alignItems: 'center',
  },

  saveButton: {
    marginTop: sv(30),
    width: s(42),
    height: s(42),
    justifyContent: 'center',
    alignItems: 'center',
    transform: [{ translateX: s(2,2) }],
  },

  shareButton: {
    marginTop: sv(18),
    width: s(42),
    height: s(42),
    justifyContent: 'center',
    alignItems: 'center',
  },

  repostDot: {
    position: 'absolute',
    bottom: s(2),
    width: s(5),
    height: s(5),
    borderRadius: s(3),
    backgroundColor: COLORS.warmGold,
  },

  pauseOverlay: {
    position: 'absolute',
    top: '50%',
    left: 0,
    right: 0,
    alignItems: 'center',
    transform: [{ translateY: -sv(72) }],
  },

  muteResumeButton: {
    width: s(46),
    height: s(46),
    borderRadius: s(23),
    marginBottom: sv(14),
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },

  playButton: {
    width: s(72),
    height: s(72),
    borderRadius: s(36),
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingLeft: s(4),
  },

  pointBubble: {
    marginTop: sv(58),
    width: s(42),
    height: s(42),
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: COLORS.black,
    shadowOpacity: 0.24,
    shadowRadius: s(7),
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },

  pointBubbleImage: {
    position: 'absolute',
    width: '100%',
    height: '100%',
  },

  pointBubbleText: {
    color: COLORS.gold,
    fontSize: sf(11),
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: s(3),
    transform: [{ translateY: s(25) }],
  },
});
