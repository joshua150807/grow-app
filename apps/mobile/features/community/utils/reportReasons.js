export const REPORT_REASONS = [
  { key: 'harassment', label: 'Beleidigung oder Mobbing' },
  { key: 'hate', label: 'Hass oder Diskriminierung' },
  { key: 'sexual', label: 'Sexuelle Inhalte' },
  { key: 'violence', label: 'Gewalt oder Drohung' },
  { key: 'self_harm', label: 'Selbstverletzung' },
  { key: 'spam', label: 'Spam oder Betrug' },
  { key: 'other', label: 'Etwas anderes' },
];

const LABELS = Object.fromEntries(REPORT_REASONS.map((reason) => [reason.key, reason.label]));

export function getReportReasonLabel(key) {
  return LABELS[key] ?? 'Unbekannt';
}

export const REPORT_TARGET_LABELS = {
  user: 'Profil',
  message: 'Nachricht',
  conversation: 'Chat',
  post: 'Beitrag',
  comment: 'Kommentar',
  story: 'Story',
  note: 'Notiz',
  challenge: 'Challenge',
};

export function getReportTitle(targetType) {
  switch (targetType) {
    case 'message':
      return 'Nachricht melden';
    case 'conversation':
      return 'Gruppe melden';
    case 'post':
      return 'Beitrag melden';
    case 'comment':
      return 'Kommentar melden';
    case 'story':
      return 'Story melden';
    case 'note':
      return 'Notiz melden';
    case 'challenge':
      return 'Challenge melden';
    default:
      return 'Profil melden';
  }
}

export const REPORT_THANKS = 'Danke für deine Meldung. Unser Team prüft sie innerhalb von 24 Stunden.';
