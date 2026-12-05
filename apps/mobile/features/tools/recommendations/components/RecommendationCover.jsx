import { Image, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { RECOMMENDATION_TYPES } from '../data/recommendationsData';
import { getCoverTone, getRecommendationTypeConfig } from '../utils/recommendationUtils';
import { styles } from '../styles/recommendationCoverStyles';

// Generiertes Platzhalter-Cover. Sobald ein Eintrag ein `image` hat, wird stattdessen das Bild gezeigt.
export default function RecommendationCover({ item, width, height }) {
  const sizeStyle = { width, height };

  if (item.image) {
    return (
      <View style={[styles.cover, sizeStyle]}>
        <Image source={item.image} style={styles.image} resizeMode="cover" />
      </View>
    );
  }

  const tone = getCoverTone(item.coverTone);
  const typeConfig = getRecommendationTypeConfig(RECOMMENDATION_TYPES, item.type);
  const isLandscape = width > height * 1.2;
  const base = Math.min(width, isLandscape ? height * 1.3 : height);
  const titleSize = Math.max(10, Math.round(base * (isLandscape ? 0.15 : 0.14)));
  const metaSize = Math.max(7.5, Math.round(base * 0.075 * 10) / 10);
  const iconSize = Math.max(10, Math.round(base * 0.1));

  const toneStyles = {
    cover: { backgroundColor: tone.background },
    frame: { borderColor: tone.frame },
    glow: { backgroundColor: tone.glow, width: base * 0.9, height: base * 0.9, borderRadius: base * 0.45 },
    title: { color: tone.title, fontSize: titleSize, lineHeight: Math.round(titleSize * 1.08) },
    meta: { color: tone.accent, fontSize: metaSize },
  };

  return (
    <View style={[styles.cover, sizeStyle, toneStyles.cover]}>
      <View style={[styles.glow, toneStyles.glow]} />
      <View style={[styles.frame, toneStyles.frame]} />

      {isLandscape ? (
        <View style={styles.landscapeContent}>
          <View style={styles.landscapeText}>
            <Ionicons name={typeConfig.icon} size={iconSize} color={tone.accent} />
            <Text style={[styles.title, toneStyles.title]} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
          <View style={[styles.playCircle, toneStyles.frame]}>
            <Ionicons name="play" size={iconSize * 1.3} color={tone.accent} />
          </View>
          {item.durationLabel ? (
            <View style={styles.durationPill}>
              <Text style={styles.durationText}>{item.durationLabel}</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.content}>
          <Ionicons name={typeConfig.icon} size={iconSize} color={tone.accent} />
          <Text style={[styles.title, styles.titleCentered, toneStyles.title]} numberOfLines={4}>
            {item.title}
          </Text>
          <Text style={[styles.meta, toneStyles.meta]} numberOfLines={1}>
            {item.creator}
          </Text>
        </View>
      )}
    </View>
  );
}
