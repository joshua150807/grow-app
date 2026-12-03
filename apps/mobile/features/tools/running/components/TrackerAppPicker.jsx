import { Pressable, ScrollView, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s } from '../../../../constants/layout';
import { TRACKER_APPS } from '../data/trackerApps';
import { styles } from '../styles/runningStyles';

export default function TrackerAppPicker({ selectedId, onSelect }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.appPickerRow}
    >
      {TRACKER_APPS.map((app) => {
        const active = app.id === selectedId;
        return (
          <Pressable
            key={app.id}
            onPress={() => onSelect(app.id)}
            style={[styles.appChip, active && styles.appChipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <MaterialCommunityIcons
              name={app.icon}
              size={s(15)}
              color={active ? COLORS.black : COLORS.softGold}
            />
            <Text style={[styles.appChipText, active && styles.appChipTextActive]}>{app.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
