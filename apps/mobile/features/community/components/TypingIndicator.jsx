import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { s, sv } from '../../../constants/layout';
import UserAvatar from './UserAvatar';

const AVATAR = s(38);

function Dot({ progress, index }) {
  const start = index * 0.2;
  const opacity = progress.interpolate({
    inputRange: [0, start, start + 0.2, start + 0.4, 1],
    outputRange: [0.35, 0.35, 1, 0.35, 0.35],
    extrapolate: 'clamp',
  });
  const translateY = progress.interpolate({
    inputRange: [0, start, start + 0.2, start + 0.4, 1],
    outputRange: [0, 0, -s(3), 0, 0],
    extrapolate: 'clamp',
  });
  return <Animated.View style={[styles.dot, { opacity, transform: [{ translateY }] }]} />;
}

/** B1: "… tippt" bubble on the other side of the chat. */
export default function TypingIndicator({ avatarUrl = null, username = null, label }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(progress, {
      toValue: 1,
      duration: 1200,
      easing: Easing.linear,
      useNativeDriver: true,
    }));
    loop.start();
    return () => loop.stop();
  }, [progress]);

  return (
    <View style={styles.row} accessible accessibilityLiveRegion="polite" accessibilityLabel={label}>
      <View style={styles.avatarRing}>
        <UserAvatar uri={avatarUrl} username={username} size={AVATAR} />
      </View>
      <View style={styles.bubble}>
        {[0, 1, 2].map((index) => <Dot key={index} progress={progress} index={index} />)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: s(14),
    marginTop: sv(10),
  },
  avatarRing: {
    width: AVATAR + s(4),
    height: AVATAR + s(4),
    borderRadius: (AVATAR + s(4)) / 2,
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: s(8),
  },
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(16),
    paddingVertical: sv(14),
    borderRadius: s(18),
    borderBottomLeftRadius: s(6),
    backgroundColor: '#1E1424',
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.16)',
  },
  dot: {
    width: s(8),
    height: s(8),
    borderRadius: s(4),
    marginHorizontal: s(3),
    backgroundColor: '#E7C98A',
  },
});
