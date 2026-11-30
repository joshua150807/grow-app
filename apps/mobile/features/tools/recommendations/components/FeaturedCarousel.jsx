import { useCallback, useState } from 'react';
import { FlatList, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../../components/ui/PressableScale';
import { SCREEN, s } from '../../../../constants/layout';
import { RECOMMENDATION_TYPES } from '../data/recommendationsData';
import { getRecommendationTypeConfig } from '../utils/recommendationUtils';
import RecommendationCover from './RecommendationCover';
import GrowScoreBadge from './GrowScoreBadge';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles, FEATURED_CARD_WIDTH, FEATURED_GAP } from '../styles/recommendationsStyles';

const COVER_WIDTH = s(96);
const COVER_HEIGHT = s(138);
const SNAP_INTERVAL = FEATURED_CARD_WIDTH + FEATURED_GAP;

export default function FeaturedCarousel({ items, savedIds, onPressItem, onToggleSaved }) {
  const [activeIndex, setActiveIndex] = useState(0);

  const handleScrollEnd = useCallback((event) => {
    const offset = event.nativeEvent.contentOffset.x;
    setActiveIndex(Math.max(0, Math.round(offset / SNAP_INTERVAL)));
  }, []);

  const renderItem = useCallback(
    ({ item }) => {
      const saved = savedIds.includes(item.id);
      const typeConfig = getRecommendationTypeConfig(RECOMMENDATION_TYPES, item.type);

      return (
        <PressableScale onPress={() => onPressItem(item)} style={styles.featuredCard} activeScale={0.99}>
          <View style={styles.featuredGlow} />
          <View style={styles.featuredTopRow}>
            <RecommendationCover item={item} width={COVER_WIDTH} height={COVER_HEIGHT} />

            <View style={styles.featuredInfo}>
              <View style={styles.featuredTypePill}>
                <Ionicons name={typeConfig.icon} size={11} color={REC_THEME.pillText} />
                <Text style={styles.featuredTypeText}>{typeConfig.label}</Text>
              </View>
              <Text style={styles.featuredTitle} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.featuredCreator} numberOfLines={1}>
                {item.creator}
              </Text>
              <Text style={styles.featuredTagline} numberOfLines={SCREEN.isSmall ? 2 : 3}>
                {item.tagline}
              </Text>
            </View>
          </View>

          <View style={styles.featuredWhy}>
            <View style={styles.featuredWhyHeader}>
              <Ionicons name="sparkles" size={14} color={REC_THEME.gold} />
              <Text style={styles.featuredWhyTitle}>Warum Grow?</Text>
            </View>
            <Text style={styles.featuredWhyText} numberOfLines={3}>
              {item.why}
            </Text>
          </View>

          <View style={styles.featuredFooter}>
            <GrowScoreBadge score={item.growScore} />
            <PressableScale
              onPress={() => onToggleSaved(item.id)}
              style={[styles.featuredSaveButton, saved && styles.featuredSaveButtonActive]}
              activeScale={0.95}
              haptic="light"
            >
              <Ionicons
                name={saved ? 'bookmark' : 'bookmark-outline'}
                size={16}
                color={saved ? REC_THEME.black : REC_THEME.gold}
              />
              <Text style={[styles.featuredSaveText, saved && styles.featuredSaveTextActive]}>
                {saved ? 'Gemerkt' : 'Merken'}
              </Text>
            </PressableScale>
          </View>
        </PressableScale>
      );
    },
    [onPressItem, onToggleSaved, savedIds]
  );

  if (!items.length) return null;

  return (
    <View style={styles.featuredSection}>
      <Text style={styles.sectionKicker}>HEUTE EMPFOHLEN</Text>

      <FlatList
        horizontal
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        snapToInterval={SNAP_INTERVAL}
        decelerationRate="fast"
        disableIntervalMomentum
        contentContainerStyle={styles.featuredList}
        onMomentumScrollEnd={handleScrollEnd}
      />

      {items.length > 1 ? (
        <View style={styles.dotsRow}>
          {items.map((item, index) => (
            <View key={item.id} style={[styles.dot, index === activeIndex && styles.dotActive]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
