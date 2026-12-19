import { ScrollView, StyleSheet, View } from 'react-native';

import { s, sv } from '../../../constants/layout';
import AdminFilterChip from './AdminFilterChip';

/** Chip row for a fixed set of options ({ key, label }). */
export default function AdminRangeChips({ options, value, onChange }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
      <View style={styles.row}>
        {options.map((option) => (
          <AdminFilterChip key={option.key} label={option.label} active={value === option.key} onPress={() => onChange(option.key)} />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { marginBottom: sv(14) },
  row: { flexDirection: 'row', gap: s(8) },
});
