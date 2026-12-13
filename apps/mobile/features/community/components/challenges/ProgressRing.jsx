import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';

/** C2: gold progress ring; `percent` 0..1. Children sit in the middle. */
export default function ProgressRing({ percent = 0, size = s(64), stroke = s(6), done = false, dim = false, children }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const value = Math.min(1, Math.max(0, Number(percent) || 0));
  const color = done ? COLORS.closeFriends : COLORS.gold;
  // Same id means same colors, so repeated ids on one page (web) do not matter.
  const gradientId = done ? 'challengeRingDone' : 'challengeRingGold';
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={done ? '#7FE0A6' : '#F6E2B0'} />
            <Stop offset="1" stopColor={color} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke="rgba(231,201,138,0.14)" strokeWidth={stroke} fill="none" />
        {value > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={`url(#${gradientId})`}
            strokeOpacity={dim ? 0.45 : 1}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={circumference * (1 - value)}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
