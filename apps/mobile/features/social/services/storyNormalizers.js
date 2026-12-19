import { normalizeDrawingStrokes } from '../utils/drawing';
import { normalizePlayback } from '../utils/music';
import { SocialResponseError } from './socialNormalizers';

const STATUSES = new Set(['published', 'pending_review']);
// S22g: same lists as TEXT_FONTS / TEXT_ANIMATIONS in utils/storyState (kept here, no import cycle).
const FONTS = ['classic', 'bold', 'serif', 'mono', 'script', 'marker', 'typewriter', 'condensed', 'elegant', 'neon'];
const ANIMATIONS = ['none', 'typewriter', 'pop', 'fade', 'pulse', 'wobble', 'float'];
const PHOTO_SHAPES = ['rounded', 'circle', 'frame', 'heart'];
const SHAPES = ['square', 'circle', 'heart', 'star', 'arrow', 'line'];

function text(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function unit(value, fallback = 0.5) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : fallback;
}

export function normalizeAuthor(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  return { id: raw.id, username: typeof raw.username === 'string' ? raw.username : '', avatarUrl: text(raw.avatar_url) };
}

/** Overlays come back as the API stored them; unknown layer types are dropped. */
export function normalizeOverlay(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const base = {
    x: unit(raw.x),
    y: unit(raw.y),
    scale: positive(raw.scale) ?? 1,
    rotation: Number.isFinite(Number(raw.rotation)) ? Number(raw.rotation) : 0,
  };
  if (raw.type === 'text' && text(raw.text)) {
    return {
      ...base,
      type: 'text',
      text: raw.text,
      color: /^#[0-9a-fA-F]{6}$/.test(raw.color ?? '') ? raw.color : '#FFFFFF',
      background: ['none', 'solid', 'soft'].includes(raw.background) ? raw.background : 'none',
      font: FONTS.includes(raw.font) ? raw.font : 'classic',
      align: ['left', 'center', 'right'].includes(raw.align) ? raw.align : 'center',
      // S22g: unknown animations (newer apps) show still text.
      animation: ANIMATIONS.includes(raw.animation) ? raw.animation : 'none',
    };
  }
  if (raw.type === 'emoji' && text(raw.emoji)) return { ...base, type: 'emoji', emoji: raw.emoji };
  // S22h: shapes.
  if (raw.type === 'shape' && SHAPES.includes(raw.shape)) {
    return {
      ...base,
      type: 'shape',
      shape: raw.shape,
      color: /^#[0-9a-fA-F]{6}$/.test(raw.color ?? '') ? raw.color : '#FFFFFF',
      style: raw.style === 'outline' ? 'outline' : 'fill',
    };
  }
  // S22g: photo sticker of a video story (signed link from the API).
  if (raw.type === 'photo' && typeof raw.url === 'string' && /^https:\/\//i.test(raw.url)) {
    const ratio = Number(raw.ratio);
    return {
      ...base,
      type: 'photo',
      uri: raw.url,
      shape: PHOTO_SHAPES.includes(raw.shape) ? raw.shape : 'rounded',
      ratio: Number.isFinite(ratio) ? Math.min(2, Math.max(0.5, ratio)) : 1,
    };
  }
  // S17b stickers.
  if (raw.type === 'time' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.label ?? '')) {
    return { ...base, type: 'time', label: raw.label, style: raw.style === 'pill' ? 'pill' : 'digital' };
  }
  if (raw.type === 'mention' && typeof raw.user_id === 'string' && text(raw.username)) {
    return { ...base, type: 'mention', userId: raw.user_id, username: raw.username };
  }
  if (raw.type === 'poll' && Array.isArray(raw.options)) {
    const options = raw.options.filter((option) => text(option)).slice(0, 5);
    if (options.length < 2) return null;
    return { ...base, type: 'poll', question: typeof raw.question === 'string' ? raw.question : '', options };
  }
  if (raw.type === 'question' && text(raw.prompt)) return { ...base, type: 'question', prompt: raw.prompt };
  // S22b: caption (always drawn at the bottom) and the new stickers.
  if (raw.type === 'caption' && text(raw.text)) return { type: 'caption', text: raw.text, x: 0.5, y: 1, scale: 1, rotation: 0 };
  if (raw.type === 'hashtag' && text(raw.tag)) return { ...base, type: 'hashtag', tag: raw.tag.replace(/^#/, '') };
  if (raw.type === 'countdown' && text(raw.title) && Number.isFinite(Date.parse(raw.ends_at))) {
    return { ...base, type: 'countdown', title: raw.title, endsAt: raw.ends_at };
  }
  if (raw.type === 'link' && typeof raw.url === 'string' && /^https:\/\//i.test(raw.url)) {
    return { ...base, type: 'link', url: raw.url, label: typeof raw.label === 'string' ? raw.label : '' };
  }
  if (raw.type === 'location' && text(raw.name)) {
    return { ...base, type: 'location', name: raw.name, locality: typeof raw.locality === 'string' ? raw.locality : '' };
  }
  if (raw.type === 'quiz' && Array.isArray(raw.options)) {
    const options = raw.options.filter((option) => text(option)).slice(0, 4);
    if (options.length < 2) return null;
    // Viewers only get the right answer after answering (the API leaves it out before).
    const correct = Number.isInteger(raw.correct) && raw.correct >= 0 && raw.correct < options.length ? raw.correct : null;
    return { ...base, type: 'quiz', question: typeof raw.question === 'string' ? raw.question : '', options, correct };
  }
  if (raw.type === 'slider' && text(raw.emoji)) {
    return { ...base, type: 'slider', question: typeof raw.question === 'string' ? raw.question : '', emoji: raw.emoji };
  }
  // S17b-2: drawings cover the whole story; position fields are not used.
  // S17c: music (title, artist and a signed link from the API); without a playable link it is left out.
  if (raw.type === 'music') {
    const playback = normalizePlayback(raw);
    if (!playback) return null;
    return { ...base, type: 'music', ...playback, style: ['card', 'pill', 'icon', 'hidden'].includes(raw.style) ? raw.style : 'card' };
  }
  if (raw.type === 'drawing') {
    const strokes = normalizeDrawingStrokes(raw.strokes);
    return strokes.length ? { type: 'drawing', strokes, x: 0, y: 0, scale: 1, rotation: 0 } : null;
  }
  return null;
}

/** S17b: the viewer's poll state; results only for the author. */
export function normalizePollState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const results = raw.results && Array.isArray(raw.results.counts)
    ? { counts: raw.results.counts.map(count), total: count(raw.results.total) }
    : null;
  return { myVote: Number.isInteger(raw.my_vote) && raw.my_vote >= 0 ? raw.my_vote : null, results };
}

export function normalizeQuestionState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    myAnswerCount: count(raw.my_answer_count),
    canAnswer: raw.can_answer === true,
    answerCount: raw.answer_count === null || raw.answer_count === undefined ? null : count(raw.answer_count),
  };
}

const optionalIndex = (value) => (Number.isInteger(value) && value >= 0 ? value : null);
const optionalPercent = (value) => (Number.isFinite(Number(value)) && value !== null && value !== undefined ? Math.min(100, Math.max(0, Math.round(Number(value)))) : null);

/** S22b: quiz state; `correct` after answering (author: always), results for the author only. */
export function normalizeQuizState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const results = raw.results && Array.isArray(raw.results.counts)
    ? { counts: raw.results.counts.map(count), total: count(raw.results.total) }
    : null;
  return { myAnswer: optionalIndex(raw.my_answer), correct: optionalIndex(raw.correct), results };
}

/** S22b: slider state; average after answering (author: always), count for the author only. */
export function normalizeSliderState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    myValue: optionalPercent(raw.my_value),
    average: optionalPercent(raw.average),
    count: raw.count === null || raw.count === undefined ? null : count(raw.count),
  };
}

export function normalizeQuizAnswer(payload) {
  if (!Number.isInteger(payload?.my_answer) || !Number.isInteger(payload?.correct)) throw new SocialResponseError();
  return { myAnswer: payload.my_answer, correct: payload.correct };
}

export function normalizeSliderVote(payload) {
  const myValue = optionalPercent(payload?.my_value);
  if (myValue === null) throw new SocialResponseError();
  return { myValue, average: optionalPercent(payload.average) ?? myValue };
}

/** S22b: who answered the quiz or slider (author only). */
export function normalizeResponders(payload) {
  if (!Array.isArray(payload?.responders)) throw new SocialResponseError();
  return {
    responders: payload.responders.map((raw) => {
      const author = normalizeAuthor(raw);
      return author && Number.isInteger(raw.value) ? { ...author, value: raw.value, answeredAt: text(raw.answered_at) } : null;
    }).filter(Boolean),
    nextCursor: text(payload.next_cursor),
  };
}

export function normalizeStoryData(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  const author = normalizeAuthor(raw.author);
  if (!author) return null;
  const media = raw.media ?? {};
  const kind = media.kind === 'video' ? 'video' : 'image';
  return {
    id: raw.id,
    author,
    media: {
      kind,
      url: text(media.url),
      thumbUrl: kind === 'video' ? text(media.thumb_url) ?? text(media.poster_url) : text(media.thumb_url) ?? text(media.url),
      posterUrl: text(media.poster_url),
      durationSeconds: positive(media.duration_seconds),
      width: positive(media.width),
      height: positive(media.height),
    },
    overlays: Array.isArray(raw.overlays) ? raw.overlays.map(normalizeOverlay).filter(Boolean) : [],
    status: STATUSES.has(raw.status) ? raw.status : 'published',
    createdAt: text(raw.created_at),
    expiresAt: text(raw.expires_at),
    isActive: raw.is_active !== false,
    isOwn: raw.is_own === true,
    seenByMe: raw.seen_by_me === true,
    viewCount: raw.view_count === null || raw.view_count === undefined ? null : count(raw.view_count),
    // S18a: likes are private; only the author gets a number.
    likedByMe: raw.liked_by_me === true,
    // S18b: the server decides (the author's "Story-Antworten von" setting). Missing on older APIs → null.
    canReply: typeof raw.can_reply === 'boolean' ? raw.can_reply : null,
    // S17d: older APIs do not send it.
    audience: raw.audience === 'close_friends' ? 'close_friends' : 'everyone',
    likeCount: raw.like_count === null || raw.like_count === undefined ? null : count(raw.like_count),
    // S17b: null without the sticker (and on older APIs).
    poll: normalizePollState(raw.poll),
    question: normalizeQuestionState(raw.question),
    // S22b: null without the sticker (and on older APIs).
    quiz: normalizeQuizState(raw.quiz),
    slider: normalizeSliderState(raw.slider),
  };
}

export function normalizeStory(payload) {
  const story = normalizeStoryData(payload?.story);
  if (!story) throw new SocialResponseError();
  return story;
}

export function normalizeStoryList(payload) {
  if (!Array.isArray(payload?.stories)) throw new SocialResponseError();
  return { stories: payload.stories.map(normalizeStoryData).filter(Boolean), nextCursor: text(payload.next_cursor) };
}

export function normalizeTray(payload) {
  if (!Array.isArray(payload?.items)) throw new SocialResponseError();
  return payload.items
    .map((raw) => {
      const author = normalizeAuthor(raw?.author);
      if (!author) return null;
      return {
        author,
        isOwn: raw.is_own === true,
        hasUnseen: raw.has_unseen === true,
        closeFriends: raw.close_friends === true,
        storyCount: count(raw.story_count),
        latestAt: text(raw.latest_at),
      };
    })
    .filter(Boolean);
}

export function normalizeViewerPage(payload) {
  if (!Array.isArray(payload?.viewers)) throw new SocialResponseError();
  return {
    viewers: payload.viewers.map((raw) => {
      const author = normalizeAuthor(raw);
      return author ? { ...author, viewedAt: text(raw.viewed_at), liked: raw.liked === true } : null;
    }).filter(Boolean),
    viewCount: count(payload.view_count),
    likeCount: count(payload.like_count),
    nextCursor: text(payload.next_cursor),
  };
}

export function normalizeHighlightData(raw) {
  if (!raw || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? raw.title : '',
    coverUrl: text(raw.cover_url),
    storyCount: count(raw.story_count),
    createdAt: text(raw.created_at),
  };
}

export function normalizeHighlight(payload) {
  const highlight = normalizeHighlightData(payload?.highlight);
  if (!highlight) throw new SocialResponseError();
  return highlight;
}

export function normalizeHighlightList(payload) {
  if (!Array.isArray(payload?.highlights)) throw new SocialResponseError();
  return payload.highlights.map(normalizeHighlightData).filter(Boolean);
}

export function normalizeHighlightDetail(payload) {
  const highlight = normalizeHighlightData(payload?.highlight);
  if (!highlight || !Array.isArray(payload?.stories)) throw new SocialResponseError();
  return { highlight, stories: payload.stories.map(normalizeStoryData).filter(Boolean) };
}

/** S17d: the own close friends list. */
export function normalizeCloseFriends(payload) {
  if (!Array.isArray(payload?.users)) throw new SocialResponseError();
  return {
    users: payload.users
      .filter((user) => user && typeof user.id === 'string' && typeof user.username === 'string')
      .map((user) => ({ id: user.id, username: user.username, avatarUrl: text(user.avatar_url) })),
    max: Number.isInteger(payload.max) && payload.max > 0 ? payload.max : 500,
  };
}

/** S17b: who voted what (author only). */
export function normalizePollVoters(payload) {
  if (!Array.isArray(payload?.voters)) throw new SocialResponseError();
  return {
    voters: payload.voters.map((raw) => {
      const author = normalizeAuthor(raw);
      return author && Number.isInteger(raw.option) ? { ...author, option: raw.option, votedAt: text(raw.voted_at) } : null;
    }).filter(Boolean),
    counts: Array.isArray(payload.counts) ? payload.counts.map(count) : [],
    total: count(payload.total),
    nextCursor: text(payload.next_cursor),
  };
}

/** S17b: answers to the question sticker (author only). */
export function normalizeQuestionAnswers(payload) {
  if (!Array.isArray(payload?.answers)) throw new SocialResponseError();
  return {
    answers: payload.answers.map((raw) => {
      const author = normalizeAuthor(raw?.author);
      return author && typeof raw.id === 'string' && text(raw.body) ? { id: raw.id, body: raw.body, author, createdAt: text(raw.created_at) } : null;
    }).filter(Boolean),
    answerCount: count(payload.answer_count),
    nextCursor: text(payload.next_cursor),
  };
}

export function normalizeVote(payload) {
  if (!Number.isInteger(payload?.my_vote)) throw new SocialResponseError();
  return { myVote: payload.my_vote };
}

export function normalizeAnswerResult(payload) {
  const answer = payload?.answer;
  if (!answer || typeof answer.id !== 'string') throw new SocialResponseError();
  return { id: answer.id, status: answer.status === 'pending_review' ? 'pending_review' : 'published' };
}
