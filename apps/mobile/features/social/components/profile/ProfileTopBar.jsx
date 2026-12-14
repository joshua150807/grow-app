import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import { PROFILE_THEME } from './profileTheme';

export function TopIcon({ icon, label, onPress, badge = 0 }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={s(4)}
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${label}, ${badge} neu` : label}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={s(26)} color={PROFILE_THEME.goldText} />
      {badge > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 30 ? '30+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * Lock + "Privat"/"Öffentlich" + @username on the left; `right` holds the icons. On the own profile
 * `onTogglePrivacy` makes the lock and the pill a button (the host asks before switching).
 */
export default function ProfileTopBar({ username, isPrivate, onTogglePrivacy, left = null, right = null }) {
  const status = (
    <View style={styles.status}>
      <Ionicons name={isPrivate ? 'lock-closed-outline' : 'lock-open-outline'} size={s(22)} color={PROFILE_THEME.goldText} />
      <View style={styles.pill}>
        <Text style={styles.pillText}>{isPrivate ? 'Privat' : 'Öffentlich'}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.bar}>
      <View style={styles.left}>
        {left}
        {onTogglePrivacy ? (
          <Pressable
            onPress={onTogglePrivacy}
            hitSlop={s(6)}
            accessibilityRole="button"
            accessibilityLabel={isPrivate ? 'Privates Profil. Tippen, um es öffentlich zu machen' : 'Öffentliches Profil. Tippen, um es privat zu machen'}
            style={({ pressed }) => pressed && styles.pressed}
          >
            {status}
          </Pressable>
        ) : status}
        {username ? <Text style={styles.username} numberOfLines={1}>@{username}</Text> : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sv(50),
  },
  left: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  status: { flexDirection: 'row', alignItems: 'center' },
  pill: {
    marginLeft: s(8),
    paddingHorizontal: s(10),
    paddingVertical: sv(3),
    borderRadius: s(14),
    borderWidth: 1.2,
    borderColor: PROFILE_THEME.goldMid,
  },
  pillText: { color: PROFILE_THEME.goldText, fontSize: sf(14), fontWeight: '800' },
  username: {
    flexShrink: 1,
    marginLeft: s(8),
    color: PROFILE_THEME.textSoft,
    fontSize: sf(15),
    fontWeight: '500',
  },
  right: { flexDirection: 'row', alignItems: 'center', marginLeft: s(6) },
  icon: { width: s(40), height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: sv(4),
    right: 0,
    minWidth: s(17),
    height: s(17),
    paddingHorizontal: s(4),
    borderRadius: s(9),
    backgroundColor: PROFILE_THEME.goldMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#000', fontSize: sf(10), fontWeight: '900' },
  pressed: { opacity: 0.7 },
});
