import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';

import { COLORS } from '../../../../constants/colors';
import { useLeitfragenAnswers } from '../hooks/useLeitfragenAnswers';
import { LEITFRAGEN_ARCHIVE_QUESTIONS } from '../data/leitfragenArchive';
import { styles } from '../styles/leitfragenStyles';
import LeitfragenScreenFrame from '../components/LeitfragenScreenFrame';

// Read-only Ansicht der Antworten aus der ersten Leitfragen-Version.
export default function LeitfragenArchiveScreen() {
  const { answersByKey, loading } = useLeitfragenAnswers();

  const entries = LEITFRAGEN_ARCHIVE_QUESTIONS
    .map(question => ({ ...question, answer: answersByKey[question.key]?.answer?.trim() ?? '' }))
    .filter(entry => entry.answer.length > 0);

  return (
    <LeitfragenScreenFrame title="Frühere Antworten" onBack={() => router.back()}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.archiveIntro}>
          Deine Antworten aus der ersten Version der Leitfragen. Sie bleiben hier für dich gespeichert.
        </Text>

        {entries.map(entry => (
          <View key={entry.key} style={[styles.goldCard, styles.archiveCard]}>
            <Text style={styles.archiveQuestion}>{entry.title}</Text>
            <Text style={styles.archiveAnswer} selectable>{entry.answer}</Text>
          </View>
        ))}

        {loading && entries.length === 0 ? <ActivityIndicator color={COLORS.gold} /> : null}
        {!loading && entries.length === 0 ? (
          <Text style={styles.emptyText}>Keine früheren Antworten vorhanden.</Text>
        ) : null}
      </ScrollView>
    </LeitfragenScreenFrame>
  );
}
