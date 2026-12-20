import Svg, { Circle, Path } from 'react-native-svg';

/**
 * Tab icon "Sprechgruppe" (variant 03 of the designer's sheet): a speech bubble with two people.
 * Drawn on a 32×32 grid as outlines, so it matches the Ionicons outline style of the other tabs.
 */
export default function CommunityTabIcon({ size = 26, color = '#E7C98A', strokeWidth = 2 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      {/* Bubble with the tail bottom left */}
      <Path
        d="M9 4.5h14a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H13.2l-5.4 4.2a.6.6 0 0 1-1-.5v-3.9A6 6 0 0 1 3 18.5v-8a6 6 0 0 1 6-6Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      {/* Two people */}
      <Circle cx="12.6" cy="11.6" r="2.4" stroke={color} strokeWidth={strokeWidth * 0.85} />
      <Circle cx="19.6" cy="11.6" r="2.4" stroke={color} strokeWidth={strokeWidth * 0.85} />
      <Path d="M8.4 19.6a4.3 4.3 0 0 1 8.4 0" stroke={color} strokeWidth={strokeWidth * 0.85} strokeLinecap="round" />
      <Path d="M15.4 19.6a4.3 4.3 0 0 1 8.4 0" stroke={color} strokeWidth={strokeWidth * 0.85} strokeLinecap="round" />
    </Svg>
  );
}
