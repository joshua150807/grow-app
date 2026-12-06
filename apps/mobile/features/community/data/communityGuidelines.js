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

export const COMMUNITY_ZERO_TOLERANCE =
  'Null Toleranz: Inhalte oder Personen, die gegen diese Regeln verstoßen, werden entfernt.';
