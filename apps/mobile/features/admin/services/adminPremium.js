import { requestApiV1 } from '../../../services/apiClient';

// Admin/CEO: Premium for testers, the team and the App Review demo account. Store subscriptions
// are never changed here (the backend refuses with ENTITLEMENT_CONFLICT / ENTITLEMENT_NOT_FOUND).
export const ADMIN_PREMIUM_NOTE = 'Freigabe in der Admin-App (Tester, Team oder App Review)';
export const ADMIN_PREMIUM_REVOKE_NOTE = 'Entzogen in der Admin-App';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function premiumPath(userId) {
  if (typeof userId !== 'string' || !UUID_RE.test(userId)) {
    const error = new Error('Invalid user id.');
    error.code = 'VALIDATION_ERROR';
    throw error;
  }
  return `/v1/admin/users/${userId}/premium`;
}

export function normalizeAdminPremium(payload) {
  const premium = payload?.premium ?? {};
  return {
    active: premium.active === true,
    source: typeof premium.source === 'string' ? premium.source : null,
    expiresAt: typeof premium.expiresAt === 'string' ? premium.expiresAt : null,
    willRenew: premium.willRenew === true,
  };
}

export function describeAdminPremium(status) {
  if (!status?.active) return 'Kein Premium';
  const until = status.expiresAt
    ? `bis ${new Date(status.expiresAt).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
    : 'unbegrenzt';
  return status.source === 'admin_grant' ? `Premium (freigeschaltet, ${until})` : `Premium-Abo im Store (${until})`;
}

export function adminPremiumErrorMessage(error) {
  switch (error?.code) {
    case 'ENTITLEMENT_CONFLICT': return 'Der Nutzer hat bereits ein Abo im Store. Das bleibt unverändert.';
    case 'ENTITLEMENT_NOT_FOUND': return 'Es gibt keine Freischaltung, die entzogen werden kann. Store-Abos enden im Store.';
    case 'USER_NOT_FOUND': return 'Nutzer nicht gefunden.';
    case 'FORBIDDEN': return 'Nur Admins und CEO dürfen Premium freischalten.';
    case 'API_NETWORK_ERROR': return 'Keine Verbindung. Bitte versuche es erneut.';
    default: return 'Das hat nicht geklappt. Bitte versuche es erneut.';
  }
}

export function loadAdminPremium(userId, { request = requestApiV1 } = {}) {
  return request(premiumPath(userId), {}, normalizeAdminPremium);
}

/** days: 30 for a test period, undefined for unlimited (team, App Review). */
export function grantAdminPremium(userId, { days, request = requestApiV1 } = {}) {
  const body = { note: ADMIN_PREMIUM_NOTE, ...(days ? { days } : {}) };
  return request(premiumPath(userId), { method: 'POST', body }, normalizeAdminPremium);
}

export function revokeAdminPremium(userId, { request = requestApiV1 } = {}) {
  return request(premiumPath(userId), { method: 'DELETE', body: { note: ADMIN_PREMIUM_REVOKE_NOTE } }, normalizeAdminPremium);
}
