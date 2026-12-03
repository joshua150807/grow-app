import { useCallback } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { router } from 'expo-router';

import { LEITFRAGEN_AREAS, LEITFRAGEN_INTRO_PARAGRAPHS, getAreaByKey } from '../data/leitfragenAreas';
import { markLeitfragenIntroSeen } from '../utils/leitfragenIntroFlag';
import { styles } from '../styles/leitfragenStyles';
import LeitfragenScreenFrame from '../components/LeitfragenScreenFrame';
import LeitfragenStepper from '../components/LeitfragenStepper';
import GoldButton from '../components/GoldButton';

export default function LeitfragenIntroScreen({ nextAreaKey = null, nextStep = 0 } = {}) {
  const targetArea = getAreaByKey(nextAreaKey) ?? LEITFRAGEN_AREAS[0];

  const handleConfirm = useCallback(async () => {
    await markLeitfragenIntroSeen();
    router.replace({
      pathname: '/tools/leitfragen/[areaKey]',
      params: { areaKey: targetArea.key, step: String(nextStep) },
    });
  }, [nextStep, targetArea.key]);

  return (
    <LeitfragenScreenFrame title="Bevor du beginnst" onBack={() => router.back()}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <LeitfragenStepper activeKey={targetArea.key} showLabels={false} />

        <View style={[styles.goldCard, styles.introCard]}>
          {LEITFRAGEN_INTRO_PARAGRAPHS.map((paragraph, index) => (
            <Text key={index} style={styles.introText}>{paragraph}</Text>
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <GoldButton label="Ich habe verstanden" onPress={handleConfirm} showChevron={false} />
      </View>
    </LeitfragenScreenFrame>
  );
}
