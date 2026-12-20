import { Image, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { TRAINING_V2_HUB_ICONS } from '../../../../constants/toolAssets';
import { TrainingV2StateView } from '../components/TrainingV2StateView';
import { useTrainingV2Plans } from '../hooks/useTrainingV2Plans';
import { TrainingV2FixedHeader } from '../components/TrainingV2FixedHeader';
import { styles } from '../styles/trainingV2Styles';

export default function TrainingV2HubScreen() {
  // The hub itself needs no plan data: its three cards are static. It still mounts
  // useTrainingV2Plans so the plan list is fetched (and cached for "Mein Training" and
  // "Trainingspläne") while the user looks at the hub — but it never blocks the cards on
  // that request. Waiting for it here made the very first open of the tool feel slow.
  // A failed fetch is shown inline above the cards and can be retried; it never hides them.
  const { error, retry, refreshing, refresh } = useTrainingV2Plans();

  // Same back control as the other Training V2 screens. The hub is opened from the tool
  // overview, so going back returns there; without history (e.g. a deep link) it goes to
  // the tool overview directly.
  const goBackToTools = () => {
    if (router.canGoBack()) router.back();
    else router.navigate('/tools');
  };

  const openMyTraining = () => {
    router.push({ pathname: '/tools/training-v2-my-training' });
  };

  const openPlans = () => {
    router.push({ pathname: '/tools/training-v2-plans' });
  };

  const openLibrary = () => {
    router.push({ pathname: '/tools/training-v2-library' });
  };

  return (
    <View style={styles.screen}>
      <TrainingV2FixedHeader>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zurück zur Tool-Übersicht"
          onPress={goBackToTools}
          style={styles.mtBackRow}
        >
          <Ionicons name="chevron-back" size={s(18)} color={COLORS.softGold} />
          <Text style={styles.mtBackText}>Zurück</Text>
        </Pressable>
      </TrainingV2FixedHeader>
      <ScrollView
        contentContainerStyle={[styles.content, styles.contentBelowHeader]}
        refreshControl={(
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={COLORS.softGold} />
        )}
        style={styles.screen}
      >
        <Text style={styles.title}>Trainingsplan</Text>
        <Text style={styles.subtitle}>Wähle deinen Bereich.</Text>
        {error ? <TrainingV2StateView error={error} onRetry={retry} /> : null}

        <HubCard
          icon={TRAINING_V2_HUB_ICONS.myTraining}
          title="Mein Training"
          description="Starte dein Training, verfolge deinen Fortschritt und sieh dir deinen Plan an."
          onPress={openMyTraining}
        />
        <HubCard
          icon={TRAINING_V2_HUB_ICONS.plans}
          title="Trainingspläne"
          description="Entdecke fertige Pläne für dein Ziel oder erstelle deinen eigenen individuellen Plan."
          onPress={openPlans}
        />
        <HubCard
          icon={TRAINING_V2_HUB_ICONS.library}
          title="Übungsbibliothek"
          description="Finde Übungen, lerne die richtige Ausführung und verstehe deine Muskeln besser."
          onPress={openLibrary}
        />
        <LegacyTrainingLink />
      </ScrollView>
    </View>
  );
}

function HubCard({ icon, title, description, onPress }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.hubCard}>
      <View style={styles.hubIconWrap}>
        <Image source={icon} style={styles.hubIconImage} resizeMode="contain" />
      </View>
      <View style={styles.hubCardTextWrap}>
        <Text style={styles.hubCardTitle}>{title}</Text>
        <Text style={styles.hubCardDescription}>{description}</Text>
      </View>
      <Text style={styles.hubCardChevron}>›</Text>
    </Pressable>
  );
}

// V1 has no per-set completion/load-type data. Keep its original owner-scoped
// plans/history usable, without copying data or inventing V2 record values.
function LegacyTrainingLink() {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/tools/training-legacy')} style={styles.retryButton}>
      <Text style={styles.retryText}>Bisheriger Trainingsplan & Verlauf</Text>
    </Pressable>
  );
}
