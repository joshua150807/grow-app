import { useCallback, useMemo } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { useDelayedLoading } from '../../../../hooks/useDelayedLoading';
import { useLeitfragenAnswers } from '../hooks/useLeitfragenAnswers';
import { useLeitfragenProgress } from '../hooks/useLeitfragenProgress';
import { LEITFRAGEN_AREAS } from '../data/leitfragenAreas';
import { LEITFRAGEN_ARCHIVE_QUESTIONS } from '../data/leitfragenArchive';
import { hasSeenLeitfragenIntro } from '../utils/leitfragenIntroFlag';
import { styles } from '../styles/leitfragenStyles';
import LeitfragenScreenFrame from '../components/LeitfragenScreenFrame';
import LeitfragenStepper from '../components/LeitfragenStepper';
import GoldButton from '../components/GoldButton';
import ImageSlot from '../components/ImageSlot';
import LetterInfoButton from '../components/LetterInfoButton';

export default function LeitfragenOverviewScreen() {
  const {
    answersByKey,
    loading,
    loadError,
    actionError,
    setActionError,
    loadAnswers,
  } = useLeitfragenAnswers();

  const showLoading = useDelayedLoading(loading);
  const { completedKeys, nextArea, nextStep, hasStarted, allComplete } = useLeitfragenProgress(answersByKey);

  const hasArchivedAnswers = useMemo(() => (
    LEITFRAGEN_ARCHIVE_QUESTIONS.some(question => answersByKey[question.key]?.answer?.trim())
  ), [answersByKey]);

  // Beim Zurückkehren aus einem Bereich den Fortschritt aus dem Cache aktualisieren.
  useFocusEffect(
    useCallback(() => {
      void loadAnswers({ silent: true });
    }, [loadAnswers])
  );

  const openArea = useCallback(async (areaKey, step = 0) => {
    const params = { areaKey, step: String(step) };

    if (!(await hasSeenLeitfragenIntro())) {
      router.push({ pathname: '/tools/leitfragen/intro', params });
      return;
    }

    router.push({ pathname: '/tools/leitfragen/[areaKey]', params });
  }, []);

  const handleStart = useCallback(() => {
    if (nextArea) {
      void openArea(nextArea.key, nextStep);
    } else {
      void openArea(LEITFRAGEN_AREAS[0].key, 0);
    }
  }, [nextArea, nextStep, openArea]);

  const startLabel = allComplete
    ? 'Reise erneut ansehen'
    : hasStarted ? 'Reise fortsetzen' : 'Reise beginnen';

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: true }} />
      <LeitfragenScreenFrame
        title="Leitfragen"
        subtitle="Reise durch dein Traumleben"
        onBack={() => router.back()}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <LeitfragenStepper
            activeKey={nextArea?.key ?? null}
            completedKeys={completedKeys}
            onSelect={key => void openArea(key)}
          />

          {loadError ? (
            <View style={[styles.goldCard, styles.errorCard]}>
              <Text style={styles.errorText}>{loadError}</Text>
              <PressableScale onPress={() => loadAnswers()}>
                <Text style={styles.retryText}>Erneut versuchen</Text>
              </PressableScale>
            </View>
          ) : null}

          {actionError ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={s(16)} color={COLORS.errorLight} />
              <Text style={styles.errorText}>{actionError}</Text>
              <PressableScale onPress={() => setActionError(null)} hitSlop={s(8)} activeScale={0.94}>
                <Ionicons name="close" size={s(16)} color={COLORS.textDim} />
              </PressableScale>
            </View>
          ) : null}

          <View style={[styles.goldCard, styles.banner]}>
            <Text style={styles.bannerTitle}>Deine 6 Bereiche</Text>
          </View>

          <View style={styles.areaGrid}>
            {LEITFRAGEN_AREAS.map(area => (
              <View key={area.key} style={styles.areaCard}>
              <PressableScale
                style={styles.areaCardPressable}
                onPress={() => void openArea(area.key)}
                activeScale={0.97}
                accessibilityRole="button"
                accessibilityLabel={area.title}
              >
                <ImageSlot
                  source={area.cardImage}
                  style={styles.areaCardInner}
                  placeholderIcon={area.icon}
                  iconSize={s(54)}
                >
                  <View style={styles.areaCardShade} />
                  <Text style={styles.areaCardTitle}>{area.title}</Text>
                  {completedKeys.has(area.key) ? (
                    <View style={styles.areaCardCheck}>
                      <MaterialCommunityIcons name="check" size={s(15)} color={COLORS.background} />
                    </View>
                  ) : null}
                </ImageSlot>
              </PressableScale>
              </View>
            ))}
          </View>

          {allComplete ? (
            <PressableScale
              onPress={() => router.push('/tools/leitfragen/brief')}
              style={[styles.goldCard, styles.letterEntryCard]}
              activeScale={0.98}
              accessibilityRole="button"
              accessibilityLabel="Brief an dich"
            >
              <Ionicons name="mail-outline" size={s(26)} color={COLORS.warmGold} />
              <View style={styles.flex}>
                <View style={styles.letterTitleRow}>
                  <Text style={styles.letterEntryTitle}>Brief an dich</Text>
                  <LetterInfoButton />
                </View>
                <Text style={styles.letterEntryText}>Schreib deinem zukünftigen Ich und lies es später.</Text>
              </View>
              <Ionicons name="chevron-forward" size={s(20)} color={COLORS.softGold} />
            </PressableScale>
          ) : null}

          {showLoading ? (
            <ActivityIndicator color={COLORS.gold} style={styles.archiveLink} />
          ) : null}

          {hasArchivedAnswers ? (
            <PressableScale
              onPress={() => router.push('/tools/leitfragen/archiv')}
              style={styles.archiveLink}
              accessibilityRole="button"
            >
              <Ionicons name="archive-outline" size={s(16)} color={COLORS.textMuted} />
              <Text style={styles.archiveLinkText}>Frühere Antworten</Text>
            </PressableScale>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <GoldButton label={startLabel} onPress={handleStart} />
        </View>
      </LeitfragenScreenFrame>
    </>
  );
}
