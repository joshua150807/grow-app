// Reine Anzeige-Logik für das Grow Wallet (ohne React/Netzwerk, damit sie testbar bleibt).

export function formatPoints(value) {
  const number = Math.max(0, Math.trunc(Number(value) || 0));
  return number.toLocaleString('de-DE');
}

/** Fortschritt zur nächsten Coin, gemessen an den bereits eintauschbaren (verfügbaren) Punkten. */
export function getCoinProgress(wallet) {
  const perCoin = Math.max(1, Math.trunc(Number(wallet?.pointsPerCoin) || 1000));
  const available = Math.max(0, Math.trunc(Number(wallet?.availablePoints) || 0));
  const convertible = Math.floor(available / perCoin);
  const remainder = available - convertible * perCoin;
  return {
    convertibleCoins: convertible,
    ratio: convertible > 0 ? 1 : remainder / perCoin,
    pointsToNextCoin: convertible > 0 ? 0 : perCoin - remainder,
  };
}

export function formatRuleLimit(rule) {
  if (!rule) return '';
  if (rule.dailyPointsLimit === null || rule.dailyPointsLimit === undefined) return 'einmalig je Bereich';
  return `heute ${formatPoints(rule.todayPoints)} / ${formatPoints(rule.dailyPointsLimit)}`;
}

export function getConvertErrorMessage(error) {
  switch (error?.code) {
    case 'INSUFFICIENT_GROW_POINTS':
      return 'Noch nicht genug verfügbare Grow Points. Neue Punkte sind nach 48 Stunden eintauschbar.';
    case 'GROW_POINTS_DISABLED':
      return 'Das Eintauschen ist gerade pausiert. Bitte versuche es später erneut.';
    case 'RATE_LIMITED':
      return 'Zu viele Versuche. Bitte warte einen Moment.';
    default:
      return 'Eintauschen hat nicht geklappt. Bitte versuche es später erneut.';
  }
}
