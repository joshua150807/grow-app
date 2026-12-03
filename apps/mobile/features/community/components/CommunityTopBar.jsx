import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import { communityStyles as styles } from '../styles/communityStyles';

export default function CommunityTopBar({ backLabel = 'Zurück', onBack, right = null }) {
  return (
    <View style={styles.topBar}>
      {onBack ? (
        <Pressable onPress={onBack} style={styles.backButton} hitSlop={s(8)} accessibilityRole="button">
          <Ionicons name="chevron-back" size={s(24)} color={COLORS.softGold} />
          <Text style={styles.backText}>{backLabel}</Text>
        </Pressable>
      ) : <View />}
      {right}
    </View>
  );
}
