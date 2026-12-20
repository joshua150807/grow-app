// Shared by the consent gate and the read-only guidelines screen, so users always see the exact
// text they agreed to. Changing the meaning of a rule means raising COMMUNITY_TERMS_VERSION in
// the API (modules/community/socialSchemas.ts) and the app (services/communityApi.js) together.
export const COMMUNITY_GUIDELINES_INTRO =
  'Grow ist ein Ort, an dem wir uns gegenseitig pushen. Dafür gelten diese Regeln.';

export const COMMUNITY_RULES = [
  'Sei respektvoll. Beleidigungen, Mobbing, Hass und Drohungen sind verboten.',
  'Keine sexuellen, gewaltverherrlichenden oder illegalen Inhalte.',
  'Kein Spam, keine Werbung und keine Fake-Profile.',
  'Teile keine privaten Daten anderer Personen.',
  'Du kannst Personen jederzeit blockieren und Inhalte melden. Wir prüfen Meldungen und sperren Accounts, die gegen die Regeln verstoßen.',
];

// Explains how the rules above apply to posts and stories; no new rule, so the terms version stays.
export const COMMUNITY_CONTENT_NOTE =
  'Die Regeln gelten für alles, was du teilst: Nachrichten, Beiträge, Stories, Kommentare und Videos. '
  + 'Fotos und Texte werden vor der Veröffentlichung automatisch geprüft, Videos zusätzlich von unserem Team. '
  + 'Teile nur Inhalte, an denen du die Rechte hast, und zeige andere Personen nur mit deren Einverständnis.';

export const COMMUNITY_ZERO_TOLERANCE =
  'Null Toleranz: Inhalte oder Personen, die gegen diese Regeln verstoßen, werden entfernt.';
