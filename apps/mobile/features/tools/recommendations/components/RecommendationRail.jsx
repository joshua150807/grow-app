import { useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../../components/ui/PressableScale';
import { s } from '../../../../constants/layout';
import RecommendationCover from './RecommendationCover';
import GrowScoreBadge from './GrowScoreBadge';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationCardStyles';

const COVER_SIZES = {
  portrait: { width: s(100), height: s(144) },
  square: { width: s(124), height: s(124) },
  landscape: { width: s(184), height: s(104) },
};

const META_WIDTHS = StyleSheet.create({
  portrait: { width: COVER_SIZES.portrait.width },
  square: { width: COVER_SIZES.square.width },
  landscape: { width: COVER_SIZES.landscape.width },
});

export default function RecommendationRail({ title, shape, items, savedIds, onPressItem, onShowAll }) {
  const shapeKey = COVER_SIZES[shape] ? shape : 'square';
  const coverSize = COVER_SIZES[shapeKey];

  const renderItem = useCallback(
    ({ item }) => {
      const saved = savedIds.includes(item.id);

      return (
        <PressableScale onPress={() => onPressItem(item)} style={styles.railItem} activeScale={0.97}>
          <View>
            <RecommendationCover item={item} width={coverSize.width} height={coverSize.height} />
            {saved ? (
              <View style={styles.railSavedDot}>
                <Ionicons name="bookmark" size={11} color={REC_THEME.black} />
              </View>
            ) : null}
          </View>
          <View style={[styles.railMeta, META_WIDTHS[shapeKey]]}>
            <Text style={styles.railTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <GrowScoreBadge score={item.growScore} compact />
          </View>
        </PressableScale>
      );
    },
    [coverSize.height, coverSize.width, onPressItem, savedIds, shapeKey]
  );

  if (!items.length) return null;

  return (
    <View style={styles.rail}>
      <View style={styles.railHeader}>
        <Text style={styles.railHeading}>{title}</Text>
        <Pressable onPress={onShowAll} hitSlop={8} style={styles.railShowAll}>
          <Text style={styles.railShowAllText}>Alle anzeigen</Text>
          <Ionicons name="chevron-forward" size={14} color={REC_THEME.textMuted} />
        </Pressable>
      </View>

      <FlatList
        horizontal
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.railContent}
      />
    </View>
  );
}
