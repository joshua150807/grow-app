import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { logger } from '../../../lib/logger';
import { recordSponsoredAdEvent } from '../../monetization/services/monetizationApi';
import { getAdMobViews, initializeAdMob, loadNativeAd } from './admob';

// Werbe-Seed im Feed: eigener Sponsor-Seed (Direktvermarktung) oder AdMob Native Ad.
// Beides ist klar als „Anzeige“ bzw. „Gesponsert“ gekennzeichnet. Kann keine Anzeige geladen
// werden, meldet der Seed das an den Feed (onUnavailable); ist er schon auf dem Bildschirm,
// zeigt er stattdessen einen Grow-Hinweis (nie einen leeren Seed).

function AdLabel({ text, premiumEnabled }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topBar, { top: Math.max(insets.top, sv(12)) + sv(52) }]} pointerEvents="box-none">
      <View style={styles.adBadge}>
        <Text style={styles.adBadgeText}>{text}</Text>
      </View>
      {premiumEnabled ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Werbung entfernen mit Grow Premium"
          onPress={() => router.push('/premium')}
          style={({ pressed }) => [styles.removeAds, pressed && styles.pressed]}
        >
          <Ionicons name="sparkles" size={s(13)} color={COLORS.gold} />
          <Text style={styles.removeAdsText}>Werbung entfernen</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function SponsoredVideo({ url, isPlaying, muted }) {
  const player = useVideoPlayer(url, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  useEffect(() => {
    try {
      player.muted = muted;
      if (isPlaying) player.play(); else player.pause();
    } catch (error) {
      logger.warn('Sponsor-Video konnte nicht gesteuert werden:', error?.message ?? 'unknown');
    }
  }, [isPlaying, muted, player]);
  return <VideoView style={StyleSheet.absoluteFill} player={player} contentFit="cover" nativeControls={false} />;
}

function SponsoredAd({ campaign, isActive, isFeedFocused, premiumEnabled }) {
  const insets = useSafeAreaInsets();
  const [muted, setMuted] = useState(true);
  const impressionSentRef = useRef(false);

  useEffect(() => {
    if (!isActive || !isFeedFocused || impressionSentRef.current) return;
    impressionSentRef.current = true;
    recordSponsoredAdEvent(campaign.id, 'impression').catch(() => {});
  }, [campaign.id, isActive, isFeedFocused]);

  const openLink = useCallback(() => {
    recordSponsoredAdEvent(campaign.id, 'click').catch(() => {});
    Linking.openURL(campaign.ctaUrl).catch(() => {});
  }, [campaign.ctaUrl, campaign.id]);

  return (
    <View style={StyleSheet.absoluteFill}>
      {campaign.media.kind === 'video' ? (
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setMuted((value) => !value)} accessibilityLabel="Ton an oder aus">
          <SponsoredVideo url={campaign.media.url} isPlaying={isActive && isFeedFocused} muted={muted || !isActive} />
        </Pressable>
      ) : (
        <Image source={{ uri: campaign.media.url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      )}
      <View style={styles.shade} pointerEvents="none" />
      <AdLabel text="Gesponsert" premiumEnabled={premiumEnabled} />
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, sv(16)) + sv(64) }]} pointerEvents="box-none">
        <Text style={styles.advertiser} numberOfLines={1}>{campaign.advertiserName}</Text>
        <Text style={styles.headline} numberOfLines={2}>{campaign.title}</Text>
        {campaign.body ? <Text style={styles.body} numberOfLines={3}>{campaign.body}</Text> : null}
        <Pressable
          accessibilityRole="link"
          onPress={openLink}
          style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
        >
          <Text style={styles.ctaText}>{campaign.ctaLabel}</Text>
          <Ionicons name="open-outline" size={s(16)} color={COLORS.black} />
        </Pressable>
      </View>
    </View>
  );
}

function AdMobAd({ nativeAd, premiumEnabled }) {
  const insets = useSafeAreaInsets();
  const views = getAdMobViews();
  if (!views || !nativeAd) return null;
  const { NativeAdView, NativeAsset, NativeAssetType, NativeMediaView } = views;
  return (
    <NativeAdView nativeAd={nativeAd} style={StyleSheet.absoluteFill}>
      <NativeMediaView style={StyleSheet.absoluteFill} resizeMode="cover" />
      <View style={styles.shade} pointerEvents="none" />
      <AdLabel text="Anzeige" premiumEnabled={premiumEnabled} />
      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, sv(16)) + sv(64) }]} pointerEvents="box-none">
        {nativeAd.advertiser ? (
          <NativeAsset assetType={NativeAssetType.ADVERTISER}>
            <Text style={styles.advertiser} numberOfLines={1}>{nativeAd.advertiser}</Text>
          </NativeAsset>
        ) : null}
        <NativeAsset assetType={NativeAssetType.HEADLINE}>
          <Text style={styles.headline} numberOfLines={2}>{nativeAd.headline}</Text>
        </NativeAsset>
        {nativeAd.body ? (
          <NativeAsset assetType={NativeAssetType.BODY}>
            <Text style={styles.body} numberOfLines={3}>{nativeAd.body}</Text>
          </NativeAsset>
        ) : null}
        {nativeAd.callToAction ? (
          <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
            <Text style={[styles.cta, styles.ctaText]}>{nativeAd.callToAction}</Text>
          </NativeAsset>
        ) : null}
      </View>
    </NativeAdView>
  );
}

function HouseAd({ premiumEnabled }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.house]}>
      <Ionicons name="leaf-outline" size={s(44)} color={COLORS.gold} />
      <Text style={styles.houseTitle}>Weiter geht’s</Text>
      <Text style={styles.houseText}>Wisch nach oben für den nächsten Seed.</Text>
      {premiumEnabled ? (
        <Pressable onPress={() => router.push('/premium')} style={({ pressed }) => [styles.cta, styles.houseCta, pressed && styles.pressed]}>
          <Text style={styles.ctaText}>Grow Premium: ohne Werbung</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function AdFeedItem({
  item,
  isActive,
  isFeedFocused,
  premiumEnabled = false,
  nonPersonalizedOnly = true,
  onUnavailable,
}) {
  const { width, height } = useWindowDimensions();
  const isAdMob = item?.ad?.kind === 'admob';
  const [nativeAd, setNativeAd] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isAdMob) return undefined;
    let cancelled = false;
    let loaded = null;
    (async () => {
      const ready = await initializeAdMob({ nonPersonalizedOnly });
      const ad = ready ? await loadNativeAd() : null;
      if (cancelled) {
        ad?.destroy?.();
        return;
      }
      if (!ad) {
        setFailed(true);
        onUnavailable?.(item.id);
        return;
      }
      loaded = ad;
      setNativeAd(ad);
    })();
    return () => {
      cancelled = true;
      try {
        loaded?.destroy?.();
      } catch {
        // Already released by the SDK.
      }
    };
    // Loads once per slot; the slot id never changes for a mounted item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdMob, item?.id]);

  let content;
  if (item?.ad?.kind === 'sponsored' && item.ad.campaign) {
    content = (
      <SponsoredAd
        campaign={item.ad.campaign}
        isActive={isActive}
        isFeedFocused={isFeedFocused}
        premiumEnabled={premiumEnabled}
      />
    );
  } else if (isAdMob && nativeAd) {
    content = <AdMobAd nativeAd={nativeAd} premiumEnabled={premiumEnabled} />;
  } else if (isAdMob && !failed) {
    content = (
      <View style={[StyleSheet.absoluteFill, styles.house]}>
        <ActivityIndicator color={COLORS.gold} />
      </View>
    );
  } else {
    content = <HouseAd premiumEnabled={premiumEnabled} />;
  }

  return <View style={[styles.page, { width, height }]}>{content}</View>;
}

const styles = StyleSheet.create({
  page: { backgroundColor: COLORS.background, overflow: 'hidden' },
  shade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.28)' },
  topBar: {
    position: 'absolute',
    left: s(16),
    right: s(16),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 5,
  },
  adBadge: {
    paddingHorizontal: s(10),
    paddingVertical: sv(4),
    borderRadius: s(8),
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
  },
  adBadgeText: { color: COLORS.paleGold, fontSize: sf(12), fontWeight: '800', letterSpacing: 0.4 },
  removeAds: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    paddingHorizontal: s(10),
    paddingVertical: sv(6),
    borderRadius: s(14),
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  removeAdsText: { color: COLORS.gold, fontSize: sf(12), fontWeight: '700' },
  bottom: { position: 'absolute', left: s(18), right: s(18), bottom: 0, zIndex: 5 },
  advertiser: { color: COLORS.gold, fontSize: sf(13), fontWeight: '800', marginBottom: sv(4) },
  headline: { color: COLORS.white, fontSize: sf(20), fontWeight: '900', marginBottom: sv(6) },
  body: { color: COLORS.textSecondary, fontSize: sf(14), lineHeight: sf(20), marginBottom: sv(12) },
  cta: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    backgroundColor: COLORS.gold,
    paddingHorizontal: s(18),
    paddingVertical: sv(11),
    borderRadius: s(12),
    overflow: 'hidden',
  },
  ctaText: { color: COLORS.black, fontSize: sf(15), fontWeight: '800' },
  house: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: s(32), backgroundColor: COLORS.background },
  houseTitle: { color: COLORS.paleGold, fontSize: sf(22), fontWeight: '900', marginTop: sv(14) },
  houseText: { color: COLORS.textMuted, fontSize: sf(14), marginTop: sv(6), textAlign: 'center' },
  houseCta: { alignSelf: 'center', marginTop: sv(20) },
  pressed: { opacity: 0.75 },
});
