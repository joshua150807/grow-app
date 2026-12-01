import { useState } from 'react';
import { View, Text } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { styles } from '../styles/leitfragenStyles';

export default function HintsAccordion({ hints }) {
  const [open, setOpen] = useState(false);

  if (!hints?.length) return null;

  const title = hints.length === 1 ? 'Gedankenanstoß' : 'Gedankenanstöße';

  return (
    <View style={[styles.goldCard, styles.hintsCard]}>
      <PressableScale
        onPress={() => setOpen(prev => !prev)}
        style={styles.hintsHeader}
        activeScale={0.99}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
      >
        <MaterialCommunityIcons name="lightbulb-outline" size={s(26)} color={COLORS.warmGold} />
        <Text style={styles.hintsHeaderText}>{title}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={s(22)} color={COLORS.paleGold} />
      </PressableScale>

      {open ? (
        <View style={styles.hintsList}>
          {hints.map((hint, index) => (
            <View
              key={`${hint.label}-${index}`}
              style={[styles.hintItem, index > 0 && styles.hintItemBorder]}
            >
              <View style={styles.hintBullet} />
              <Text style={styles.hintText}>
                {hint.label ? <Text style={styles.hintLabel}>{`${hint.label}: `}</Text> : null}
                {hint.text}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
