import { useRef, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { useReadAloud } from '../hooks/useReadAloud';
import { styles } from '../styles/leitfragenStyles';
import GoldButton from './GoldButton';
import ImageSlot from './ImageSlot';

// Szenario: erst der Anriss. „Szenario weiterlesen“ klappt den Rest auf;
// erst danach geht es weiter zur 1. Leitfrage.
export default function ScenarioStep({ area, header, onContinue }) {
  const { scenario } = area;
  const hasMore = scenario.moreParagraphs?.length > 0;
  const [expanded, setExpanded] = useState(!hasMore);

  const scrollRef = useRef(null);
  const layoutRef = useRef({ card: 0, paragraphs: 0, firstMore: null });
  const pendingScrollRef = useRef(false);

  const scrollToFirstMoreParagraph = () => {
    const { card, paragraphs, firstMore } = layoutRef.current;
    if (firstMore === null) return;

    pendingScrollRef.current = false;
    scrollRef.current?.scrollTo({
      y: Math.max(card + paragraphs + firstMore - sv(80), 0),
      animated: true,
    });
  };

  const handleReadMore = () => {
    pendingScrollRef.current = true;
    setExpanded(true);
  };

  const readAloud = useReadAloud();

  // Vorlesen liest immer das ganze Szenario und klappt den Rest dafür auf.
  const handleReadAloud = () => {
    if (readAloud.speaking) {
      readAloud.stop();
      return;
    }
    setExpanded(true);
    void readAloud.speak([
      scenario.title,
      scenario.subtitle,
      ...scenario.paragraphs,
      ...(scenario.moreParagraphs ?? []),
    ]);
  };

  return (
    <>
      <ScrollView
        ref={scrollRef}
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

        <View
          style={[styles.goldCard, styles.scenarioCard]}
          onLayout={(event) => { layoutRef.current.card = event.nativeEvent.layout.y; }}
        >
          <Text style={styles.scenarioTitle}>{scenario.title}</Text>
          {scenario.subtitle ? (
            <Text style={styles.scenarioSubtitle}>{scenario.subtitle}</Text>
          ) : null}
          {readAloud.available ? (
            <PressableScale
              onPress={handleReadAloud}
              haptic="selection"
              style={[styles.readAloudButton, readAloud.speaking && styles.readAloudButtonActive]}
              accessibilityRole="button"
              accessibilityLabel={readAloud.speaking ? 'Vorlesen stoppen' : 'Szenario vorlesen'}
            >
              <Ionicons
                name={readAloud.speaking ? 'stop-circle-outline' : 'volume-high-outline'}
                size={s(18)}
                color={COLORS.warmGold}
              />
              <Text style={styles.readAloudText}>
                {readAloud.speaking ? 'Stopp' : 'Vorlesen'}
              </Text>
            </PressableScale>
          ) : null}
          <View style={styles.divider} />
          <View
            style={styles.scenarioParagraphs}
            onLayout={(event) => { layoutRef.current.paragraphs = event.nativeEvent.layout.y; }}
          >
            {scenario.paragraphs.map((paragraph, index) => (
              <Text key={`p-${index}`} style={styles.scenarioText}>{paragraph}</Text>
            ))}
            {expanded && hasMore ? scenario.moreParagraphs.map((paragraph, index) => (
              <Text
                key={`m-${index}`}
                style={styles.scenarioText}
                onLayout={index === 0 ? (event) => {
                  layoutRef.current.firstMore = event.nativeEvent.layout.y;
                  if (pendingScrollRef.current) scrollToFirstMoreParagraph();
                } : undefined}
              >
                {paragraph}
              </Text>
            )) : null}
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {expanded ? (
          <GoldButton label="Weiter zur 1. Leitfrage" onPress={onContinue} />
        ) : (
          <GoldButton label="Szenario weiterlesen" onPress={handleReadMore} />
        )}
      </View>
    </>
  );
}
