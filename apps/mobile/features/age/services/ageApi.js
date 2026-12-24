import { requestApiV1 } from '../../../services/apiClient';

// Age at registration, modelled on Instagram: Grow is 13+, 13-17 get a teen account with
// protective settings (locked under 16), the KI Mentor starts at 16. The backend stores the birth
// date once; the creator system and ad settings can rely on GET /v1/me/age.
export const MINIMUM_USER_AGE = 13;
export const TEEN_UNLOCK_AGE = 16;
export const MENTOR_MINIMUM_AGE = 16;

export function isAgeDeclarationEnabled() {
  return process.env.EXPO_PUBLIC_AGE_DECLARATION_ENABLED === 'true';
}

/** Adds the dots while typing: "2405" -> "24.05", "24052009" -> "24.05.2009". */
export function formatBirthDateInput(text) {
  const digits = String(text ?? '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
}

/** "TT.MM.JJJJ" -> "JJJJ-MM-TT", or null for anything that is not a real date. */
export function parseBirthDateInput(text) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(text ?? '').trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function ageFromBirthDate(isoDate, today = new Date()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate ?? ''));
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  let age = today.getFullYear() - year;
  const beforeBirthday = today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

/** null = fine, otherwise a German message for the form. */
export function validateBirthDateInput(text, today = new Date()) {
  if (!String(text ?? '').trim()) return 'Bitte gib dein Geburtsdatum ein.';
  const iso = parseBirthDateInput(text);
  if (!iso) return 'Bitte gib dein Geburtsdatum als TT.MM.JJJJ ein.';
  const age = ageFromBirthDate(iso, today);
  if (age === null || age < 0 || age > 120) return 'Bitte prüfe dein Geburtsdatum.';
  if (age < MINIMUM_USER_AGE) return `Grow ist ab ${MINIMUM_USER_AGE} Jahren. Du kannst dich leider noch nicht registrieren.`;
  return null;
}

export function normalizeAgeStatus(payload) {
  const age = payload?.age ?? {};
  return {
    declared: age.declared === true,
    age: Number.isInteger(age.age) ? age.age : null,
    meetsMinimumAge: age.meetsMinimumAge === true,
    isAdult: age.isAdult === true,
    isTeen: age.isTeen === true,
    teenProtectionLocked: age.teenProtectionLocked === true,
  };
}

export function loadAgeStatus({ request = requestApiV1 } = {}) {
  return request('/v1/me/age', {}, normalizeAgeStatus);
}

export function declareBirthDate(isoDate, { source = 'prompt', request = requestApiV1 } = {}) {
  return request('/v1/me/age', { method: 'PUT', body: { birthDate: isoDate, source } }, normalizeAgeStatus);
}

export function ageErrorMessage(error) {
  switch (error?.code) {
    case 'AGE_BELOW_MINIMUM': return `Grow ist ab ${MINIMUM_USER_AGE} Jahren.`;
    case 'AGE_INVALID':
    case 'VALIDATION_ERROR': return 'Bitte prüfe dein Geburtsdatum.';
    case 'API_NETWORK_ERROR': return 'Keine Verbindung. Bitte versuche es erneut.';
    default: return 'Das hat nicht geklappt. Bitte versuche es erneut.';
  }
}
