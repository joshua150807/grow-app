import { ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../../components/ui/PressableScale';
import { s } from '../../../../constants/layout';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationsStyles';

export default function CategoryTiles({ types, counts, onPressType }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.tilesScroll}
      contentContainerStyle={styles.tilesRow}
    >
      {types.map((type) => (
        <View key={type.key} style={styles.tileSlot}>
          <PressableScale
            onPress={() => onPressType(type.key)}
            style={styles.tile}
            activeScale={0.96}
            haptic="light"
            accessibilityRole="button"
            accessibilityLabel={`${type.label} anzeigen`}
          >
            <View style={styles.tileGlow} />
            <View style={styles.tileIconWrap}>
              <Ionicons name={type.icon} size={s(28)} color={REC_THEME.gold} />
            </View>
            <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit>
              {type.tileLabel}
            </Text>
            <Text style={styles.tileTagline} numberOfLines={2}>
              {type.tagline}
            </Text>
            <View style={styles.tileFooter}>
              <Text style={styles.tileCount}>{counts[type.key] ?? 0}</Text>
              <View style={styles.tileChevron}>
                <Ionicons name="chevron-forward" size={12} color={REC_THEME.gold} />
              </View>
            </View>
          </PressableScale>
        </View>
      ))}
    </ScrollView>
  );
}
