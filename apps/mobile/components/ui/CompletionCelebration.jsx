import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioPlayer } from 'expo-audio';

import { COLORS } from '../../constants/colors';
import { s, sf, sv } from '../../constants/layout';
import { HAPTIC_TYPE, triggerHaptic } from '../../lib/haptics';
import { logger } from '../../lib/logger';

const completionSound = require('../../assets/sounds/deepwork-done.mp3');

export const COMPLETION_MESSAGE = 'Du bist deinem Ziel wieder einen Schritt näher.';

const PARTICLE_COUNT = 14;
const PARTICLES = Array.from({ length: PARTICLE_COUNT }, (_, index) => {
  const angle = (index / PARTICLE_COUNT) * Math.PI * 2;
  const distance = s(index % 2 === 0 ? 110 : 84);
  return {
    key: index,
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance,
    size: s(index % 3 === 0 ? 9 : 6),
    color: index % 3 === 0 ? COLORS.softGold : index % 3 === 1 ? COLORS.gold : COLORS.warmGold,
  };
});

/**
 * Celebration shown after finishing something (a training, a run, …): animated badge,
 * success haptic and a short sound. The sound follows the device: in silent mode it stays
 * muted (expo-audio respects the iOS ring/silent switch by default).
 */
export default function CompletionCelebration({
  visible,
  title = 'Geschafft!',
  message,
  buttonLabel = 'Weiter',
  onClose,
  children = null,
}) {
  const player = useAudioPlayer(completionSound);
  const insets = useSafeAreaInsets();
  const text = message ?? COMPLETION_MESSAGE;

  const backdrop = useRef(new Animated.Value(0)).current;
  const badge = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const content = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return undefined;

    triggerHaptic(HAPTIC_TYPE.success);
    try {
      player.seekTo(0);
      player.play();
    } catch (error) {
      logger.debug('Abschluss-Sound konnte nicht abgespielt werden:', error);
    }
    // A second, lighter tap when the badge lands makes the moment feel physical.
    const secondTap = setTimeout(() => triggerHaptic(HAPTIC_TYPE.light), 320);

    [backdrop, badge, ring, burst, content].forEach((value) => value.setValue(0));
    const animation = Animated.parallel([
      Animated.timing(backdrop, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(badge, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
      Animated.timing(ring, { toValue: 1, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(burst, { toValue: 1, duration: 850, delay: 80, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(content, { toValue: 1, duration: 420, delay: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    animation.start();

    return () => {
      clearTimeout(secondTap);
      animation.stop();
    };
  }, [visible, player, backdrop, badge, ring, burst, content]);

  return (
    <Modal visible={Boolean(visible)} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View
        style={[
          styles.backdrop,
          { opacity: backdrop, paddingTop: insets.top + sv(16), paddingBottom: insets.bottom + sv(16) },
        ]}
      >
        <View style={styles.center}>
          <View style={styles.badgeArea} pointerEvents="none">
            <Animated.View
              style={[
                styles.ring,
                {
                  opacity: ring.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.7, 0] }),
                  transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.6, 2.1] }) }],
                },
              ]}
            />
            {PARTICLES.map((particle) => (
              <Animated.View
                key={particle.key}
                style={[
                  styles.particle,
                  {
                    width: particle.size,
                    height: particle.size,
                    borderRadius: particle.size / 2,
                    backgroundColor: particle.color,
                    opacity: burst.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] }),
                    transform: [
                      { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, particle.x] }) },
                      { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, particle.y] }) },
                      { scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
                    ],
                  },
                ]}
              />
            ))}
            <Animated.View
              style={[
                styles.badge,
                {
                  transform: [
                    { scale: badge.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
                    { rotate: badge.interpolate({ inputRange: [0, 1], outputRange: ['-20deg', '0deg'] }) },
                  ],
                },
              ]}
            >
              <Ionicons name="checkmark" size={s(54)} color={COLORS.nearBlack} />
            </Animated.View>
          </View>

          <Animated.View
            style={[
              styles.content,
              {
                opacity: content,
                transform: [{ translateY: content.interpolate({ inputRange: [0, 1], outputRange: [sv(16), 0] }) }],
              },
            ]}
          >
            <Text style={styles.title}>{title}</Text>
            <Text style={[styles.message, children ? styles.messageWithChildren : null]}>{text}</Text>
            {children ? (
              // Extra content (e.g. a long list of new PRs) scrolls on its own so the button
              // below always stays on screen and the user can leave the celebration.
              <ScrollView
                style={styles.childrenScroll}
                contentContainerStyle={styles.childrenContent}
                showsVerticalScrollIndicator
                bounces={false}
              >
                {children}
              </ScrollView>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
            >
              <Text style={styles.buttonText}>{buttonLabel}</Text>
            </Pressable>
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const BADGE_SIZE = s(104);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5,5,8,0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: s(28),
  },
  center: {
    alignItems: 'center',
    width: '100%',
    maxHeight: '100%',
  },
  badgeArea: {
    width: s(240),
    height: s(240),
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: BADGE_SIZE / 2,
    borderWidth: s(3),
    borderColor: COLORS.gold,
  },
  particle: {
    position: 'absolute',
  },
  badge: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: BADGE_SIZE / 2,
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.gold,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 24,
    elevation: 12,
  },
  content: {
    alignItems: 'center',
    width: '100%',
    flexShrink: 1,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: sf(28),
    fontWeight: '900',
    textAlign: 'center',
    marginBottom: sv(10),
  },
  message: {
    color: COLORS.softGold,
    fontSize: sf(16),
    lineHeight: sf(23),
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: sv(30),
    paddingHorizontal: s(8),
  },
  messageWithChildren: {
    marginBottom: sv(16),
  },
  childrenScroll: {
    width: '100%',
    flexGrow: 0,
    flexShrink: 1,
    marginBottom: sv(24),
  },
  childrenContent: {
    flexGrow: 0,
  },
  button: {
    minWidth: s(200),
    paddingVertical: sv(15),
    paddingHorizontal: s(28),
    borderRadius: s(16),
    backgroundColor: COLORS.gold,
    alignItems: 'center',
  },
  buttonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  buttonText: {
    color: COLORS.nearBlack,
    fontSize: sf(16),
    fontWeight: '800',
  },
});
