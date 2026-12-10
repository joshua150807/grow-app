import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

/**
 * Story editor tools as a column on the right edge of the story. Collapsed it shows the first
 * `visible` tools and a chevron; expanded it shows every tool with its name next to it.
 * `tools` = [{ key, label, icon | text, onPress, disabled, busy }].
 */
export default function StoryEditorToolbar({ tools, expanded, onToggle, visible = 4 }) {
  const shown = expanded ? tools : tools.slice(0, visible);
  const canExpand = tools.length > visible;
  return (
    <View style={styles.column} pointerEvents="box-none">
      {shown.map((tool) => (
        <Pressable
          key={tool.key}
          onPress={tool.onPress}
          disabled={tool.disabled || tool.busy}
          style={({ pressed }) => [styles.row, (pressed || tool.disabled) && styles.dim]}
          hitSlop={s(4)}
          accessibilityRole="button"
          accessibilityLabel={tool.label}
          accessibilityState={{ disabled: Boolean(tool.disabled) }}
        >
          {expanded ? <Text style={styles.label} numberOfLines={1}>{tool.label}</Text> : null}
          <View style={styles.button}>
            {tool.busy ? <ActivityIndicator color={COLORS.white} /> : tool.text ? (
              <Text style={styles.buttonText}>{tool.text}</Text>
            ) : (
              <Ionicons name={tool.icon} size={s(23)} color={COLORS.white} />
            )}
          </View>
        </Pressable>
      ))}
      {canExpand ? (
        <Pressable
          onPress={onToggle}
          style={({ pressed }) => [styles.row, pressed && styles.dim]}
          hitSlop={s(6)}
          accessibilityRole="button"
          accessibilityLabel={expanded ? 'Weniger Werkzeuge' : 'Mehr Werkzeuge'}
        >
          <View style={styles.chevron}>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={s(18)} color={COLORS.white} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const BUTTON = s(46);

const styles = StyleSheet.create({
  column: { alignItems: 'flex-end', gap: sv(12) },
  row: { flexDirection: 'row', alignItems: 'center', gap: s(10) },
  dim: { opacity: 0.55 },
  label: {
    color: COLORS.white, fontSize: sf(14), fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
  },
  button: {
    width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { color: COLORS.white, fontSize: sf(20), fontWeight: '700', letterSpacing: -0.3 },
  chevron: {
    width: BUTTON, height: s(30), borderRadius: s(15), backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center', justifyContent: 'center',
  },
});
