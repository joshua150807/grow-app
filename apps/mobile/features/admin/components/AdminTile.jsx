import { Pressable, Text, View } from 'react-native';

import { adminStyles } from '../styles/adminScreenStyles';

/** Small number tile (value + label), optionally tappable. */
export default function AdminTile({ value, label, onPress }) {
  const content = (
    <>
      <Text style={adminStyles.tileValue} numberOfLines={1}>{value}</Text>
      <Text style={adminStyles.tileLabel} numberOfLines={2}>{label}</Text>
    </>
  );
  if (!onPress) return <View style={adminStyles.tile}>{content}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [adminStyles.tile, pressed && adminStyles.cardPressed]} accessibilityRole="button">
      {content}
    </Pressable>
  );
}
