import { useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { styles } from '../styles/leitfragenStyles';
import GoldButton from './GoldButton';
import ImageSlot from './ImageSlot';

export default function ScenarioStep({ area, header, onContinue }) {
  const [expanded, setExpanded] = useState(false);
  const { scenario } = area;
  const hasMore = scenario.moreParagraphs?.length > 0;
  const paragraphs = expanded
    ? [...scenario.paragraphs, ...scenario.moreParagraphs]
    : scenario.paragraphs;

  return (
    <>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {header}

        <ImageSlot
          source={area.scenarioImage}
          style={styles.scenarioImage}
          placeholderIcon={area.icon}
          iconSize={s(72)}
        />

        <View style={[styles.goldCard, styles.scenarioCard]}>
          <Text style={styles.scenarioTitle}>{scenario.title}</Text>
          {scenario.subtitle ? (
            <Text style={styles.scenarioSubtitle}>{scenario.subtitle}</Text>
          ) : null}
          <View style={styles.divider} />
          <View style={styles.scenarioParagraphs}>
            {paragraphs.map((paragraph, index) => (
              <Text key={index} style={styles.scenarioText}>{paragraph}</Text>
            ))}
          </View>

          {hasMore && !expanded ? (
            <PressableScale
              onPress={() => setExpanded(true)}
              style={styles.readMoreButton}
              accessibilityRole="button"
            >
              <Text style={styles.readMoreText}>Szenario weiterlesen</Text>
              <Ionicons name="chevron-down" size={s(18)} color={COLORS.softGold} />
            </PressableScale>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <GoldButton label="Weiter zur 1. Leitfrage" onPress={onContinue} />
      </View>
    </>
  );
}
