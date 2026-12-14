import { SHOWCASE_LIMITS } from '../services/profileExtrasApi';

/** Form state of the profile cards editor (pure, so it can be tested without React Native). */

let nextKey = 0;
const key = () => `draft-${(nextKey += 1)}`;

export function emptyEntry() {
  return { key: key(), title: '', comment: '' };
}

export function emptyRecommendation() {
  return { key: key(), type: 'book', title: '', comment: '', link: '' };
}

export function toDraft(showcase) {
  return {
    goal: showcase?.goal ? { key: key(), title: showcase.goal.title, comment: showcase.goal.comment ?? '' } : null,
    achievements: (showcase?.achievements ?? []).map((item) => ({ key: key(), title: item.title, comment: item.comment ?? '' })),
    recommendations: (showcase?.recommendations ?? []).map((item) => ({
      key: key(),
      type: item.type,
      title: item.title,
      comment: item.comment ?? '',
      link: item.link ?? '',
    })),
  };
}

/** Same rule as the server: https only, a real host name, no credentials, no IP address. */
export function isAllowedLink(value) {
  const text = String(value ?? '').trim();
  if (!text) return true;
  if (text.length > SHOWCASE_LIMITS.link || !text.startsWith('https://')) return false;
  const match = /^https:\/\/([^/?#]+)/.exec(text);
  if (!match || match[1].includes('@')) return false;
  const host = match[1].replace(/:\d+$/, '').toLowerCase();
  if (!host.includes('.') || host.endsWith('.')) return false;
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) return false;
  return /^[a-z0-9.-]+$/.test(host);
}

/** Adds https:// when someone types "youtube.com/…". */
export function normalizeLinkInput(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text.replace(/^http:\/\//i, 'https://').replace(/^HTTPS:\/\//, 'https://');
  return `https://${text}`;
}

const trimmed = (value) => String(value ?? '').trim();

/**
 * Error messages by field path (e.g. "achievements.1.title"). Entries whose title and comment are
 * both empty count as removed and are not checked.
 */
export function validateDraft(draft) {
  const errors = {};
  const checkEntry = (path, entry, titleMax) => {
    const title = trimmed(entry.title);
    if (!title) errors[`${path}.title`] = 'Bitte gib einen Titel ein.';
    else if (title.length > titleMax) errors[`${path}.title`] = `Höchstens ${titleMax} Zeichen.`;
    if (trimmed(entry.comment).length > SHOWCASE_LIMITS.comment) errors[`${path}.comment`] = `Höchstens ${SHOWCASE_LIMITS.comment} Zeichen.`;
  };
  if (draft.goal && !isBlank(draft.goal)) checkEntry('goal', draft.goal, SHOWCASE_LIMITS.title);
  draft.achievements.forEach((item, index) => {
    if (!isBlank(item)) checkEntry(`achievements.${index}`, item, SHOWCASE_LIMITS.title);
  });
  draft.recommendations.forEach((item, index) => {
    if (isBlank(item)) return;
    checkEntry(`recommendations.${index}`, item, SHOWCASE_LIMITS.recommendationTitle);
    if (!isAllowedLink(item.link)) errors[`recommendations.${index}.link`] = 'Bitte gib einen https-Link an.';
  });
  return errors;
}

function isBlank(entry) {
  return !trimmed(entry.title) && !trimmed(entry.comment) && !trimmed(entry.link);
}

/** What saveMyShowcase sends; blank entries are dropped. */
export function draftToShowcase(draft) {
  const goal = draft.goal && !isBlank(draft.goal)
    ? { title: trimmed(draft.goal.title), comment: trimmed(draft.goal.comment) }
    : null;
  return {
    goal,
    achievements: draft.achievements
      .filter((item) => !isBlank(item))
      .slice(0, SHOWCASE_LIMITS.achievements)
      .map((item) => ({ title: trimmed(item.title), comment: trimmed(item.comment) })),
    recommendations: draft.recommendations
      .filter((item) => !isBlank(item))
      .slice(0, SHOWCASE_LIMITS.recommendations)
      .map((item) => ({
        type: item.type,
        title: trimmed(item.title),
        comment: trimmed(item.comment),
        link: trimmed(item.link) || null,
      })),
  };
}

export function moveItem(list, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function getShowcaseSaveErrorMessage(error) {
  switch (error?.code) {
    case 'SHOWCASE_NOT_ALLOWED':
      return 'Ein Text enthält Wörter, die nicht erlaubt sind. Bitte formuliere ihn anders.';
    case 'VALIDATION_ERROR':
    case 'BAD_REQUEST':
      return 'Bitte prüfe deine Eingaben.';
    case 'UNAUTHORIZED':
      return 'Deine Sitzung ist nicht mehr gültig. Bitte melde dich erneut an.';
    case 'API_NETWORK_ERROR':
      return 'Verbindung zum Server fehlgeschlagen.';
    default:
      return 'Speichern hat nicht geklappt. Bitte versuch es erneut.';
  }
}
