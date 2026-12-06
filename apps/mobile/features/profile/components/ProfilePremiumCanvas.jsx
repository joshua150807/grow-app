import { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Image, ImageBackground, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../../../constants/colors';
import {
  GROW_AVATAR,
  GROW_COIN,
  GROW_POINTS_ICON,
  PROFILE_STATS_ICONS,
  PROFILE_STATS_PERIOD_PILL,
} from '../../../constants/toolAssets';
import { HAPTIC_TYPE, triggerHaptic } from '../../../lib/haptics';
import { ART_ASPECT_RATIO, ART_WIDTH, PROFILE_LAYOUT, STATISTICS_PERIODS, frameOf } from './profileCanvasLayout';

const PROFILE_BACKGROUND = require('../../../assets/images/profile_background.webp');
const MIN_TOUCH_SIZE = 44;

function BalanceContent({ canvasWidth, icon, value, label, side }) {
  const box = frameOf(canvasWidth, side === 'left' ? PROFILE_LAYOUT.balanceLeft : PROFILE_LAYOUT.balanceRight);
  const scale = canvasWidth / ART_WIDTH;
  const iconScale = side === 'left' ? 2.2 : 2;

  return (
    <View style={[styles.absolute, box, styles.balanceContent]}>
      <Image
        source={icon}
        style={{
          width: 54 * scale,
          height: 54 * scale,
          transform: [{ translateX: -22 * scale }, { scale: iconScale }],
        }}
        resizeMode="contain"
      />
      <View style={styles.balanceText}>
        <Text style={[styles.balanceValue, { fontSize: Math.max(15, 31 * scale) }]} numberOfLines={1}>
          {value}
        </Text>
        <Text style={[styles.balanceLabel, { fontSize: Math.max(9, 19 * scale) }]} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </View>
  );
}

function PeriodSelector({ canvasWidth, period, onPeriodChange }) {
  const scale = canvasWidth / ART_WIDTH;
  const segments = PROFILE_LAYOUT.periodSegments;
  const selectedIndex = Math.max(0, segments.findIndex((segment) => segment.key === period));
  const segmentWidth = segments[0].width * scale;
  const position = useRef(new Animated.Value(selectedIndex)).current;

  useEffect(() => {
    Animated.timing(position, { toValue: selectedIndex, duration: 180, useNativeDriver: true }).start();
  }, [position, selectedIndex]);

  const track = frameOf(canvasWidth, PROFILE_LAYOUT.periodTrack);
  // The segments are exactly as tall as the painted track so that labels and the pill share one centre.
  // The touch target still reaches 44 pt through hitSlop (a minHeight would push the labels down).
  const verticalSlop = Math.max(0, Math.ceil((MIN_TOUCH_SIZE - track.height) / 2));

  return (
    <View style={[styles.absolute, track]} accessibilityRole="tablist">
      <Animated.Image
        source={PROFILE_STATS_PERIOD_PILL}
        resizeMode="stretch"
        style={[
          styles.periodPill,
          { width: segmentWidth, height: track.height, transform: [{ translateX: Animated.multiply(position, segmentWidth) }] },
        ]}
      />
      <View style={styles.periodRow}>
        {segments.map((segment) => {
          const selected = segment.key === period;
          return (
            <Pressable
              key={segment.key}
              onPress={() => {
                if (selected) return;
                triggerHaptic(HAPTIC_TYPE.selection);
                onPeriodChange?.(segment.key);
              }}
              style={({ pressed }) => [styles.periodSegment, pressed && styles.pressed]}
              hitSlop={{ top: verticalSlop, bottom: verticalSlop }}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={segment.label}
            >
              <Text
                style={[
                  styles.periodLabel,
                  selected && styles.periodLabelSelected,
                  { fontSize: Math.max(11, 22 * scale) },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {segment.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function StatisticsBox({ canvasWidth, period, onPeriodChange, onOpenOverview, onOpenTool }) {
  const scale = canvasWidth / ART_WIDTH;
  const periodLabel = STATISTICS_PERIODS.find((entry) => entry.key === period)?.label ?? 'Heute';
  const iconSize = PROFILE_LAYOUT.toolIconSize * scale;

  return (
    <>
      {/* Free area of the box: opens the full statistics as well. Interactive elements sit on top. */}
      <Pressable
        onPress={onOpenOverview}
        style={[styles.absolute, frameOf(canvasWidth, PROFILE_LAYOUT.statisticsBox)]}
        accessible={false}
        importantForAccessibility="no"
      />

      <PeriodSelector canvasWidth={canvasWidth} period={period} onPeriodChange={onPeriodChange} />

      <Text
        style={[
          styles.absolute,
          styles.statisticsTitle,
          frameOf(canvasWidth, PROFILE_LAYOUT.statisticsTitle),
          { fontSize: Math.max(14, 27 * scale), lineHeight: PROFILE_LAYOUT.statisticsTitle.height * scale },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
        accessibilityRole="header"
      >
        Deine Tool-Statistiken
      </Text>

      {PROFILE_LAYOUT.toolIcons.map((tool) => (
        <Pressable
          key={tool.key}
          onPress={() => {
            triggerHaptic(HAPTIC_TYPE.light);
            onOpenTool?.(tool.key);
          }}
          style={({ pressed }) => [styles.absolute, frameOf(canvasWidth, tool), styles.toolIconCell, pressed && styles.toolIconPressed]}
          accessibilityRole="button"
          accessibilityLabel={`${tool.label}-Statistik`}
          accessibilityHint={`Zeitraum: ${periodLabel}`}
        >
          <Image
            source={PROFILE_STATS_ICONS[tool.key]}
            style={{ width: iconSize * tool.iconScale, height: iconSize * tool.iconScale }}
            resizeMode="contain"
          />
        </Pressable>
      ))}

      <Pressable
        onPress={onOpenOverview}
        style={({ pressed }) => [styles.absolute, frameOf(canvasWidth, PROFILE_LAYOUT.overviewRow), styles.overviewRow, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel="Gesamtstatistik"
        accessibilityHint={`Zeitraum: ${periodLabel}`}
      >
        <View style={styles.overviewSpacer} />
        <Text style={[styles.overviewLabel, { fontSize: Math.max(13, 24 * scale) }]} numberOfLines={1}>
          Gesamtstatistik
        </Text>
        <View style={styles.overviewChevron}>
          <Ionicons name="chevron-forward" size={Math.max(16, 28 * scale)} color={COLORS.softGold} />
        </View>
      </Pressable>
    </>
  );
}

function ActionContent({ canvasWidth, box, icon, label, disabled, onPress }) {
  const scale = canvasWidth / ART_WIDTH;

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.absolute,
        frameOf(canvasWidth, box),
        styles.actionContent,
        disabled && styles.actionDisabled,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Ionicons name={icon} size={Math.max(18, 30 * scale)} color={disabled ? COLORS.textDim : COLORS.softGold} />
      <Text style={[styles.actionText, { fontSize: Math.max(13, 24 * scale), marginLeft: 12 * scale }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function ProfilePremiumCanvas({
  availableWidth,
  topPadding,
  bottomPadding,
  username,
  bio,
  avatarUrl,
  hasRemoteAvatar,
  isAvatarEditingEnabled,
  isUpdatingAvatar,
  onAvatarPress,
  onAvatarError,
  growPoints,
  growCoins,
  statisticsPeriod,
  onStatisticsPeriodChange,
  onOpenStatistics,
  onOpenToolStatistics,
  onEditProfile,
  onSettingsPress,
  onFeedbackPress,
}) {
  const canvasWidth = Math.min(availableWidth, 430);
  const canvasHeight = canvasWidth / ART_ASPECT_RATIO;
  const scale = canvasWidth / ART_WIDTH;
  const avatarFrame = frameOf(canvasWidth, PROFILE_LAYOUT.avatar);
  const rawCameraFrame = frameOf(canvasWidth, PROFILE_LAYOUT.camera);
  const cameraSize = Math.max(MIN_TOUCH_SIZE, rawCameraFrame.width);
  const cameraFrame = {
    left: rawCameraFrame.left - (cameraSize - rawCameraFrame.width) / 2,
    top: rawCameraFrame.top - (cameraSize - rawCameraFrame.height) / 2,
    width: cameraSize,
    height: cameraSize,
  };
  const [editAction, settingsAction, feedbackAction] = PROFILE_LAYOUT.actions;

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingTop: topPadding, paddingBottom: bottomPadding, alignItems: 'center' }}
        showsVerticalScrollIndicator={false}
      >
        <ImageBackground
          source={PROFILE_BACKGROUND}
          style={{ width: canvasWidth, height: canvasHeight }}
          resizeMode="contain"
        >
          <View style={[styles.avatarLayer, avatarFrame]}>
            <View style={[styles.avatarClip, { borderRadius: avatarFrame.width / 2 }]}>
              <Image
                source={hasRemoteAvatar ? { uri: avatarUrl } : GROW_AVATAR}
                style={hasRemoteAvatar ? styles.remoteAvatar : styles.defaultAvatar}
                resizeMode={hasRemoteAvatar ? 'cover' : 'contain'}
                onError={hasRemoteAvatar ? onAvatarError : undefined}
              />
              {isUpdatingAvatar ? (
                <View style={styles.avatarLoading}>
                  <ActivityIndicator color={COLORS.gold} />
                </View>
              ) : null}
            </View>
          </View>

          <Pressable
            disabled={!isAvatarEditingEnabled || isUpdatingAvatar}
            onPress={onAvatarPress}
            style={({ pressed }) => [
              styles.absolute,
              cameraFrame,
              styles.cameraTouch,
              { borderRadius: cameraSize / 2 },
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Avatar ändern"
            accessibilityState={{ disabled: !isAvatarEditingEnabled || isUpdatingAvatar, busy: isUpdatingAvatar }}
          >
            <Ionicons name="camera-outline" size={Math.max(18, 31 * scale)} color={COLORS.softGold} />
          </Pressable>

          <View style={[styles.absolute, frameOf(canvasWidth, PROFILE_LAYOUT.identity), styles.identity]}>
            <Text
              style={[styles.username, { fontSize: Math.max(15, 40 * scale) }]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {username}
            </Text>
            <Text
              style={[styles.bio, { fontSize: Math.max(9, 21 * scale), lineHeight: Math.max(12, 26 * scale) }]}
              numberOfLines={2}
            >
              {bio}
            </Text>
          </View>

          <BalanceContent canvasWidth={canvasWidth} icon={GROW_POINTS_ICON} value={growPoints} label="GROW Points" side="left" />
          <BalanceContent canvasWidth={canvasWidth} icon={GROW_COIN} value={growCoins} label="GROW Coins" side="right" />

          <Text
            style={[
              styles.absolute,
              styles.statisticsHeading,
              frameOf(canvasWidth, PROFILE_LAYOUT.statisticsHeading),
              { fontSize: Math.max(15, 30 * scale), lineHeight: Math.max(19, 37 * scale) },
            ]}
            accessibilityRole="header"
          >
            Statistiken
          </Text>

          <StatisticsBox
            canvasWidth={canvasWidth}
            period={statisticsPeriod}
            onPeriodChange={onStatisticsPeriodChange}
            onOpenOverview={onOpenStatistics}
            onOpenTool={onOpenToolStatistics}
          />

          <ActionContent canvasWidth={canvasWidth} box={editAction} icon="person-outline" label="Profil bearbeiten" onPress={onEditProfile} />
          <ActionContent canvasWidth={canvasWidth} box={settingsAction} icon="settings-outline" label="Einstellungen" onPress={onSettingsPress} disabled={!onSettingsPress} />
          <ActionContent canvasWidth={canvasWidth} box={feedbackAction} icon="mail-outline" label="Feedback senden" onPress={onFeedbackPress} disabled={!onFeedbackPress} />
        </ImageBackground>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  scroll: { flex: 1 },
  absolute: { position: 'absolute' },
  avatarLayer: { position: 'absolute', overflow: 'visible', zIndex: 10, elevation: 10 },
  avatarClip: { width: '100%', height: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  remoteAvatar: { width: '100%', height: '100%' },
  defaultAvatar: { width: '90%', height: '90%' },
  avatarLoading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5,5,8,0.58)',
  },
  cameraTouch: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#08060B',
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    zIndex: 30,
    elevation: 30,
  },
  identity: { alignItems: 'center', justifyContent: 'center' },
  username: { maxWidth: '94%', color: '#FFF5DE', fontWeight: '800', textAlign: 'center' },
  bio: { maxWidth: '88%', marginTop: 2, color: 'rgba(239,231,242,0.76)', textAlign: 'center' },
  balanceContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  balanceText: { justifyContent: 'center', marginLeft: 8 },
  balanceValue: { color: '#FFF5DE', fontWeight: '900' },
  balanceLabel: { marginTop: 2, color: 'rgba(231,220,235,0.72)', fontWeight: '700' },
  statisticsHeading: { color: '#FFF5DE', fontWeight: '800', textAlign: 'center', textAlignVertical: 'center' },
  periodPill: { position: 'absolute', left: 0, top: 0 },
  periodRow: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  periodSegment: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  periodLabel: { color: 'rgba(239,231,242,0.82)', fontWeight: '600' },
  periodLabelSelected: { color: '#FFF5DE', fontWeight: '800' },
  statisticsTitle: { color: '#FFF5DE', fontWeight: '800', textAlign: 'center' },
  toolIconCell: { alignItems: 'center', justifyContent: 'center' },
  toolIconPressed: { opacity: 0.72, transform: [{ scale: 0.96 }] },
  overviewRow: { flexDirection: 'row', alignItems: 'center' },
  overviewSpacer: { width: '12%' },
  overviewLabel: { flex: 1, color: '#FFF5DE', fontWeight: '600', textAlign: 'center' },
  overviewChevron: { width: '12%', alignItems: 'flex-end', paddingRight: 6 },
  actionContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#FFF5DE', fontWeight: '800' },
  actionDisabled: { opacity: 0.58 },
  pressed: { opacity: 0.76 },
});
