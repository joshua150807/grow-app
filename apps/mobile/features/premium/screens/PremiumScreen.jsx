import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { SUPPORT_EMAIL } from '../../../constants/support';
import { getCurrentUserId } from '../../../services/authUser';
import { logger } from '../../../lib/logger';
import {
  applyPremiumStatus,
  refreshMonetizationConfig,
  useMonetization,
} from '../../monetization/monetizationState';
import { syncPremiumWithServer } from '../../monetization/services/monetizationApi';
import {
  STORE_SUBSCRIPTIONS_URL,
  isPurchasingAvailable,
  loadPremiumPackages,
  openSubscriptionManagement,
  purchasePremiumPackage,
  restorePremiumPurchases,
} from '../services/purchases';
import {
  activeStatusLine,
  premiumBenefits,
  priceLine,
  renewalNote,
  growTermsUrl,
  termsUrlFor,
  trialLabel,
} from '../premiumCopy';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}

/** After a store purchase or restore: the server decides, the app shows the result at once. */
async function confirmWithServer() {
  try {
    const status = await syncPremiumWithServer();
    if (status.active) {
      applyPremiumStatus(status);
      return true;
    }
  } catch (error) {
    logger.warn('Premium-Abgleich fehlgeschlagen:', error?.code ?? error?.message);
  }
  // The store says yes but the server does not know yet (webhook delayed). Hide ads now;
  // the next config refresh brings the server's answer.
  applyPremiumStatus({ active: true });
  return false;
}

export default function PremiumScreen() {
  const insets = useSafeAreaInsets();
  const monetization = useMonetization();
  const { premium } = monetization;
  const [packages, setPackages] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loadState, setLoadState] = useState('idle');
  const [busy, setBusy] = useState(null);
  const mounted = useRef(true);

  const purchasingAvailable = isPurchasingAvailable();
  const canSell = premium.enabled && purchasingAvailable && !premium.active;
  const benefits = useMemo(() => premiumBenefits(), []);
  const selected = packages.find((pkg) => pkg.id === selectedId) ?? packages[0] ?? null;
  const statusLine = activeStatusLine(premium);

  useEffect(() => () => { mounted.current = false; }, []);

  const loadPackages = useCallback(async () => {
    setLoadState('loading');
    try {
      const userId = await getCurrentUserId();
      const next = await loadPremiumPackages(userId);
      if (!mounted.current) return;
      setPackages(next);
      setSelectedId(next[0]?.id ?? null);
      setLoadState(next.length ? 'ready' : 'empty');
    } catch (error) {
      logger.warn('Premium-Angebote nicht ladbar:', error?.code ?? error?.message);
      if (mounted.current) setLoadState('error');
    }
  }, []);

  useEffect(() => {
    if (canSell) void loadPackages();
  }, [canSell, loadPackages]);

  async function handlePurchase() {
    if (!selected || busy) return;
    setBusy('purchase');
    try {
      const userId = await getCurrentUserId();
      const result = await purchasePremiumPackage(userId, selected, premium.entitlementId);
      if (!result.active) {
        Alert.alert('Kauf ausstehend', 'Der Store hat den Kauf noch nicht bestätigt. Sobald er durch ist, wird Premium aktiviert.');
        return;
      }
      await confirmWithServer();
      void refreshMonetizationConfig({ force: true });
      Alert.alert('Willkommen bei Premium', 'Danke für deine Unterstützung! Dein Feed ist ab jetzt werbefrei.', [
        { text: 'Weiter', onPress: close },
      ]);
    } catch (error) {
      if (!error?.cancelled) Alert.alert('Kauf nicht möglich', error?.message ?? 'Bitte versuche es später erneut.');
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  async function handleRestore() {
    if (busy) return;
    setBusy('restore');
    try {
      const userId = await getCurrentUserId();
      const result = await restorePremiumPurchases(userId, premium.entitlementId);
      if (result.active) {
        await confirmWithServer();
        void refreshMonetizationConfig({ force: true });
        Alert.alert('Käufe wiederhergestellt', 'Premium ist wieder aktiv.');
      } else {
        Alert.alert('Kein Abo gefunden', 'Mit diesem Store-Konto gibt es kein aktives Premium-Abo.');
      }
    } catch (error) {
      if (!error?.cancelled) Alert.alert('Wiederherstellen nicht möglich', error?.message ?? 'Bitte versuche es später erneut.');
    } finally {
      if (mounted.current) setBusy(null);
    }
  }

  async function handleManage() {
    const opened = await openSubscriptionManagement();
    if (!opened) Linking.openURL(STORE_SUBSCRIPTIONS_URL).catch(() => {});
  }

  function renderOffer() {
    if (premium.active) {
      return (
        <View style={styles.card}>
          <View style={styles.activeRow}>
            <Ionicons name="checkmark-circle" size={s(22)} color={COLORS.gold} />
            <Text style={styles.activeTitle}>Du hast Premium</Text>
          </View>
          {statusLine ? <Text style={styles.cardText}>{statusLine}</Text> : null}
          {premium.source !== 'admin_grant' ? (
            <Pressable accessibilityRole="button" onPress={handleManage} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>Abo verwalten oder kündigen</Text>
            </Pressable>
          ) : null}
        </View>
      );
    }
    if (!premium.enabled) {
      return (
        <View style={styles.card}>
          <Text style={styles.cardText}>Premium ist bald verfügbar. Wir sagen dir Bescheid, sobald du es abschließen kannst.</Text>
        </View>
      );
    }
    if (!purchasingAvailable) {
      return (
        <View style={styles.card}>
          <Text style={styles.cardText}>Premium ist in dieser App-Version noch nicht verfügbar. Bitte aktualisiere Grow im Store.</Text>
        </View>
      );
    }
    if (loadState === 'loading' || loadState === 'idle') {
      return <ActivityIndicator style={styles.loader} color={COLORS.gold} />;
    }
    if (loadState === 'error' || loadState === 'empty') {
      return (
        <View style={styles.card}>
          <Text style={styles.cardText}>Die Angebote konnten gerade nicht geladen werden.</Text>
          <Pressable accessibilityRole="button" onPress={loadPackages} style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
            <Text style={styles.secondaryButtonText}>Erneut versuchen</Text>
          </Pressable>
        </View>
      );
    }
    const trial = trialLabel(selected?.freeTrial);
    return (
      <>
        {packages.map((pkg) => {
          const active = pkg.id === selected?.id;
          const pkgTrial = trialLabel(pkg.freeTrial);
          return (
            <Pressable
              key={pkg.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              onPress={() => setSelectedId(pkg.id)}
              style={({ pressed }) => [styles.package, active && styles.packageActive, pressed && styles.pressed]}
            >
              <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={s(20)} color={active ? COLORS.gold : COLORS.textFaint} />
              <View style={styles.packageBody}>
                <Text style={styles.packageTitle}>{pkg.title}</Text>
                <Text style={styles.packagePrice}>{priceLine(pkg)}</Text>
                {pkgTrial ? <Text style={styles.packageTrial}>{pkgTrial}</Text> : null}
              </View>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={handlePurchase}
          disabled={!selected || Boolean(busy)}
          style={({ pressed }) => [styles.primaryButton, (!selected || busy) && styles.disabled, pressed && styles.pressed]}
        >
          {busy === 'purchase'
            ? <ActivityIndicator color={COLORS.black} />
            : <Text style={styles.primaryButtonText}>{trial ? trial : 'Premium abonnieren'}</Text>}
        </Pressable>
        <Text style={styles.legalNote}>{renewalNote(selected)}</Text>
      </>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, sv(12)) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Schließen" onPress={close} style={styles.closeButton}>
          <Ionicons name="close" size={s(22)} color={COLORS.softGold} />
        </Pressable>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: s(20), paddingBottom: Math.max(insets.bottom, sv(20)) + sv(24) }}
      >
        <Text style={styles.kicker}>GROW PREMIUM</Text>
        <Text style={styles.title}>Mehr Fokus. Kein Werbe-Rauschen.</Text>

        <View style={styles.benefits}>
          {benefits.map((benefit) => (
            <View key={benefit.id} style={styles.benefit}>
              <View style={styles.benefitIcon}>
                <Ionicons name={benefit.icon} size={s(19)} color={COLORS.softGold} />
              </View>
              <View style={styles.benefitBody}>
                <Text style={styles.benefitTitle}>{benefit.title}</Text>
                <Text style={styles.benefitText}>{benefit.text}</Text>
              </View>
            </View>
          ))}
        </View>

        {renderOffer()}

        {premium.enabled && purchasingAvailable ? (
          <Pressable accessibilityRole="button" onPress={handleRestore} disabled={Boolean(busy)} style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}>
            {busy === 'restore'
              ? <ActivityIndicator color={COLORS.gold} />
              : <Text style={styles.linkButtonText}>Käufe wiederherstellen</Text>}
          </Pressable>
        ) : null}

        <View style={styles.legalLinks}>
          <Text style={styles.legalLink} onPress={() => Linking.openURL(termsUrlFor()).catch(() => {})}>Nutzungsbedingungen (EULA)</Text>
          {growTermsUrl() ? (
            <>
              <Text style={styles.legalDot}>·</Text>
              <Text style={styles.legalLink} onPress={() => Linking.openURL(growTermsUrl()).catch(() => {})}>AGB</Text>
            </>
          ) : null}
          <Text style={styles.legalDot}>·</Text>
          <Text style={styles.legalLink} onPress={() => router.push('/(tabs)/tools/privacy')}>Datenschutz</Text>
          <Text style={styles.legalDot}>·</Text>
          <Text style={styles.legalLink} onPress={() => router.push('/(tabs)/tools/imprint')}>Impressum</Text>
        </View>
        <Text style={styles.support}>Fragen zum Abo? {SUPPORT_EMAIL}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  header: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: s(18), paddingBottom: sv(6) },
  closeButton: { width: s(42), height: s(42), alignItems: 'center', justifyContent: 'center', borderRadius: s(21), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: COLORS.darkCard },
  kicker: { color: COLORS.mutedGold, fontSize: sf(11), fontWeight: '900', letterSpacing: 1.6 },
  title: { marginTop: sv(6), color: COLORS.paleGold, fontSize: sf(26), fontWeight: '900', lineHeight: sf(32) },
  benefits: { marginTop: sv(22), marginBottom: sv(18) },
  benefit: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: sv(14) },
  benefitIcon: { width: s(36), height: s(36), alignItems: 'center', justifyContent: 'center', borderRadius: s(12), backgroundColor: 'rgba(126,82,170,0.16)' },
  benefitBody: { flex: 1, marginLeft: s(12) },
  benefitTitle: { color: COLORS.softGold, fontSize: sf(15), fontWeight: '800' },
  benefitText: { marginTop: sv(2), color: COLORS.textDim, fontSize: sf(12.5), lineHeight: sf(18) },
  card: { padding: s(16), borderRadius: s(20), borderWidth: 1, borderColor: COLORS.goldBorder, backgroundColor: COLORS.darkCard },
  cardText: { color: COLORS.textSecondary, fontSize: sf(13.5), lineHeight: sf(20) },
  activeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: sv(8) },
  activeTitle: { marginLeft: s(8), color: COLORS.paleGold, fontSize: sf(17), fontWeight: '900' },
  loader: { marginVertical: sv(30) },
  package: { flexDirection: 'row', alignItems: 'center', padding: s(16), marginBottom: sv(10), borderRadius: s(18), borderWidth: 1, borderColor: COLORS.borderMid, backgroundColor: COLORS.darkCard },
  packageActive: { borderColor: COLORS.gold, backgroundColor: COLORS.darkCard2 },
  packageBody: { flex: 1, marginLeft: s(12) },
  packageTitle: { color: COLORS.softGold, fontSize: sf(15), fontWeight: '800' },
  packagePrice: { marginTop: sv(2), color: COLORS.textSecondary, fontSize: sf(13) },
  packageTrial: { marginTop: sv(4), color: COLORS.gold, fontSize: sf(12), fontWeight: '700' },
  primaryButton: { minHeight: sv(52), marginTop: sv(6), alignItems: 'center', justifyContent: 'center', borderRadius: s(16), backgroundColor: COLORS.warmGold },
  primaryButtonText: { color: COLORS.black, fontSize: sf(14), fontWeight: '900' },
  secondaryButton: { minHeight: sv(46), marginTop: sv(14), alignItems: 'center', justifyContent: 'center', borderRadius: s(14), borderWidth: 1, borderColor: COLORS.goldBorderLight },
  secondaryButtonText: { color: COLORS.softGold, fontSize: sf(13), fontWeight: '800' },
  legalNote: { marginTop: sv(12), color: COLORS.textFaint, fontSize: sf(11), lineHeight: sf(16) },
  linkButton: { minHeight: sv(44), marginTop: sv(14), alignItems: 'center', justifyContent: 'center' },
  linkButtonText: { color: COLORS.gold, fontSize: sf(13), fontWeight: '800' },
  legalLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: sv(10) },
  legalLink: { color: COLORS.textDim, fontSize: sf(11.5), textDecorationLine: 'underline', paddingVertical: sv(4) },
  legalDot: { color: COLORS.textFaint, fontSize: sf(11.5), marginHorizontal: s(6), paddingVertical: sv(4) },
  support: { marginTop: sv(8), textAlign: 'center', color: COLORS.textFaint, fontSize: sf(11) },
  disabled: { opacity: 0.48 },
  pressed: { opacity: 0.76 },
});
