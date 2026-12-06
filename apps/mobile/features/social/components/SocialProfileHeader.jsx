import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import UserAvatar from '../../community/components/UserAvatar';
import { formatCount } from '../utils/followState';

function Stat({ value, label, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.stat, pressed && styles.pressed]}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${value} ${label}`}
    >
      <Text style={styles.statValue}>{formatCount(value)}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  );
}

/**
 * Header in the familiar social layout: avatar left, counts right, name and bio below,
 * action buttons as children. `avatar` replaces the default avatar (own profile: editable).
 */
export default function SocialProfileHeader({ profile, avatar = null, onPressFollowers, onPressFollowing, children }) {
  return (
    <View style={styles.root}>
      <View style={styles.topRow}>
        {avatar ?? <UserAvatar uri={profile.avatarUrl} username={profile.username} size={s(86)} preview />}
        <View style={styles.stats}>
          <Stat value={profile.counts.posts} label="Beiträge" />
          <Stat value={profile.counts.followers} label="Follower" onPress={onPressFollowers} />
          <Stat value={profile.counts.following} label="Gefolgt" onPress={onPressFollowing} />
        </View>
      </View>

      <View style={styles.nameRow}>
        <Text style={styles.username} numberOfLines={1}>@{profile.username}</Text>
        {profile.isPrivate ? <Text style={styles.privateBadge}>Privat</Text> : null}
      </View>
      {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
      {!profile.isSelf && profile.followsYou ? <Text style={styles.followsYou}>Folgt dir</Text> : null}

      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingTop: sv(6),
    paddingBottom: sv(14),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stats: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginLeft: s(12),
  },
  stat: {
    alignItems: 'center',
    minWidth: s(64),
    minHeight: 44,
    justifyContent: 'center',
  },
  statValue: {
    color: COLORS.textPrimary,
    fontSize: sf(18),
    fontWeight: '900',
  },
  statLabel: {
    color: COLORS.textDim,
    fontSize: sf(12),
    marginTop: sv(2),
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: sv(12),
  },
  username: {
    flexShrink: 1,
    color: COLORS.textPrimary,
    fontSize: sf(16),
    fontWeight: '800',
  },
  privateBadge: {
    marginLeft: s(8),
    paddingHorizontal: s(8),
    paddingVertical: sv(2),
    borderRadius: s(8),
    borderWidth: 1,
    borderColor: COLORS.goldBorder,
    color: COLORS.mutedGold,
    fontSize: sf(11),
    fontWeight: '700',
    overflow: 'hidden',
  },
  bio: {
    color: COLORS.textSecondary,
    fontSize: sf(14),
    lineHeight: sf(20),
    marginTop: sv(4),
  },
  followsYou: {
    color: COLORS.textDim,
    fontSize: sf(12),
    marginTop: sv(4),
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(8),
    marginTop: sv(14),
  },
  pressed: {
    opacity: 0.7,
  },
});
