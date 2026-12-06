// Single source for the public support address (settings, report confirmation, privacy policy).
// Keep it identical to the support e-mail in App Store Connect.
export const SUPPORT_EMAIL = 'joingrowapp@gmail.com';

export function buildSupportMailto(subject = 'Grow Support') {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}
