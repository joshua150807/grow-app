import { View, Text, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { styles } from '../styles/leitfragenStyles';
import GoldButton from './GoldButton';
import ImageSlot from './ImageSlot';

export default function CompletionStep({ area, header, buttonLabel, onContinue }) {
  return (
    <>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {header}

        <View style={styles.completionContent}>
          <ImageSlot
            source={area.completionImage}
            style={styles.completionImage}
            placeholderIcon={area.icon}
            iconSize={s(110)}
          />
          <Text style={styles.completionTitle}>Bereich abgeschlossen</Text>
          <View style={styles.completionDividerRow}>
            <View style={styles.completionDividerLine} />
            <Ionicons name="sparkles" size={s(16)} color={COLORS.warmGold} />
            <View style={styles.completionDividerLine} />
          </View>
          <Text style={styles.completionArea}>{area.title}</Text>
          {area.completionText ? (
            <Text style={styles.completionText}>{area.completionText}</Text>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <GoldButton label={buttonLabel} onPress={onContinue} />
      </View>
    </>
  );
}
