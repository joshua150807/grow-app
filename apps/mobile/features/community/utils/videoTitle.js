// Video titles in the database often carry an internal number ("Video 12", "#12", "12 – Fokus").
// The feed shows no title at all; chat and the shared-video screen show a cleaned title without
// that number, or nothing when only the number/generic word is left.
const PREFIXED_NUMBER = String.raw`(?:(?:video|clip|nr\.?|no\.?|nummer)\s*#?\s*\d+|#\s*\d+)`;
const SEPARATORS = String.raw`[\s\-–—_:.|/()\[\]]*`;
// A bare leading number only counts as an internal number when a separator follows ("12 – Fokus"),
// so titles like "5 Regeln für mehr Fokus" stay intact.
const LEADING = new RegExp(String.raw`^${SEPARATORS}(?:${PREFIXED_NUMBER}${SEPARATORS}|\d+(?:\s*[\-–—_:.|/)\]]+\s*|$))`, 'i');
const TRAILING = new RegExp(String.raw`${SEPARATORS}(?:${PREFIXED_NUMBER}|\(\s*\d+\s*\)|\d+)${SEPARATORS}$`, 'i');
const GENERIC = /^(?:video|clip|nr\.?|no\.?|nummer)?$/i;

export function getVideoDisplayTitle(title) {
  if (typeof title !== 'string') return null;
  let clean = title.trim();
  let previous;
  do {
    previous = clean;
    clean = clean.replace(LEADING, '').replace(TRAILING, '').trim();
  } while (clean !== previous);
  if (!clean || GENERIC.test(clean)) return null;
  return clean;
}
