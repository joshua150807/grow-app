import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../../constants/colors';
import { s, sv, sf } from '../../../../constants/layout';

const LOGO = require('../../../../assets/images/grow_avatar.webp');

function HeaderIcon({ icon, onPress, label, dot = false }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={s(6)}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={s(26)} color={COLORS.gold} />
      {dot ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

/**
 * Top of the community tab: Grow logo, "GROW / COMMUNITY" and up to three gold icons
 * (Menschen, Aktivität, Erstellen). An action without `onPress` is left out.
 */
export default function CommunityHeader({ onPeople, peopleDot = false, onActivity, activityDot = false, onCompose, composeLabel }) {
  return (
    <View style={styles.row}>
      <View style={styles.logoFrame}>
        <Image source={LOGO} style={styles.logo} accessibilityIgnoresInvertColors />
      </View>
      <View style={styles.titles}>
        <Text style={styles.kicker}>GROW</Text>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>COMMUNITY</Text>
      </View>
      {onPeople ? <HeaderIcon icon="person-add-outline" onPress={onPeople} label={peopleDot ? 'Menschen, neue Anfragen' : 'Menschen'} dot={peopleDot} /> : null}
      {onActivity ? <HeaderIcon icon="notifications-outline" onPress={onActivity} label={activityDot ? 'Aktivität, neue Einträge' : 'Aktivität'} dot={activityDot} /> : null}
      {onCompose ? <HeaderIcon icon="create-outline" onPress={onCompose} label={composeLabel ?? 'Erstellen'} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: sv(8),
    marginBottom: sv(18),
  },
  logoFrame: {
    width: s(54),
    height: s(54),
    borderRadius: s(14),
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(231,201,138,0.45)',
    backgroundColor: '#120A16',
  },
  logo: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.18 }],
  },
  titles: {
    flex: 1,
    marginLeft: s(12),
  },
  kicker: {
    color: '#C9C2CE',
    fontSize: sf(12),
    fontWeight: '500',
    letterSpacing: 4,
  },
  title: {
    color: '#F7F1E8',
    fontSize: sf(23),
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: sv(1),
  },
  icon: {
    width: s(40),
    height: s(42),
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: s(2),
  },
  pressed: { opacity: 0.7 },
  dot: {
    position: 'absolute',
    top: s(7),
    right: s(6),
    width: s(9),
    height: s(9),
    borderRadius: s(5),
    backgroundColor: COLORS.gold,
    borderWidth: 1.5,
    borderColor: COLORS.background,
  },
});
