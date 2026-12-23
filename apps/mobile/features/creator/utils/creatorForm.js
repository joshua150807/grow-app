// Pure helpers for the creator screens (tested in creator.test.cjs).

export const APPLICATION_LIMITS = Object.freeze({
  motivationMin: 20,
  motivationMax: 1000,
  experienceMax: 1000,
  contentFocusMax: 300,
  links: 5,
  linkMax: 500,
});

export const VIDEO_LIMITS = Object.freeze({ titleMax: 80, descriptionMax: 500 });

/** German error per field, or an empty object when the application can be sent. */
export function validateApplication({ motivation = '', experience = '', contentFocus = '', links = [], confirmedAdult = false, acceptedTerms = false } = {}) {
  const errors = {};
  const motivationLength = motivation.trim().length;
  if (motivationLength < APPLICATION_LIMITS.motivationMin) {
    errors.motivation = `Bitte schreib mindestens ${APPLICATION_LIMITS.motivationMin} Zeichen.`;
  } else if (motivationLength > APPLICATION_LIMITS.motivationMax) {
    errors.motivation = `Höchstens ${APPLICATION_LIMITS.motivationMax} Zeichen.`;
  }
  if (experience.trim().length > APPLICATION_LIMITS.experienceMax) errors.experience = `Höchstens ${APPLICATION_LIMITS.experienceMax} Zeichen.`;
  if (contentFocus.trim().length > APPLICATION_LIMITS.contentFocusMax) errors.contentFocus = `Höchstens ${APPLICATION_LIMITS.contentFocusMax} Zeichen.`;
  const filled = links.map((link) => link.trim()).filter(Boolean);
  if (filled.length > APPLICATION_LIMITS.links) {
    errors.links = `Höchstens ${APPLICATION_LIMITS.links} Links.`;
  } else if (filled.some((link) => !isHttpsUrl(link))) {
    errors.links = 'Links müssen mit https:// beginnen.';
  }
  if (!confirmedAdult) errors.confirmedAdult = 'Creator müssen mindestens 18 Jahre alt sein.';
  if (!acceptedTerms) errors.acceptedTerms = 'Bitte stimme den Creator-Regeln zu.';
  return errors;
}

export function isHttpsUrl(value) {
  if (typeof value !== 'string' || value.length > APPLICATION_LIMITS.linkMax) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && Boolean(url.hostname) && url.hostname.includes('.');
  } catch {
    return false;
  }
}

export function validateVideoDraft({ title = '', description = '', hasVideo = false } = {}) {
  const errors = {};
  if (!hasVideo) errors.video = 'Bitte wähle ein Video aus.';
  const titleLength = title.trim().length;
  if (titleLength === 0) errors.title = 'Bitte gib einen Titel ein.';
  else if (titleLength > VIDEO_LIMITS.titleMax) errors.title = `Höchstens ${VIDEO_LIMITS.titleMax} Zeichen.`;
  if (description.trim().length > VIDEO_LIMITS.descriptionMax) errors.description = `Höchstens ${VIDEO_LIMITS.descriptionMax} Zeichen.`;
  return errors;
}

const VIDEO_STATUS = {
  pending: { label: 'In Prüfung', tone: 'pending' },
  needs_review: { label: 'In Prüfung', tone: 'pending' },
  approved: { label: 'Live im Feed', tone: 'live' },
  rejected: { label: 'Nicht freigegeben', tone: 'rejected' },
  withdrawn: { label: 'Zurückgezogen', tone: 'muted' },
};

export function videoStatusInfo(status) {
  return VIDEO_STATUS[status] ?? VIDEO_STATUS.pending;
}

export function formatDuration(ms) {
  const total = Math.round(Number(ms) / 1000);
  if (!Number.isFinite(total) || total <= 0) return '';
  const minutes = Math.floor(total / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Upload steps from uploadVideo plus the final submit, as one 0..1 value for the bar. */
export function uploadProgress(step, fraction = 0) {
  const f = Math.min(1, Math.max(0, Number(fraction) || 0));
  if (step === 'poster') return 0.03;
  if (step === 'video') return 0.05 + f * 0.85;
  if (step === 'check') return 0.92;
  if (step === 'submit') return 0.97;
  if (step === 'done') return 1;
  return 0;
}

export function uploadStepLabel(step) {
  if (step === 'poster') return 'Vorschaubild wird erstellt …';
  if (step === 'video') return 'Video wird hochgeladen …';
  if (step === 'check') return 'Video wird geprüft …';
  if (step === 'submit') return 'Wird eingereicht …';
  if (step === 'done') return 'Eingereicht';
  return '';
}
