import { forwardRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';

/** Rounded search field of the redesign. Shows a clear button while text is entered. */
function SearchPill({ value, onChangeText, placeholder, loading = false, style, ...inputProps }, ref) {
  return (
    <View style={[styles.wrap, style]}>
      <Ionicons name="search-outline" size={s(22)} color="#B9B1BF" />
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#9C94A3"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={styles.input}
        accessibilityLabel={placeholder}
        {...inputProps}
      />
      {loading ? <ActivityIndicator size="small" color={COLORS.gold} /> : null}
      {!loading && value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={s(8)} accessibilityRole="button" accessibilityLabel="Suche leeren">
          <Ionicons name="close-circle" size={s(18)} color={COLORS.textDim} />
        </Pressable>
      ) : null}
    </View>
  );
}

export default forwardRef(SearchPill);

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: s(26),
    borderWidth: 1,
    borderColor: 'rgba(196,170,214,0.22)',
    backgroundColor: '#130E18',
    paddingHorizontal: s(16),
    minHeight: sv(50),
    marginBottom: sv(14),
  },
  input: {
    flex: 1,
    color: COLORS.white,
    fontSize: sf(16),
    paddingVertical: sv(12),
    marginLeft: s(10),
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
});
