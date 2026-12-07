import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { TRAINING_V2_PLAN_CATEGORIES } from '../models/trainingV2ViewModel';
import { styles } from '../styles/trainingV2Styles';

// Gym / Laufen / Regeneration. Used as filter tabs on the plans screen and as the category
// picker in the plan editor (create mode only — the category is fixed afterwards).
export function TrainingV2CategoryTabs({ value, onChange, disabled = false }) {
  return (
    <View style={styles.categoryTabs} accessibilityRole="tablist">
      {TRAINING_V2_PLAN_CATEGORIES.map((category) => {
        const selected = category.key === value;
        return (
          <Pressable
            key={category.key}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(category.key)}
            style={[styles.categoryTab, selected && styles.categoryTabActive, disabled && !selected && styles.categoryTabDisabled]}
          >
            <Ionicons name={category.icon} size={s(15)} color={selected ? COLORS.nearBlack : COLORS.softGold} />
            <Text numberOfLines={1} style={[styles.categoryTabText, selected && styles.categoryTabTextActive]}>
              {category.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
