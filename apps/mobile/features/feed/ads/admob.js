import { Platform } from 'react-native';

import { logger } from '../../../lib/logger';

// Google AdMob für Werbe-Seeds (Monetarisierung M6).
//
// - Das Native-Modul gibt es erst ab dem Store-Build mit react-native-google-mobile-ads. Ältere
//   Builds (EAS-Update) laden es nicht: dann gibt es einfach keine AdMob-Seeds.
// - Inhaltsfilter im Code: höchstens "PG" (jugendfrei). Die gesperrten Kategorien (Alkohol,
//   Glücksspiel, Dating, sexuelle Inhalte, ...) stellt das Team zusätzlich in der AdMob-Konsole ein.
// - Einwilligung: zuerst Googles Consent-Dialog (UMP, EU/DSGVO), dann auf iOS der ATT-Dialog.
//   Ohne Einwilligung nur nicht-personalisierte Werbung.
// - Grow übergibt nie Gesundheits-, Trainings- oder Profildaten an das SDK (keine Keywords).

let adsModule = null;
try {
  // eslint-disable-next-line global-require
  adsModule = require('react-native-google-mobile-ads');
} catch {
  adsModule = null;
}

let trackingModule = null;
try {
  // eslint-disable-next-line global-require
  trackingModule = require('expo-tracking-transparency');
} catch {
  trackingModule = null;
}

const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : false;

let initPromise = null;
let initializedWith = null;
let personalizedAllowed = false;

export function isAdMobAvailable() {
  return Boolean(adsModule?.NativeAd && adsModule?.MobileAds);
}

/** Production unit ids come from EAS env vars; dev builds and missing ids use Google's test ads. */
export function getNativeAdUnitId({
  platform = Platform.OS,
  dev = isDev,
  iosUnitId = process.env.EXPO_PUBLIC_ADMOB_NATIVE_UNIT_IOS,
  androidUnitId = process.env.EXPO_PUBLIC_ADMOB_NATIVE_UNIT_ANDROID,
  testIds = adsModule?.TestIds,
} = {}) {
  const configured = platform === 'ios' ? iosUnitId : androidUnitId;
  if (!dev && typeof configured === 'string' && /^ca-app-pub-\d+\/\d+$/.test(configured.trim())) {
    return configured.trim();
  }
  return testIds?.NATIVE_VIDEO ?? testIds?.NATIVE ?? null;
}

async function gatherConsent(underAgeOfConsent) {
  const { AdsConsent } = adsModule;
  if (!AdsConsent) return { canRequestAds: true, personalized: false };
  try {
    await AdsConsent.gatherConsent({ tagForUnderAgeOfConsent: underAgeOfConsent });
  } catch (error) {
    // Consent form failed to load (offline): use the last known consent state.
    logger.warn('AdMob consent form unavailable:', error?.message ?? 'unknown');
  }
  try {
    const info = await AdsConsent.getConsentInfo();
    let personalized = false;
    try {
      const choices = await AdsConsent.getUserChoices();
      personalized = choices?.selectPersonalisedAds === true;
    } catch {
      personalized = false;
    }
    // Outside the EEA/UK no consent is required: personalised ads are allowed by default.
    const required = info?.status === 'REQUIRED' || info?.status === 'OBTAINED';
    return { canRequestAds: info?.canRequestAds !== false, personalized: required ? personalized : true };
  } catch {
    return { canRequestAds: true, personalized: false };
  }
}

async function requestTrackingIfNeeded() {
  if (Platform.OS !== 'ios' || !trackingModule?.requestTrackingPermissionsAsync) return true;
  try {
    const current = await trackingModule.getTrackingPermissionsAsync();
    if (current?.status === 'undetermined' && current?.canAskAgain !== false) {
      const answer = await trackingModule.requestTrackingPermissionsAsync();
      return answer?.granted === true;
    }
    return current?.granted === true;
  } catch {
    return false;
  }
}

/**
 * Runs consent, ATT and the SDK start once per app run. Returns whether ads may be requested.
 * nonPersonalizedOnly: server switch (no age check in Grow yet: treat everyone as under the age
 * of consent and never personalise).
 */
export function initializeAdMob({ nonPersonalizedOnly = true } = {}) {
  if (!isAdMobAvailable()) return Promise.resolve(false);
  const key = nonPersonalizedOnly ? 'npa' : 'pa';
  if (initPromise && initializedWith === key) return initPromise;
  initializedWith = key;
  initPromise = (async () => {
    try {
      const { MobileAds, MaxAdContentRating } = adsModule;
      await MobileAds().setRequestConfiguration({
        maxAdContentRating: MaxAdContentRating?.PG ?? 'PG',
        tagForChildDirectedTreatment: false,
        tagForUnderAgeOfConsent: nonPersonalizedOnly,
      });
      const consent = await gatherConsent(nonPersonalizedOnly);
      const trackingAllowed = nonPersonalizedOnly ? false : await requestTrackingIfNeeded();
      personalizedAllowed = !nonPersonalizedOnly && consent.personalized && trackingAllowed;
      await MobileAds().initialize();
      return consent.canRequestAds;
    } catch (error) {
      logger.warn('AdMob could not start:', error?.message ?? 'unknown');
      initPromise = null;
      initializedWith = null;
      return false;
    }
  })();
  return initPromise;
}

/** Loads one native ad (portrait media, video muted). Resolves null when nothing is available. */
export async function loadNativeAd() {
  if (!isAdMobAvailable()) return null;
  const unitId = getNativeAdUnitId();
  if (!unitId) return null;
  const { NativeAd, NativeMediaAspectRatio } = adsModule;
  try {
    return await NativeAd.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: !personalizedAllowed,
      startVideoMuted: true,
      aspectRatio: NativeMediaAspectRatio?.PORTRAIT ?? 3,
    });
  } catch (error) {
    // No fill or network error: the slot is skipped.
    logger.warn('AdMob native ad not loaded:', error?.code ?? error?.message ?? 'unknown');
    return null;
  }
}

export function getAdMobViews() {
  if (!isAdMobAvailable()) return null;
  const { NativeAdView, NativeAsset, NativeAssetType, NativeMediaView } = adsModule;
  return { NativeAdView, NativeAsset, NativeAssetType, NativeMediaView };
}

/** Opens Google's privacy options form (required link in the settings for EEA users). */
export async function showAdPrivacyOptions() {
  if (!adsModule?.AdsConsent?.showPrivacyOptionsForm) return false;
  try {
    await adsModule.AdsConsent.showPrivacyOptionsForm();
    return true;
  } catch {
    return false;
  }
}
