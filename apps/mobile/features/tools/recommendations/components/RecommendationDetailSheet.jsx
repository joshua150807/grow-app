import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import PressableScale from '../../../../components/ui/PressableScale';
import { s } from '../../../../constants/layout';
import { RECOMMENDATION_TYPES } from '../data/recommendationsData';
import { getRecommendationTypeConfig } from '../utils/recommendationUtils';
import RecommendationCover from './RecommendationCover';
import GrowScoreBadge from './GrowScoreBadge';
import { MetaPill } from './RecommendationListCard';
import { REC_THEME } from '../styles/recommendationTheme';
import { styles } from '../styles/recommendationDetailStyles';

const COVER_WIDTH = s(104);
const COVER_HEIGHT = s(150);

export default function RecommendationDetailSheet({
  item,
  saved,
  completed,
  onClose,
  onToggleSaved,
  onToggleCompleted,
}) {
  const typeConfig = item ? getRecommendationTypeConfig(RECOMMENDATION_TYPES, item.type) : null;

  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropPress} onPress={onClose} accessibilityLabel="Schließen" />

        {item ? (
          <View style={styles.sheet}>
            <View style={styles.handle} />

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetContent}>
              <View style={styles.headerRow}>
                <View style={styles.typePill}>
                  <Ionicons name={typeConfig.icon} size={12} color={REC_THEME.pillText} />
                  <Text style={styles.typePillText}>
                    {typeConfig.label} · {item.category}
                  </Text>
                </View>
                <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Schließen">
                  <Ionicons name="close" size={s(24)} color={REC_THEME.text} />
                </Pressable>
              </View>

              <View style={styles.introRow}>
                <RecommendationCover item={item} width={COVER_WIDTH} height={COVER_HEIGHT} />
                <View style={styles.introText}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.creator}>{item.creator}</Text>
                  <View style={styles.scoreWrap}>
                    <GrowScoreBadge score={item.growScore} />
                  </View>
                </View>
              </View>

              <View style={styles.metaRow}>
                <MetaPill icon="trending-up-outline" label={item.level} />
                <MetaPill icon="time-outline" label={item.duration} />
                {item.badge ? <MetaPill icon="flame-outline" label={item.badge} /> : null}
              </View>

              <View style={styles.whyCard}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="sparkles" size={15} color={REC_THEME.gold} />
                  <Text style={styles.sectionTitle}>Warum Grow?</Text>
                </View>
                <Text style={styles.bodyText}>{item.why}</Text>
              </View>

              <Text style={styles.sectionTitlePlain}>Kurz gesagt</Text>
              <Text style={styles.bodyText}>{item.tagline}</Text>

              <PressableScale
                onPress={() => onToggleSaved(item.id)}
                style={styles.primaryButton}
                haptic="light"
              >
                <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={18} color={REC_THEME.black} />
                <Text style={styles.primaryButtonText}>
                  {saved ? 'Aus Gemerkt entfernen' : 'Empfehlung merken'}
                </Text>
              </PressableScale>

              <PressableScale
                onPress={() => onToggleCompleted(item.id)}
                style={[styles.secondaryButton, completed && styles.secondaryButtonActive]}
                haptic="light"
              >
                <Ionicons
                  name={completed ? 'checkmark-circle' : 'checkmark-circle-outline'}
                  size={18}
                  color={REC_THEME.gold}
                />
                <Text style={styles.secondaryButtonText}>
                  {completed ? 'Erledigt' : 'Als erledigt markieren'}
                </Text>
              </PressableScale>
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
