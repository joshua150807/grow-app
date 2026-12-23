import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { s, sf, sv } from '../../../../constants/layout';
import UserAvatar from '../../../community/components/UserAvatar';
import { formatCount } from '../../utils/followState';
import { formatHeroName, formatQuote } from '../../utils/profileDisplay';
import { EnergyGlow, GoldRing } from './GoldVisuals';
import { GROW_POINTS_PIN_RATIO, PROFILE_ASSETS } from './profileAssets';
import { PROFILE_THEME } from './profileTheme';

export const HERO_AVATAR_SIZE = s(128);

function Stat({ value, label, onPress, align }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.stat, align === 'left' ? styles.statLeft : styles.statRight, pressed && styles.pressed]}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${value} ${label}`}
    >
      <Text style={styles.statValue}>{formatCount(value)}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  );
}

/**
 * Name, Follower · avatar · Gefolgt, GROW Points and the bio as a quote. `avatar` is the ringed
 * avatar node (own profile: with the story "+" badge).
 */
export default function ProfileHero({ username, followers, following, onPressFollowers, onPressFollowing, avatar, growPoints, bio, isCreator = false }) {
  const [rowWidth, setRowWidth] = useState(0);
  const quote = formatQuote(bio);
  return (
    <View style={styles.root}>
      <Text style={styles.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {formatHeroName(username) || ' '}
      </Text>
      {isCreator ? (
        <View style={styles.creatorBadge} accessibilityRole="text" accessibilityLabel="Grow Creator">
          <Ionicons name="checkmark-circle" size={s(14)} color={PROFILE_THEME.goldBright} />
          <Text style={styles.creatorBadgeText}>Creator</Text>
        </View>
      ) : null}

      <View style={styles.row} onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}>
        <EnergyGlow width={rowWidth} height={HERO_AVATAR_SIZE + sv(20)} />
        <Stat value={followers} label="Follower" onPress={onPressFollowers} align="left" />
        <View style={styles.avatarSlot}>{avatar}</View>
        <Stat value={following} label="Gefolgt" onPress={onPressFollowing} align="right" />
      </View>

      {growPoints !== null && growPoints !== undefined ? (
        <View style={styles.points} accessibilityRole="text" accessibilityLabel={`${growPoints} GROW Points`}>
          <Image source={PROFILE_ASSETS.growPointsPin} style={styles.pointsIcon} resizeMode="contain" />
          <Text style={styles.pointsText}>{growPoints} GROW Points</Text>
        </View>
      ) : null}

      {quote ? <Text style={styles.quote}>{quote}</Text> : null}
    </View>
  );
}

/**
 * Gold-ringed avatar. A live story makes the ring thicker (unseen) and the tap opens it; the host
 * decides what tap and long press do. `onPlus` adds the "+" badge (own profile: new story).
 */
export function HeroAvatar({ uri, username, storyState = 'none', onPress, onLongPress, onPlus, busy = false, onImageError, accessibilityLabel }) {
  const unseen = storyState === 'unseen';
  const ringWidth = unseen ? s(4.5) : s(3);
  const inner = HERO_AVATAR_SIZE - 2 * (ringWidth + s(3));
  return (
    <View style={{ width: HERO_AVATAR_SIZE, height: HERO_AVATAR_SIZE }}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={300}
        disabled={(!onPress && !onLongPress) || busy}
        accessibilityRole="imagebutton"
        accessibilityLabel={accessibilityLabel}
      >
        <GoldRing size={HERO_AVATAR_SIZE} width={ringWidth} gap={s(3)}>
          {uri ? (
            <Image source={{ uri }} onError={onImageError} style={styles.avatarImage} />
          ) : (
            <UserAvatar uri={null} username={username} size={inner} />
          )}
          {busy ? (
            <View style={styles.avatarBusy}>
              <ActivityIndicator color={PROFILE_THEME.goldText} />
            </View>
          ) : null}
        </GoldRing>
      </Pressable>
      {onPlus ? <AvatarPlusBadge onPress={onPlus} /> : null}
    </View>
  );
}

/** Small gold "+" in the lower right of the avatar (own profile: new story). */
export function AvatarPlusBadge({ onPress }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={s(8)}
      accessibilityRole="button"
      accessibilityLabel="Neue Story erstellen"
      style={({ pressed }) => [styles.plus, pressed && styles.pressed]}
    >
      <Ionicons name="add" size={s(24)} color={PROFILE_THEME.goldBright} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', paddingTop: sv(4) },
  creatorBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    marginTop: sv(2),
    paddingHorizontal: s(8),
    paddingVertical: sv(2),
    borderRadius: s(10),
    borderWidth: 1,
    borderColor: PROFILE_THEME.goldMid,
  },
  creatorBadgeText: { color: PROFILE_THEME.goldBright, fontSize: sf(11), fontWeight: '800', marginLeft: s(4), letterSpacing: 0.4 },
  name: {
    color: PROFILE_THEME.name,
    fontSize: sf(30),
    fontWeight: '800',
    letterSpacing: 0.2,
    textAlign: 'center',
    maxWidth: '100%',
  },
  row: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: sv(14),
    minHeight: HERO_AVATAR_SIZE + sv(20),
  },
  stat: { flex: 1, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  statLeft: { paddingRight: s(8) },
  statRight: { paddingLeft: s(8) },
  statValue: { color: PROFILE_THEME.text, fontSize: sf(26), fontWeight: '700' },
  statLabel: { color: PROFILE_THEME.text, fontSize: sf(15), fontWeight: '400', marginTop: sv(1) },
  avatarSlot: { width: HERO_AVATAR_SIZE, height: HERO_AVATAR_SIZE },
  avatarImage: { width: '100%', height: '100%' },
  avatarBusy: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  points: { flexDirection: 'row', alignItems: 'center', marginTop: sv(12) },
  pointsIcon: { width: s(36) * GROW_POINTS_PIN_RATIO, height: s(36), marginRight: s(8) },
  pointsText: { color: PROFILE_THEME.goldText, fontSize: sf(22), fontWeight: '800' },
  quote: {
    marginTop: sv(16),
    color: PROFILE_THEME.text,
    fontSize: sf(18.5),
    fontWeight: '400',
    lineHeight: sf(25),
    textAlign: 'center',
    paddingHorizontal: s(12),
  },
  plus: {
    position: 'absolute',
    right: -s(2),
    bottom: -s(2),
    width: s(36),
    height: s(36),
    borderRadius: s(18),
    borderWidth: 2,
    borderColor: PROFILE_THEME.goldMid,
    backgroundColor: '#050305',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.72 },
});
