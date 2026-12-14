import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';

import { TrainingV2FixedHeader } from '../components/TrainingV2FixedHeader';
import { styles } from '../styles/trainingV2Styles';

export default function TrainingV2LibraryScreen() {
  return (
    <View style={styles.screen}>
      <TrainingV2FixedHeader>
        <View style={styles.topRow}>
          <Text onPress={() => router.back()} style={styles.backText}>‹ Zurück</Text>
          <Text style={styles.title}>Übungsbibliothek</Text>
        </View>
      </TrainingV2FixedHeader>
      <ScrollView contentContainerStyle={[styles.content, styles.contentBelowHeader]} style={styles.screen}>
        <Text style={styles.subtitle}>Eigenständiger Bereich für Übungen.</Text>

        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Bald verfügbar</Text>
          <Text style={styles.emptyText}>
            Die eigenständige Übungsbibliothek für Training V2 folgt in einem späteren Schritt.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
