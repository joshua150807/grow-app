import { Platform } from 'react-native';

// Texte und Regeln der Paywall (Monetarisierung M4). Reine Funktionen, damit sie ohne React
// testbar sind.

// Der KI-Mentor gehört zu Grow Premium (Ticket M5). Die Paywall wirbt nur damit, wenn er in
// diesem Build auch eingeschaltet ist: Apple lehnt Abos ab, die Funktionen versprechen, die es
// nicht gibt. Gleicher Schalter wie in features/mentor/services/mentorApi.js.
export const MENTOR_IN_PREMIUM = process.env.EXPO_PUBLIC_MENTOR_API_ENABLED === 'true';

export const APPLE_STANDARD_EULA_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
export const GOOGLE_PLAY_TERMS_URL = 'https://play.google.com/about/play-terms/';

/** Grow's own terms (AGB), set once published (EXPO_PUBLIC_TERMS_URL). null hides the links. */
export function growTermsUrl(rawValue = process.env.EXPO_PUBLIC_TERMS_URL) {
  const value = typeof rawValue === 'string' ? rawValue.trim() : '';
  return /^https:\/\/[^\s]+$/.test(value) ? value : null;
}

export function termsUrlFor(platform = Platform.OS) {
  return platform === 'ios' ? APPLE_STANDARD_EULA_URL : GOOGLE_PLAY_TERMS_URL;
}

export function premiumBenefits({ mentorAvailable = MENTOR_IN_PREMIUM } = {}) {
  const benefits = [
    { id: 'no-ads', icon: 'eye-off-outline', title: 'Keine Werbung im Feed', text: 'Keine Anzeigen und keine Sponsor-Seeds zwischen deinen Seeds.' },
  ];
  if (mentorAvailable) {
    benefits.push({ id: 'mentor', icon: 'chatbubbles-outline', title: 'KI-Mentor', text: 'Dein persönlicher Mentor für Fragen zu Training, Fokus und Zielen.' });
  }
  benefits.push({ id: 'support', icon: 'heart-outline', title: 'Du unterstützt Grow', text: 'Damit Grow unabhängig bleibt und weiter wächst.' });
  return benefits;
}

const UNIT_LABELS = {
  DAY: ['Tag', 'Tage'],
  WEEK: ['Woche', 'Wochen'],
  MONTH: ['Monat', 'Monate'],
  YEAR: ['Jahr', 'Jahre'],
};

/** "7 Tage gratis testen" from a package's free trial, or null. */
export function trialLabel(freeTrial) {
  if (!freeTrial?.periodUnit || !freeTrial.periodCount) return null;
  const labels = UNIT_LABELS[String(freeTrial.periodUnit).toUpperCase()];
  if (!labels) return null;
  const count = freeTrial.periodCount;
  return `${count} ${count === 1 ? labels[0] : labels[1]} gratis testen`;
}

/** Price line for a package: "99,99 € / Jahr (8,33 € / Monat)". */
export function priceLine(pkg) {
  if (!pkg?.priceString) return '';
  if (pkg.type === 'ANNUAL') {
    return pkg.pricePerMonthString
      ? `${pkg.priceString} / Jahr (${pkg.pricePerMonthString} / Monat)`
      : `${pkg.priceString} / Jahr`;
  }
  if (pkg.type === 'MONTHLY') return `${pkg.priceString} / Monat`;
  return pkg.priceString;
}

/** Legally required renewal note below the purchase button (Apple 3.1.2, § 312k BGB context). */
export function renewalNote(pkg, platform = Platform.OS) {
  const store = platform === 'ios' ? 'deinem Apple-Account' : 'deinem Google-Play-Konto';
  const trial = trialLabel(pkg?.freeTrial);
  const trialPart = trial
    ? 'Nach der Testphase wird das Abo kostenpflichtig, wenn du es nicht mindestens 24 Stunden vorher kündigst. '
    : '';
  return `${trialPart}Das Abo verlängert sich automatisch zum angezeigten Preis und wird über ${store} abgerechnet, `
    + 'wenn du es nicht mindestens 24 Stunden vor Ablauf kündigst. Kündigen kannst du jederzeit in den '
    + 'Abo-Einstellungen deines Stores.';
}

/** Status line for people who already have Premium. */
export function activeStatusLine(premium, now = new Date()) {
  if (!premium?.active) return null;
  if (premium.source === 'admin_grant' && !premium.expiresAt) return 'Premium ist für dich freigeschaltet.';
  const expires = premium.expiresAt ? new Date(premium.expiresAt) : null;
  const date = expires && !Number.isNaN(expires.getTime())
    ? expires.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : null;
  if (premium.billingIssue) return 'Es gibt ein Problem mit deiner Zahlung. Bitte prüfe deine Zahlungsart im Store.';
  if (premium.periodType === 'trial') {
    return date ? `Testphase aktiv bis ${date}.` : 'Testphase aktiv.';
  }
  if (!date) return 'Premium ist aktiv.';
  if (expires < now) return 'Premium ist aktiv.';
  return premium.willRenew ? `Premium ist aktiv und verlängert sich am ${date}.` : `Premium ist aktiv bis ${date} (gekündigt).`;
}
