import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';

/**
 * Content area below the header until posts exist (S5): a private notice for profiles the viewer
 * may not see, otherwise an empty grid hint.
 */
export default function ProfileContentPlaceholder({ profile }) {
  if (!profile.canViewContent) {
    return (
      <View style={styles.box}>
        <View style={styles.iconRing}>
          <Ionicons name="lock-closed-outline" size={s(26)} color={COLORS.softGold} />
        </View>
        <Text style={styles.title}>Dieses Profil ist privat</Text>
        <Text style={styles.subtitle}>
          {profile.blockedByMe
            ? 'Du hast diese Person blockiert.'
            : `Folge @${profile.username}, um Beiträge und Stories zu sehen.`}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <View style={styles.iconRing}>
        <Ionicons name="grid-outline" size={s(24)} color={COLORS.softGold} />
      </View>
      <Text style={styles.title}>Noch keine Beiträge</Text>
      {profile.isSelf ? <Text style={styles.subtitle}>Beiträge und Stories kommen in Kürze.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    paddingVertical: sv(36),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderSubtle,
  },
  iconRing: {
    width: s(60),
    height: s(60),
    borderRadius: s(30),
    borderWidth: 1.5,
    borderColor: COLORS.goldBorderLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: sv(12),
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: sf(16),
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.textDim,
    fontSize: sf(13),
    lineHeight: sf(19),
    textAlign: 'center',
    marginTop: sv(6),
    maxWidth: s(280),
  },
});
