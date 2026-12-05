import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import { communityStyles as styles } from '../styles/communityStyles';

export default function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;

  return (
    <View style={styles.errorBanner} accessibilityRole="alert">
      <Ionicons name="alert-circle-outline" size={s(16)} color={COLORS.errorLight} />
      <Text style={styles.errorBannerText}>{message}</Text>
      {onDismiss ? (
        <Pressable onPress={onDismiss} hitSlop={s(8)} accessibilityLabel="Hinweis schließen">
          <Ionicons name="close" size={s(16)} color={COLORS.textDim} />
        </Pressable>
      ) : null}
    </View>
  );
}
