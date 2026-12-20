import { Platform } from 'react-native';

import { logger } from '../../../lib/logger';

// In-App-Abos über RevenueCat (Apple StoreKit + Google Play Billing). Monetarisierung M4.
//
// - Die RevenueCat-SDK-Keys sind öffentliche Schlüssel (EXPO_PUBLIC_REVENUECAT_*). Geheime Keys
//   liegen nur im Backend.
// - Die RevenueCat-Nutzer-ID ist die Supabase-User-ID, damit der Webhook den Kauf dem richtigen
//   Grow-Konto zuordnet. Ob jemand Premium hat, entscheidet immer das Backend.
// - Das Native-Modul gibt es erst ab dem Store-Build mit react-native-purchases. Ältere Builds
//   zeigen „Premium ist in dieser App-Version noch nicht verfügbar“.

let purchasesModule = null;
try {
  // eslint-disable-next-line global-require
  purchasesModule = require('react-native-purchases');
} catch {
  purchasesModule = null;
}

const Purchases = purchasesModule?.default ?? purchasesModule?.Purchases ?? null;

export class PurchaseError extends Error {
  constructor(code, message, { cancelled = false } = {}) {
    super(message);
    this.name = 'PurchaseError';
    this.code = code;
    this.cancelled = cancelled;
  }
}

export function getRevenueCatApiKey({
  platform = Platform.OS,
  iosKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
  androidKey = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
} = {}) {
  const key = platform === 'ios' ? iosKey : platform === 'android' ? androidKey : null;
  return typeof key === 'string' && key.trim() ? key.trim() : null;
}

export function isPurchasingAvailable() {
  return Boolean(Purchases?.configure) && Boolean(getRevenueCatApiKey());
}

let configuredUserId = null;

/** Configures the SDK once and binds it to the Grow user. */
export async function ensurePurchasesUser(userId) {
  if (!isPurchasingAvailable()) {
    throw new PurchaseError('PURCHASES_UNAVAILABLE', 'Premium ist in dieser App-Version noch nicht verfügbar.');
  }
  if (!userId) throw new PurchaseError('PURCHASES_NO_USER', 'Bitte melde dich an.');
  if (configuredUserId === userId) return;
  const alreadyConfigured = await Purchases.isConfigured?.().catch(() => false);
  if (!alreadyConfigured) {
    Purchases.configure({ apiKey: getRevenueCatApiKey(), appUserID: userId });
  } else {
    await Purchases.logIn(userId);
  }
  configuredUserId = userId;
}

/** Signs the store user out of RevenueCat (account switch on the same device). */
export async function logOutPurchases() {
  if (!configuredUserId || !Purchases?.logOut) return;
  configuredUserId = null;
  try {
    await Purchases.logOut();
  } catch {
    // Anonymous users cannot log out; nothing to do.
  }
}

const PACKAGE_ORDER = { ANNUAL: 0, SIX_MONTH: 1, THREE_MONTH: 2, MONTHLY: 3, WEEKLY: 4 };

export function describePackage(pkg) {
  const product = pkg?.product ?? {};
  const intro = product.introPrice ?? null;
  const freeTrial = intro && Number(intro.price) === 0
    ? { periodUnit: intro.periodUnit ?? null, periodCount: Number(intro.periodNumberOfUnits ?? intro.cycles ?? 0) || null }
    : null;
  return {
    id: pkg?.identifier ?? product.identifier ?? 'unknown',
    type: pkg?.packageType ?? 'CUSTOM',
    title: pkg?.packageType === 'ANNUAL' ? 'Jährlich' : pkg?.packageType === 'MONTHLY' ? 'Monatlich' : (product.title ?? 'Premium'),
    priceString: product.priceString ?? '',
    pricePerMonthString: product.pricePerMonthString ?? null,
    freeTrial,
    raw: pkg,
  };
}

/** The current offering's packages, yearly first. */
export async function loadPremiumPackages(userId) {
  await ensurePurchasesUser(userId);
  const offerings = await Purchases.getOfferings();
  const packages = offerings?.current?.availablePackages ?? [];
  return packages
    .map(describePackage)
    .sort((a, b) => (PACKAGE_ORDER[a.type] ?? 9) - (PACKAGE_ORDER[b.type] ?? 9));
}

function toPurchaseError(error) {
  if (error?.userCancelled) return new PurchaseError('PURCHASE_CANCELLED', 'Kauf abgebrochen.', { cancelled: true });
  const code = String(error?.code ?? 'PURCHASE_FAILED');
  logger.warn('Kauf fehlgeschlagen:', code);
  if (code === '1' || code === 'PURCHASE_CANCELLED_ERROR') {
    return new PurchaseError('PURCHASE_CANCELLED', 'Kauf abgebrochen.', { cancelled: true });
  }
  if (code === '2' || code === 'STORE_PROBLEM_ERROR' || code === '10' || code === 'NETWORK_ERROR') {
    return new PurchaseError('PURCHASE_STORE_PROBLEM', 'Der Store ist gerade nicht erreichbar. Bitte versuche es später erneut.');
  }
  if (code === '6' || code === 'PRODUCT_ALREADY_PURCHASED_ERROR') {
    return new PurchaseError('PURCHASE_ALREADY_OWNED', 'Du hast Premium schon. Tippe auf „Käufe wiederherstellen“.');
  }
  if (code === '3' || code === 'PURCHASE_NOT_ALLOWED_ERROR') {
    return new PurchaseError('PURCHASE_NOT_ALLOWED', 'Käufe sind auf diesem Gerät nicht erlaubt.');
  }
  return new PurchaseError('PURCHASE_FAILED', 'Der Kauf hat nicht geklappt. Es wurde nichts abgebucht.');
}

function hasEntitlement(customerInfo, entitlementId) {
  return Boolean(customerInfo?.entitlements?.active?.[entitlementId]);
}

export async function purchasePremiumPackage(userId, pkg, entitlementId = 'premium') {
  await ensurePurchasesUser(userId);
  try {
    const result = await Purchases.purchasePackage(pkg.raw ?? pkg);
    return { active: hasEntitlement(result?.customerInfo, entitlementId) };
  } catch (error) {
    throw toPurchaseError(error);
  }
}

export async function restorePremiumPurchases(userId, entitlementId = 'premium') {
  await ensurePurchasesUser(userId);
  try {
    const info = await Purchases.restorePurchases();
    return { active: hasEntitlement(info, entitlementId) };
  } catch (error) {
    throw toPurchaseError(error);
  }
}

/** Opens the store's subscription management (cancel, change plan). */
export async function openSubscriptionManagement() {
  if (Purchases?.showManageSubscriptions) {
    try {
      await Purchases.showManageSubscriptions();
      return true;
    } catch {
      // Fall through to the store URL.
    }
  }
  return false;
}

export const STORE_SUBSCRIPTIONS_URL = Platform.OS === 'ios'
  ? 'https://apps.apple.com/account/subscriptions'
  : 'https://play.google.com/store/account/subscriptions';
