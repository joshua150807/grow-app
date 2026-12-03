import { View, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import PressableScale from '../../../../components/ui/PressableScale';
import { LEITFRAGEN_AREAS } from '../data/leitfragenAreas';
import { styles } from '../styles/leitfragenStyles';

export default function LeitfragenStepper({
  activeKey = null,
  completedKeys,
  showLabels = true,
  onSelect,
}) {
  return (
    <View style={styles.stepper}>
      <View style={styles.stepperLine} />
      {LEITFRAGEN_AREAS.map((area) => {
        const isActive = area.key === activeKey;
        const isCompleted = completedKeys?.has(area.key);

        return (
          <View key={area.key} style={styles.stepperItem}>
          <PressableScale
            style={styles.stepperPressable}
            onPress={() => onSelect?.(area.key)}
            disabled={!onSelect}
            activeScale={0.94}
            accessibilityRole="button"
            accessibilityLabel={`${area.title}${isCompleted ? ', abgeschlossen' : ''}`}
          >
            <View style={styles.stepperCircleWrap}>
              <View style={[styles.stepperCircle, isActive && styles.stepperCircleActive]}>
                <MaterialCommunityIcons
                  name={area.icon}
                  size={isActive ? s(28) : s(24)}
                  color={COLORS.warmGold}
                />
                {isCompleted ? (
                  <View style={styles.stepperCheckBadge}>
                    <MaterialCommunityIcons name="check" size={s(12)} color={COLORS.background} />
                  </View>
                ) : null}
              </View>
            </View>
            {showLabels ? (
              <Text style={[styles.stepperLabel, isActive && styles.stepperLabelActive]}>
                {area.stepperLabel}
              </Text>
            ) : null}
          </PressableScale>
          </View>
        );
      })}
    </View>
  );
}
