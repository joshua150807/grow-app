import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS } from '../../../constants/colors';
import { s, sf, sv } from '../../../constants/layout';
import { GROW_POINTS_ICON } from '../../../constants/toolAssets';
import { useGrowWallet } from '../hooks/useGrowWallet';
import { formatPoints, formatRuleLimit, getCoinProgress } from '../services/growWalletModel';

// Kontostand, Eintauschen und Punkte-Tabelle. Alle Zahlen kommen vom Backend (/v1/grow-points/me).
export default function GrowWalletPanel() {
  const { wallet, loading, error, reload, convert, converting, convertMessage } = useGrowWallet();

  if (loading && !wallet) {
    return (
      <View style={[styles.card, styles.center]}>
        <ActivityIndicator color={COLORS.softGold} />
      </View>
    );
  }

  if (!wallet) {
    return (
      <View style={[styles.card, styles.center]}>
        <Text style={styles.muted}>Dein Grow Wallet konnte nicht geladen werden.</Text>
        <Pressable onPress={reload} style={styles.secondaryButton} accessibilityRole="button">
          <Text style={styles.secondaryButtonText}>Erneut versuchen</Text>
        </Pressable>
      </View>
    );
  }

  const progress = getCoinProgress(wallet);
  const canConvert = wallet.enabled && progress.convertibleCoins > 0 && !converting;

  return (
    <View style={styles.wrapper}>
      <View style={styles.card}>
        <View style={styles.balanceRow}>
          <View style={styles.balanceItem}>
            <View style={styles.balanceValueRow}>
              <Image source={GROW_POINTS_ICON} style={styles.icon} resizeMode="contain" />
              <Text style={styles.balanceValue}>{formatPoints(wallet.points)}</Text>
            </View>
            <Text style={styles.balanceLabel}>Grow Points</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.balanceItem}>
            <Text style={styles.balanceValue}>{formatPoints(wallet.coins)}</Text>
            <Text style={styles.balanceLabel}>Grow Coins</Text>
          </View>
        </View>

        <Text style={styles.detail}>
          {formatPoints(wallet.availablePoints)} verfügbar · {formatPoints(wallet.pendingPoints)} ausstehend
        </Text>

        <View style={styles.progressTrack} accessibilityLabel="Fortschritt zur nächsten Grow Coin">
          <View style={[styles.progressFill, { width: `${Math.round(progress.ratio * 100)}%` }]} />
        </View>
        <Text style={styles.muted}>
          {progress.convertibleCoins > 0
            ? `Du kannst ${progress.convertibleCoins} Grow Coin${progress.convertibleCoins === 1 ? '' : 's'} eintauschen.`
            : `Noch ${formatPoints(progress.pointsToNextCoin)} verfügbare Punkte bis zur nächsten Coin (${formatPoints(wallet.pointsPerCoin)} = 1 Coin).`}
        </Text>

        <Pressable
          onPress={() => convert(1)}
          disabled={!canConvert}
          style={({ pressed }) => [styles.primaryButton, !canConvert && styles.buttonDisabled, pressed && canConvert && styles.pressed]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canConvert, busy: converting }}
        >
          {converting
            ? <ActivityIndicator color={COLORS.black} />
            : <Text style={styles.primaryButtonText}>1 Grow Coin eintauschen</Text>}
        </Pressable>
        {convertMessage ? (
          <Text style={[styles.message, convertMessage.kind === 'error' && styles.messageError]}>{convertMessage.text}</Text>
        ) : null}
        {error ? <Text style={styles.muted}>Anzeige evtl. nicht aktuell.</Text> : null}
        {wallet.holdHours > 0 ? (
          <Text style={styles.footnote}>Neue Punkte sind nach {wallet.holdHours} Stunden eintauschbar.</Text>
        ) : null}
      </View>

      {wallet.rules.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.title}>So verdienst du Grow Points</Text>
          {wallet.rules.map((rule) => (
            <View key={rule.action} style={styles.ruleRow}>
              <View style={styles.ruleText}>
                <Text style={styles.ruleLabel}>{rule.label}</Text>
                {rule.description ? <Text style={styles.ruleDescription}>{rule.description}</Text> : null}
              </View>
              <View style={styles.ruleSide}>
                <Text style={styles.rulePoints}>+{formatPoints(rule.points)}</Text>
                <Text style={styles.ruleLimit}>{formatRuleLimit(rule)}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { width: '100%', paddingHorizontal: s(16), gap: sv(12), marginBottom: sv(16) },
  card: {
    backgroundColor: COLORS.toolsCard,
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: COLORS.goldBorderLight,
    padding: s(16),
    gap: sv(8),
  },
  center: { alignItems: 'center', justifyContent: 'center', minHeight: sv(120), marginHorizontal: s(16), marginBottom: sv(16) },
  balanceRow: { flexDirection: 'row', alignItems: 'center' },
  balanceItem: { flex: 1, alignItems: 'center' },
  balanceValueRow: { flexDirection: 'row', alignItems: 'center', gap: s(6) },
  balanceValue: { color: COLORS.gold, fontSize: sf(26), fontWeight: '800' },
  balanceLabel: { color: COLORS.toolsTextMuted, fontSize: sf(12), marginTop: sv(2) },
  divider: { width: 1, alignSelf: 'stretch', backgroundColor: COLORS.toolsCardBorder },
  icon: { width: s(22), height: s(22) },
  detail: { color: COLORS.toolsText, fontSize: sf(13), textAlign: 'center' },
  progressTrack: { height: sv(8), borderRadius: s(4), backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: COLORS.gold },
  muted: { color: COLORS.toolsTextMuted, fontSize: sf(12), lineHeight: sf(17), textAlign: 'center' },
  footnote: { color: COLORS.toolsTextMuted, fontSize: sf(11), textAlign: 'center' },
  primaryButton: {
    marginTop: sv(4),
    height: sv(44),
    borderRadius: s(22),
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: COLORS.black, fontSize: sf(15), fontWeight: '700' },
  buttonDisabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
  secondaryButton: { marginTop: sv(10), paddingHorizontal: s(16), paddingVertical: sv(8), borderRadius: s(16), borderWidth: 1, borderColor: COLORS.goldBorderLight },
  secondaryButtonText: { color: COLORS.toolsText, fontSize: sf(13) },
  message: { color: COLORS.gold, fontSize: sf(13), textAlign: 'center' },
  messageError: { color: COLORS.error },
  title: { color: COLORS.toolsText, fontSize: sf(16), fontWeight: '700', marginBottom: sv(4) },
  ruleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: sv(6), borderTopWidth: 1, borderTopColor: COLORS.toolsCardBorder, gap: s(10) },
  ruleText: { flex: 1 },
  ruleLabel: { color: COLORS.toolsText, fontSize: sf(14), fontWeight: '600' },
  ruleDescription: { color: COLORS.toolsTextMuted, fontSize: sf(12), marginTop: sv(2) },
  ruleSide: { alignItems: 'flex-end' },
  rulePoints: { color: COLORS.gold, fontSize: sf(15), fontWeight: '700' },
  ruleLimit: { color: COLORS.toolsTextMuted, fontSize: sf(11) },
});
