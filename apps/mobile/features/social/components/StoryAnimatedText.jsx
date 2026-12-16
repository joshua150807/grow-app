import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Text } from 'react-native';

import { TYPEWRITER_CHAR_MS, typewriterText } from '../utils/storyState';

const HOLD_MS = 1600;

/** Turns animations off when the device asks for less motion (accessibility setting). */
function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((value) => { if (alive) setReduce(Boolean(value)); }).catch(() => null);
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value) => setReduce(Boolean(value)));
    return () => { alive = false; subscription?.remove?.(); };
  }, []);
  return reduce;
}

function loopFor(animation, value) {
  const timing = (toValue, duration, easing = Easing.inOut(Easing.ease)) => Animated.timing(value, { toValue, duration, easing, useNativeDriver: true });
  switch (animation) {
    case 'pop':
      return Animated.loop(Animated.sequence([
        Animated.spring(value, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true }),
        Animated.delay(2200),
        timing(0, 160, Easing.in(Easing.ease)),
        Animated.delay(120),
      ]));
    case 'fade':
      return Animated.loop(Animated.sequence([timing(1, 700), Animated.delay(2000), timing(0, 500), Animated.delay(200)]));
    // pulse, wobble and float swing between 0 and 1 and back.
    default:
      return Animated.loop(Animated.sequence([timing(1, animation === 'float' ? 1400 : 700), timing(0, animation === 'float' ? 1400 : 700)]));
  }
}

function animatedStyle(animation, value) {
  switch (animation) {
    case 'pop':
      return { opacity: value.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] };
    case 'fade':
      return { opacity: value };
    case 'pulse':
      return { transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] };
    case 'wobble':
      return { transform: [{ rotate: value.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '4deg'] }) }] };
    case 'float':
      return { transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }] };
    default:
      return null;
  }
}

/**
 * S22g: story text with an animation (typewriter, pop, fade, pulse, wobble, float), looped so it can
 * be seen in the editor and the viewer alike. `still` (saving a picture, reduce motion) shows the
 * plain text. The typewriter keeps the hidden rest in place (transparent), so the box never jumps.
 */
export default function StoryAnimatedText({ text, style, animation = 'none', still = false }) {
  const reduce = useReduceMotion();
  const active = !still && !reduce && Boolean(animation) && animation !== 'none';
  const value = useRef(new Animated.Value(1)).current;
  const [elapsed, setElapsed] = useState(Number.POSITIVE_INFINITY);

  useEffect(() => {
    if (!active) {
      value.setValue(1);
      setElapsed(Number.POSITIVE_INFINITY);
      return undefined;
    }
    if (animation === 'typewriter') {
      const cycle = Array.from(`${text ?? ''}`).length * TYPEWRITER_CHAR_MS + HOLD_MS;
      const started = Date.now();
      setElapsed(0);
      const timer = setInterval(() => setElapsed((Date.now() - started) % cycle), TYPEWRITER_CHAR_MS);
      return () => clearInterval(timer);
    }
    value.setValue(0);
    const loop = loopFor(animation, value);
    loop.start();
    return () => loop.stop();
  }, [active, animation, text, value]);

  if (!active) return <Text style={style}>{text}</Text>;
  if (animation === 'typewriter') {
    const shown = typewriterText(text, elapsed);
    const rest = `${text ?? ''}`.slice(shown.length);
    return (
      <Text style={style} accessibilityLabel={text}>
        {shown}
        {rest ? <Text style={HIDDEN}>{rest}</Text> : null}
      </Text>
    );
  }
  return <Animated.Text style={[style, animatedStyle(animation, value)]}>{text}</Animated.Text>;
}

const HIDDEN = { color: 'transparent', textShadowColor: 'transparent' };
