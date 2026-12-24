/** Pure helpers for the story viewer and editor (S10, S12). */
import { toApiDrawing } from './drawing';

export const IMAGE_STORY_MS = 5000;
export const MAX_STORY_MS = 30_000;
export const MAX_STORY_OVERLAYS = 20;
// S17b: sticker limits (the API checks the same).
export const MAX_STORY_MENTIONS = 10;
export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 5;
export const MAX_POLL_QUESTION = 80;
export const MAX_POLL_OPTION = 25;
export const MAX_QUESTION_PROMPT = 80;
export const MAX_ANSWER_LENGTH = 200;
export const TEXT_ALIGNS = ['center', 'left', 'right'];
export const MAX_OVERLAY_TEXT = 150;
export const MAX_REPLY_LENGTH = 500;
export const MAX_HIGHLIGHT_TITLE = 30;
// S22b: caption and the new stickers (the API checks the same).
export const MAX_STORY_CAPTION = 300;
export const MAX_STORY_HASHTAGS = 10;
export const MAX_HASHTAG_LENGTH = 30;
export const MAX_COUNTDOWN_TITLE = 40;
export const MAX_COUNTDOWN_DAYS = 365;
export const MAX_LINK_LABEL = 30;
export const MAX_LINK_URL = 500;
export const MAX_LOCATION_NAME = 60;
export const MIN_QUIZ_OPTIONS = 2;
export const MAX_QUIZ_OPTIONS = 4;
export const MAX_SLIDER_QUESTION = 80;
export const SLIDER_EMOJIS = ['😍', '🔥', '💪', '😂', '😮', '🥵', '💯', '❤️'];
const MUSIC_STYLE_SET = new Set(['card', 'pill', 'icon', 'hidden']);
const ONE_OF = { caption: 'Bildunterschrift', countdown: 'Countdown', link: 'Link', location: 'Standort', quiz: 'Quiz', slider: 'Emoji-Regler', music: 'Musik' };

export const TEXT_COLORS = ['#FFFFFF', '#111111', '#E7C98A', '#FF5A5F', '#FF9F43', '#FFD93D', '#7CD992', '#4FC3F7', '#3D5AFE', '#B388FF', '#FF6FB5', '#8D6E63'];
export const TEXT_FONTS = ['classic', 'bold', 'serif', 'mono', 'script', 'marker', 'typewriter', 'condensed', 'elegant', 'neon'];
/** S22g: text animations (the API checks the same list); 'none' is never sent. */
export const TEXT_ANIMATIONS = ['none', 'typewriter', 'pop', 'fade', 'pulse', 'wobble', 'float'];
/**
 * S22g: photo stickers. On photo stories they are drawn into the story picture on share; on video
 * stories (and builds that cannot render) each is uploaded and sent as a layer with its upload id.
 */
export const MAX_PHOTO_STICKERS = 5;
export const PHOTO_SHAPES = ['rounded', 'circle', 'frame', 'heart'];
/** S22h: shape layers (the API checks the same list); heart, star and arrow need react-native-svg. */
export const STORY_SHAPES = ['square', 'circle', 'heart', 'star', 'arrow', 'line'];
export const SVG_SHAPES = ['heart', 'star', 'arrow'];
export const SHAPE_STYLES = ['fill', 'outline'];
export const TEXT_BACKGROUNDS = ['none', 'solid', 'soft'];
export const STORY_EMOJIS = [
  '🔥', '💪', '🏋️', '🏃', '🧘', '🥗', '💧', '😴', '✅', '🎯', '🙌', '❤️', '😂', '😮', '👏', '⭐',
  '😍', '🥳', '😎', '🤩', '🥹', '😅', '🤔', '😤', '🙏', '💯', '⚡', '🚀', '🌱', '🌞', '🌙', '🏆',
  '🥇', '📈', '🧠', '💡', '📚', '☕', '🍎', '🥑', '🚴', '🏊', '⚽', '🎵', '📍', '🎉', '💚', '👀',
];
/** S22f: German search words for the sticker tray search (emoji → words). */
export const EMOJI_KEYWORDS = {
  '🔥': 'feuer heiß fire', '💪': 'stark muskel kraft', '🏋️': 'gym hantel training gewichte', '🏃': 'laufen joggen rennen',
  '🧘': 'yoga meditation ruhe', '🥗': 'salat essen gesund', '💧': 'wasser trinken', '😴': 'schlaf müde', '✅': 'erledigt haken done',
  '🎯': 'ziel fokus', '🙌': 'hände jubel yeah', '❤️': 'herz liebe rot', '😂': 'lachen lustig', '😮': 'wow staunen', '👏': 'klatschen applaus',
  '⭐': 'stern', '😍': 'verliebt herzaugen', '🥳': 'party feiern', '😎': 'cool sonnenbrille', '🤩': 'begeistert stern', '🥹': 'gerührt rührend',
  '😅': 'puh schweiß', '🤔': 'denken hmm', '😤': 'entschlossen wütend', '🙏': 'danke bitte beten', '💯': 'hundert perfekt', '⚡': 'blitz energie',
  '🚀': 'rakete start', '🌱': 'wachsen pflanze grow', '🌞': 'sonne morgen', '🌙': 'mond nacht', '🏆': 'pokal sieg gewinnen',
  '🥇': 'gold medaille erster', '📈': 'fortschritt wachstum chart', '🧠': 'gehirn kopf lernen', '💡': 'idee licht', '📚': 'bücher lesen lernen',
  '☕': 'kaffee', '🍎': 'apfel obst', '🥑': 'avocado', '🚴': 'fahrrad rad', '🏊': 'schwimmen', '⚽': 'fußball sport', '🎵': 'musik note',
  '📍': 'ort pin standort', '🎉': 'party konfetti feiern', '💚': 'herz grün', '👀': 'augen schauen',
};

/** Sticker types and emojis matching a search (labels and words, case-insensitive). */
export function searchStickers(query, tiles, emojis = STORY_EMOJIS) {
  const term = `${query ?? ''}`.trim().toLowerCase();
  if (!term) return { tiles, emojis };
  return {
    tiles: tiles.filter((tile) => `${tile.label} ${tile.keywords ?? ''}`.toLowerCase().includes(term)),
    emojis: emojis.filter((emoji) => emoji === term || (EMOJI_KEYWORDS[emoji] ?? '').includes(term)),
  };
}

/** Text size in the editor (overlay scale). */
export const MIN_TEXT_SCALE = 0.6;
export const MAX_TEXT_SCALE = 2.6;
/** How close (in box units) a dragged layer must come to the centre lines to snap onto them. */
export const SNAP_DISTANCE = 0.02;
/** Layers dropped on the bin (bottom centre of the story) are removed. */
export const BIN_ZONE_Y = 0.92;
export const BIN_ZONE_X = 0.2;

/** How long a story stays on screen: images 5 s (S17c: with music the clip length), videos their length (capped). */
export function storyDurationMs(story) {
  if (story?.media?.kind !== 'video') {
    const music = (story?.overlays ?? []).find((overlay) => overlay?.type === 'music');
    const clip = Number(music?.durationMs);
    if (Number.isFinite(clip) && clip > 0) return Math.min(MAX_STORY_MS, Math.round(clip));
  }
  if (story?.media?.kind === 'video') {
    const seconds = Number(story.media.durationSeconds);
    return Number.isFinite(seconds) && seconds > 0 ? Math.min(MAX_STORY_MS, Math.round(seconds * 1000)) : 15_000;
  }
  return IMAGE_STORY_MS;
}

/** Start at the first unseen story, like other platforms; all seen → the first one. */
export function firstUnseenIndex(stories) {
  if (!Array.isArray(stories) || stories.length === 0) return 0;
  const index = stories.findIndex((story) => !story.isOwn && !story.seenByMe);
  return index >= 0 ? index : 0;
}

/** -1 = before the first story (close or previous user), stories.length = done. */
export function stepIndex(index, direction, length) {
  const next = index + (direction < 0 ? -1 : 1);
  if (next < 0) return -1;
  if (next >= length) return length;
  return next;
}

export function clampUnit(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0.5;
  return Math.min(1, Math.max(0, number));
}

export function clampScale(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 1;
  return Math.min(4, Math.max(0.3, number));
}

export function normalizeRotation(degrees) {
  const number = Number(degrees);
  if (!Number.isFinite(number)) return 0;
  let value = number % 360;
  if (value > 180) value -= 360;
  if (value < -180) value += 360;
  return value;
}

let overlayCounter = 0;
function localId() {
  overlayCounter += 1;
  return `ov-${Date.now().toString(36)}-${overlayCounter}`;
}

/** S17c: id for layers made outside this file (music). */
export function newLayerId() {
  return localId();
}

export function createTextOverlay(text, { color = '#FFFFFF', font = 'classic', background = 'none', align = 'center', scale = 1, animation = 'none' } = {}) {
  const value = `${text ?? ''}`.trim().slice(0, MAX_OVERLAY_TEXT);
  if (!value) return null;
  return {
    id: localId(), type: 'text', text: value, color, font, background, align,
    animation: TEXT_ANIMATIONS.includes(animation) ? animation : 'none',
    x: 0.5, y: 0.42, scale: clampScale(scale), rotation: 0,
  };
}

/** Editor: a value within SNAP_DISTANCE of the centre line snaps onto it. */
export function snapToCenter(value) {
  const number = clampUnit(value);
  return Math.abs(number - 0.5) <= SNAP_DISTANCE + 1e-9 ? 0.5 : number;
}

/** Editor: a drag patch with x/y snapped onto the centre lines; `snapped` says which ones. */
export function snapDrag(patch) {
  if (!patch || (patch.x === undefined && patch.y === undefined)) return { patch, snapped: { x: false, y: false } };
  const next = { ...patch };
  if (patch.x !== undefined) next.x = snapToCenter(patch.x);
  if (patch.y !== undefined) next.y = snapToCenter(patch.y);
  return { patch: next, snapped: { x: next.x === 0.5, y: next.y === 0.5 } };
}

/** Editor: whether a dragged layer is over the bin at the bottom centre. */
export function isOverBin(overlay) {
  if (!overlay) return false;
  return clampUnit(overlay.y) >= BIN_ZONE_Y && Math.abs(clampUnit(overlay.x) - 0.5) <= BIN_ZONE_X;
}

/** Text size slider (0 = bottom, 1 = top) ↔ overlay scale. */
export function sliderToTextScale(position) {
  const value = Math.min(1, Math.max(0, Number(position) || 0));
  return Math.round((MIN_TEXT_SCALE + value * (MAX_TEXT_SCALE - MIN_TEXT_SCALE)) * 100) / 100;
}

export function textScaleToSlider(scale) {
  const value = Number(scale);
  if (!Number.isFinite(value)) return textScaleToSlider(1);
  return Math.min(1, Math.max(0, (value - MIN_TEXT_SCALE) / (MAX_TEXT_SCALE - MIN_TEXT_SCALE)));
}

/** S17b: "07:45" in the author's local time. */
export function timeLabel(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function createTimeOverlay(date = new Date()) {
  return { id: localId(), type: 'time', label: timeLabel(date), style: 'digital', x: 0.5, y: 0.3, scale: 1.2, rotation: 0 };
}

export function createMentionOverlay(user) {
  if (!user?.id || !user?.username) return null;
  return { id: localId(), type: 'mention', userId: user.id, username: user.username, x: 0.5, y: 0.55, scale: 1, rotation: 0 };
}

/** Empty answers are dropped; null with fewer than two. */
export function createPollOverlay(question, options) {
  const clean = (Array.isArray(options) ? options : [])
    .map((option) => `${option ?? ''}`.trim().slice(0, MAX_POLL_OPTION))
    .filter(Boolean)
    .slice(0, MAX_POLL_OPTIONS);
  if (clean.length < MIN_POLL_OPTIONS) return null;
  return { id: localId(), type: 'poll', question: `${question ?? ''}`.trim().slice(0, MAX_POLL_QUESTION), options: clean, x: 0.5, y: 0.6, scale: 1, rotation: 0 };
}

export function createQuestionOverlay(prompt) {
  const value = `${prompt ?? ''}`.trim().slice(0, MAX_QUESTION_PROMPT);
  if (!value) return null;
  return { id: localId(), type: 'question', prompt: value, x: 0.5, y: 0.6, scale: 1, rotation: 0 };
}

/** S22b: "#Beintag" → "Beintag"; null when it is no valid hashtag. */
export function cleanHashtag(value) {
  const tag = `${value ?? ''}`.trim().replace(/^#+/, '').replace(/\s+/g, '_');
  return new RegExp(`^[\\p{L}\\p{N}_]{1,${MAX_HASHTAG_LENGTH}}$`, 'u').test(tag) ? tag : null;
}

export function createHashtagOverlay(value) {
  const tag = cleanHashtag(value);
  return tag ? { id: localId(), type: 'hashtag', tag, x: 0.5, y: 0.5, scale: 1, rotation: 0 } : null;
}

/** S22b: the countdown must end in the future, at most a year ahead. */
export function countdownProblem(endsAt, now = Date.now()) {
  const end = endsAt instanceof Date ? endsAt.getTime() : Date.parse(endsAt);
  if (!Number.isFinite(end) || end <= now + 60_000) return 'Der Countdown muss in der Zukunft enden.';
  if (end > now + MAX_COUNTDOWN_DAYS * 86_400_000) return `Der Countdown kann höchstens ${MAX_COUNTDOWN_DAYS} Tage dauern.`;
  return null;
}

export function createCountdownOverlay(title, endsAt) {
  const value = `${title ?? ''}`.trim().slice(0, MAX_COUNTDOWN_TITLE);
  const date = endsAt instanceof Date ? endsAt : new Date(endsAt);
  if (!value || countdownProblem(date)) return null;
  return { id: localId(), type: 'countdown', title: value, endsAt: date.toISOString(), x: 0.5, y: 0.55, scale: 1, rotation: 0 };
}

/** S22b: what is left of a countdown, split for the sticker; null once it ended. */
export function countdownParts(endsAt, now = Date.now()) {
  const left = Date.parse(endsAt) - now;
  if (!Number.isFinite(left) || left <= 0) return null;
  const minutes = Math.floor(left / 60_000);
  return { days: Math.floor(minutes / 1440), hours: Math.floor((minutes % 1440) / 60), minutes: minutes % 60 };
}

// Mirrors the API check (storyLinks.ts) so people get a clear message before sharing.
const LINK_SHORTENERS = ['bit.ly', 'bitly.com', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly', 'rebrand.ly', 'shorturl.at', 'rb.gy', 'tiny.cc', 'v.gd', 'lnkd.in', 't.ly', 's.id', 'linktr.ee', 'tr.ee', 'grabify.link', 'iplogger.org'];
const LOCAL_SUFFIXES = ['.local', '.localhost', '.internal', '.lan', '.home', '.corp', '.test', '.example', '.invalid', '.onion'];

/** S22b: { url, host } for a link people typed (https added when missing), or { problem }. */
export function checkLink(raw) {
  const value = `${raw ?? ''}`.trim();
  if (!value) return { problem: 'Bitte gib einen Link ein.' };
  if (value.length > MAX_LINK_URL) return { problem: 'Der Link ist zu lang.' };
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  const match = /^https:\/\/([^/?#]+)(.*)$/i.exec(withScheme);
  if (!match) return { problem: withScheme.toLowerCase().startsWith('http:') ? 'Nur sichere Links (https) sind erlaubt.' : 'Das ist kein gültiger Link.' };
  const authority = match[1];
  if (authority.includes('@')) return { problem: 'Links mit Anmeldedaten sind nicht erlaubt.' };
  const [hostPart, port] = authority.split(':');
  if (port && port !== '443') return { problem: 'Links mit Port sind nicht erlaubt.' };
  const host = hostPart.toLowerCase().replace(/\.$/, '');
  if (!/^[a-z0-9.-]+$/i.test(host) && !/^[\p{L}\p{N}.-]+$/u.test(host)) return { problem: 'Das ist kein gültiger Link.' };
  if (!host.includes('.') || LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) return { problem: 'Nur Links zu öffentlichen Websites sind erlaubt.' };
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return { problem: 'Links zu IP-Adressen sind nicht erlaubt.' };
  if (LINK_SHORTENERS.some((domain) => host === domain || host.endsWith(`.${domain}`))) return { problem: 'Kurzlinks sind nicht erlaubt. Bitte nutze den vollständigen Link.' };
  return { url: `https://${host}${port ? `:${port}` : ''}${match[2].split('#')[0]}`, host };
}

/** "www.example.com" → "example.com" (shown on the sticker and before opening). */
export function linkHost(url) {
  const match = /^https:\/\/([^/?#:]+)/i.exec(`${url ?? ''}`);
  return match ? match[1].toLowerCase().replace(/^www\./, '') : '';
}

export function createLinkOverlay(raw, label = '') {
  const check = checkLink(raw);
  if (check.problem) return null;
  return { id: localId(), type: 'link', url: check.url, label: `${label ?? ''}`.trim().slice(0, MAX_LINK_LABEL), x: 0.5, y: 0.62, scale: 1, rotation: 0 };
}

export function createLocationOverlay(name, locality = '') {
  const value = `${name ?? ''}`.trim().slice(0, MAX_LOCATION_NAME);
  if (!value) return null;
  return { id: localId(), type: 'location', name: value, locality: `${locality ?? ''}`.trim().slice(0, MAX_LOCATION_NAME), x: 0.5, y: 0.35, scale: 1, rotation: 0 };
}

/** S22b: 2-4 answers, `correct` = index in the given list (empty answers are dropped). */
export function createQuizOverlay(question, options, correct) {
  const entries = (Array.isArray(options) ? options : []).map((option, index) => ({ text: `${option ?? ''}`.trim().slice(0, MAX_POLL_OPTION), index }));
  const kept = entries.filter((entry) => entry.text).slice(0, MAX_QUIZ_OPTIONS);
  const right = kept.findIndex((entry) => entry.index === correct);
  if (kept.length < MIN_QUIZ_OPTIONS || right < 0) return null;
  return {
    id: localId(), type: 'quiz', question: `${question ?? ''}`.trim().slice(0, MAX_POLL_QUESTION),
    options: kept.map((entry) => entry.text), correct: right, x: 0.5, y: 0.6, scale: 1, rotation: 0,
  };
}

export function createSliderOverlay(question, emoji) {
  if (!emoji) return null;
  return { id: localId(), type: 'slider', question: `${question ?? ''}`.trim().slice(0, MAX_SLIDER_QUESTION), emoji, x: 0.5, y: 0.6, scale: 1, rotation: 0 };
}

/** S22b: the caption is no layer people move; it lives next to the layers and is drawn at the bottom. */
export function cleanCaption(value) {
  return `${value ?? ''}`.replace(/\s+$/g, '').replace(/^\s+/g, '').slice(0, MAX_STORY_CAPTION);
}

/** Why a sticker cannot be added right now (null = it can). */
export function stickerProblem(list, type, userId = null) {
  if (list.length >= MAX_STORY_OVERLAYS) return `Höchstens ${MAX_STORY_OVERLAYS} Ebenen pro Story.`;
  if (type === 'photo' && list.filter((item) => item.type === 'photo').length >= MAX_PHOTO_STICKERS) return `Höchstens ${MAX_PHOTO_STICKERS} Foto-Sticker pro Story.`;
  if (ONE_OF[type] && list.some((item) => item.type === type)) return `Pro Story geht ein ${ONE_OF[type]}-Sticker.`;
  if (type === 'hashtag' && list.filter((item) => item.type === 'hashtag').length >= MAX_STORY_HASHTAGS) return `Höchstens ${MAX_STORY_HASHTAGS} Hashtags pro Story.`;
  if (type === 'poll' && list.some((item) => item.type === 'poll')) return 'Pro Story geht eine Umfrage.';
  if (type === 'question' && list.some((item) => item.type === 'question')) return 'Pro Story geht ein Frage-Sticker.';
  if (type === 'mention') {
    const mentions = list.filter((item) => item.type === 'mention');
    if (mentions.length >= MAX_STORY_MENTIONS) return `Höchstens ${MAX_STORY_MENTIONS} Erwähnungen pro Story.`;
    if (userId && mentions.some((item) => item.userId === userId)) return 'Diese Person ist schon erwähnt.';
  }
  return null;
}

/** Whole percentages that add up to 100 (largest remainder); all 0 without votes. */
export function pollPercentages(counts) {
  const values = (Array.isArray(counts) ? counts : []).map((value) => Math.max(0, Number(value) || 0));
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total === 0) return values.map(() => 0);
  const raw = values.map((value) => (value * 100) / total);
  const floors = raw.map(Math.floor);
  let rest = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = raw.map((value, index) => [value - floors[index], index]).sort((a, b) => b[0] - a[0]);
  for (const [, index] of order) {
    if (rest <= 0) break;
    floors[index] += 1;
    rest -= 1;
  }
  return floors;
}

export function createEmojiOverlay(emoji) {
  if (!emoji) return null;
  return { id: localId(), type: 'emoji', emoji, x: 0.5, y: 0.5, scale: 1.4, rotation: 0 };
}

export function addOverlay(list, overlay) {
  if (!overlay || list.length >= MAX_STORY_OVERLAYS) return list;
  return [...list, overlay];
}

export function updateOverlay(list, id, patch) {
  return list.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

export function removeOverlay(list, id) {
  return list.filter((item) => item.id !== id);
}

/** Moves an overlay by a pixel delta inside a box of the given size. */
export function moveOverlay(overlay, dx, dy, width, height) {
  if (!width || !height) return overlay;
  return { ...overlay, x: clampUnit(overlay.x + dx / width), y: clampUnit(overlay.y + dy / height) };
}

const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;

/** What the API stores: layer data without local ids, rounded, within the API's limits. */
/**
 * Layers for the API. S22g: `photoUploads` maps a photo sticker's id to its upload id; photo
 * stickers without one (drawn into the picture) are left out. Photo layers come first, so they lie
 * under every other layer, as in the editor.
 */
export function toApiOverlays(list, { photoUploads = null } = {}) {
  const items = Array.isArray(list) ? list : [];
  const photos = items.filter((item) => item?.type === 'photo' && photoUploads?.[item.id]);
  const others = items.filter((item) => item?.type !== 'photo');
  return [...photos, ...others].slice(0, MAX_STORY_OVERLAYS).map((item) => {
    // S17b-2: a drawing covers the whole story and has no position of its own.
    if (item.type === 'drawing') return { type: 'drawing', strokes: toApiDrawing(item.strokes) };
    const base = { x: round(clampUnit(item.x)), y: round(clampUnit(item.y)), scale: round(clampScale(item.scale), 3), rotation: round(normalizeRotation(item.rotation), 2) };
    switch (item.type) {
      case 'photo': return {
        type: 'photo', upload_id: photoUploads[item.id],
        shape: PHOTO_SHAPES.includes(item.shape) ? item.shape : 'rounded',
        ratio: round(Math.min(2, Math.max(0.5, Number(item.ratio) || 1)), 3), ...base,
      };
      case 'emoji': return { type: 'emoji', emoji: item.emoji, ...base };
      // S22h
      case 'shape': return {
        type: 'shape', shape: item.shape, color: /^#[0-9a-fA-F]{6}$/.test(item.color ?? '') ? item.color : '#FFFFFF',
        style: item.style === 'outline' ? 'outline' : 'fill', ...base,
      };
      case 'time': return { type: 'time', label: item.label, style: item.style === 'pill' ? 'pill' : 'digital', ...base };
      case 'mention': return { type: 'mention', user_id: item.userId, username: item.username, ...base };
      case 'poll': return { type: 'poll', question: `${item.question ?? ''}`.trim(), options: item.options, ...base };
      case 'question': return { type: 'question', prompt: `${item.prompt ?? ''}`.trim(), ...base };
      // S22b
      case 'caption': return { type: 'caption', text: cleanCaption(item.text) };
      case 'hashtag': return { type: 'hashtag', tag: cleanHashtag(item.tag) ?? '', ...base };
      case 'countdown': return { type: 'countdown', title: `${item.title ?? ''}`.trim(), ends_at: item.endsAt, ...base };
      case 'link': return { type: 'link', url: item.url, label: `${item.label ?? ''}`.trim(), ...base };
      case 'location': return { type: 'location', name: `${item.name ?? ''}`.trim(), locality: `${item.locality ?? ''}`.trim(), ...base };
      case 'quiz': return { type: 'quiz', question: `${item.question ?? ''}`.trim(), options: item.options, correct: item.correct, ...base };
      case 'slider': return { type: 'slider', question: `${item.question ?? ''}`.trim(), emoji: item.emoji, ...base };
      // S17c: the server looks up title, artist and the file from the track id.
      case 'music': return {
        type: 'music', track_id: item.trackId, start_ms: Math.max(0, Math.round(Number(item.startMs) || 0)),
        duration_ms: Math.round(Number(item.durationMs) || 0), style: MUSIC_STYLE_SET.has(item.style) ? item.style : 'card', ...base,
      };
      default: return {
        type: 'text', text: `${item.text}`.trim().slice(0, MAX_OVERLAY_TEXT),
        color: item.color, background: item.background, font: item.font,
        // Older APIs know no alignment: only sent when it is not the default.
        ...(item.align && item.align !== 'center' ? { align: item.align } : {}),
        // S22g: only sent when the text moves (older APIs know no animation).
        ...(TEXT_ANIMATIONS.includes(item.animation) && item.animation !== 'none' ? { animation: item.animation } : {}),
        ...base,
      };
    }
  }).filter((item) => {
    switch (item.type) {
      case 'photo': return typeof item.upload_id === 'string' && item.upload_id.length > 0;
      case 'emoji': return Boolean(item.emoji);
      case 'shape': return STORY_SHAPES.includes(item.shape);
      case 'time': return /^([01]\d|2[0-3]):[0-5]\d$/.test(item.label ?? '');
      case 'mention': return Boolean(item.user_id && item.username);
      case 'poll': return Array.isArray(item.options) && item.options.length >= MIN_POLL_OPTIONS;
      case 'question': return Boolean(item.prompt);
      case 'drawing': return item.strokes.length > 0;
      case 'caption': return Boolean(item.text);
      case 'hashtag': return Boolean(item.tag);
      case 'countdown': return Boolean(item.title) && Number.isFinite(Date.parse(item.ends_at));
      case 'link': return /^https:\/\//.test(item.url ?? '');
      case 'location': return Boolean(item.name);
      case 'quiz': return Array.isArray(item.options) && item.options.length >= MIN_QUIZ_OPTIONS && Number.isInteger(item.correct) && item.correct < item.options.length;
      case 'slider': return Boolean(item.emoji);
      case 'music': return typeof item.track_id === 'string' && item.duration_ms >= 5000 && item.duration_ms <= 15_000;
      default: return Boolean(item.text);
    }
  });
}

/** "noch 5 Std." for own stories; '' once expired. */
export function timeLeftLabel(expiresAt, now = Date.now(), parse = (value) => Date.parse(value)) {
  const time = parse(expiresAt);
  if (!Number.isFinite(time)) return '';
  const minutes = Math.floor((time - now) / 60000);
  if (minutes <= 0) return '';
  if (minutes < 60) return `noch ${minutes} Min.`;
  return `noch ${Math.floor(minutes / 60)} Std.`;
}

/** Selection in the archive (for highlights), in tap order. */
export function toggleSelection(selected, id) {
  return selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];
}

/** S22g: the next entry of a list (wraps around), e.g. for the animation and shape buttons. */
export function nextInList(list, value) {
  const index = list.indexOf(value);
  return list[(index + 1) % list.length];
}

/** S22g: how much of a typewriter text shows after `elapsed` ms (whole text at the end). */
export const TYPEWRITER_CHAR_MS = 55;
export function typewriterText(text, elapsed, charMs = TYPEWRITER_CHAR_MS) {
  const value = `${text ?? ''}`;
  const chars = Array.from(value);
  const count = Math.max(0, Math.floor(elapsed / charMs));
  return count >= chars.length ? value : chars.slice(0, count).join('');
}

/** S22g: photo sticker from a picked image; its width/height ratio is kept within sane bounds. */
export function createPhotoOverlay(asset) {
  if (!asset?.uri) return null;
  const width = Number(asset.width);
  const height = Number(asset.height);
  const ratio = width > 0 && height > 0 ? Math.min(1.6, Math.max(0.6, width / height)) : 1;
  // `source` is kept for uploading the sticker (video stories); it never goes to the API.
  const source = {
    uri: asset.uri, width: width || null, height: height || null, type: 'image',
    mimeType: asset.mimeType ?? null, fileName: asset.fileName ?? null, ...(asset.base64 ? { base64: asset.base64 } : {}),
  };
  return { id: localId(), type: 'photo', uri: asset.uri, ratio: round(ratio, 3), shape: 'rounded', source, x: 0.5, y: 0.4, scale: 1, rotation: 0 };
}

/**
 * S22g: which photo sticker uploads to keep: those of stickers still on the story with the same
 * picture. Returns { keep: {stickerId: upload}, drop: [uploadId] }.
 */
export function reusePhotoUploads(cache, list) {
  const current = new Map(photoStickers(list).map((item) => [item.id, item.uri]));
  const keep = {};
  const drop = [];
  for (const [stickerId, upload] of Object.entries(cache ?? {})) {
    if (current.get(stickerId) === upload.uri) keep[stickerId] = upload;
    else drop.push(upload.id);
  }
  return { keep, drop };
}

/** Size of a photo sticker at scale 1: square for circle and heart, else the photo's ratio. */
export function photoStickerSize(overlay, boxWidth) {
  const base = boxWidth * 0.42;
  if (overlay.shape === 'circle' || overlay.shape === 'heart') return { width: base, height: base };
  const ratio = overlay.ratio > 0 ? overlay.ratio : 1;
  return ratio >= 1 ? { width: base, height: base / ratio } : { width: base * ratio, height: base };
}

export function photoStickers(list) {
  return (Array.isArray(list) ? list : []).filter((item) => item?.type === 'photo');
}

/** Changes to photo stickers change the rendered picture, so the upload cache key includes them. */
export function photoSignature(list) {
  return photoStickers(list)
    .map((item) => [item.uri, item.shape, round(item.x), round(item.y), round(item.scale, 3), round(item.rotation, 1)].join(','))
    .join('|');
}


/**
 * S22h: links to load ahead of time: the media of the next `count` stories (photos: the picture,
 * videos: the poster) so tapping on shows them at once.
 */
export function prefetchUrls(stories, index, count = 2) {
  const list = Array.isArray(stories) ? stories : [];
  const urls = [];
  for (let i = index + 1; i < list.length && i <= index + count; i += 1) {
    const media = list[i]?.media;
    if (!media) continue;
    const url = media.kind === 'video' ? media.posterUrl ?? media.thumbUrl : media.url;
    if (typeof url === 'string' && url) urls.push(url);
  }
  return urls;
}

/** S22h: a photo story starts its timer once the picture is there (videos time themselves). */
export function storyMediaReady(story, loadedId) {
  if (!story) return false;
  return story.media?.kind === 'video' || !story.media?.url || loadedId === story.id;
}

/** S22h: a shape layer in the middle of the story (lines start flat). */
export function createShapeOverlay(shape, style = 'fill', color = '#FFFFFF') {
  if (!STORY_SHAPES.includes(shape)) return null;
  return {
    id: localId(), type: 'shape', shape, color,
    style: shape === 'line' || style !== 'outline' ? 'fill' : 'outline',
    x: 0.5, y: 0.45, scale: 1, rotation: 0,
  };
}

/** Size of a shape at scale 1: lines and arrows are wide, the rest square. */
export function shapeSize(shape, boxWidth) {
  const base = boxWidth * 0.3;
  if (shape === 'line') return { width: base * 1.6, height: Math.max(3, base * 0.06) };
  if (shape === 'arrow') return { width: base * 1.4, height: base * 0.7 };
  return { width: base, height: base };
}
