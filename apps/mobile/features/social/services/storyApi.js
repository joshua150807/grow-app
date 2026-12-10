import { requestApiV1 } from '../../../services/apiClient';
import {
  normalizeCloseFriends,
  normalizeHighlight,
  normalizeHighlightDetail,
  normalizeHighlightList,
  normalizeAnswerResult,
  normalizePollVoters,
  normalizeQuestionAnswers,
  normalizeQuizAnswer,
  normalizeResponders,
  normalizeSliderVote,
  normalizeStory,
  normalizeStoryList,
  normalizeTray,
  normalizeViewerPage,
  normalizeVote,
} from './storyNormalizers';

const ignore = () => null;
const id = (value) => encodeURIComponent(value);
const page = (cursor) => ({ query: cursor ? { cursor } : undefined });

export function createStory({ uploadId, overlays = [], audience = 'everyone' }) {
  // Older APIs reject unknown fields, so audience is only sent for close friends.
  const body = { upload_id: uploadId, overlays, ...(audience === 'close_friends' ? { audience } : {}) };
  return requestApiV1('/v1/social/stories', { method: 'POST', body }, normalizeStory);
}

// S17d: "Enge Freunde"
export function getCloseFriends() {
  return requestApiV1('/v1/social/close-friends', {}, normalizeCloseFriends);
}

export function addCloseFriend(userId) {
  return requestApiV1(`/v1/social/close-friends/${id(userId)}`, { method: 'PUT' }, ignore);
}

export function removeCloseFriend(userId) {
  return requestApiV1(`/v1/social/close-friends/${id(userId)}`, { method: 'DELETE' }, ignore);
}

export function getStoryTray() {
  return requestApiV1('/v1/social/stories/tray', {}, normalizeTray);
}

export function getUserStories(userId) {
  return requestApiV1(`/v1/social/users/${id(userId)}/stories`, {}, normalizeStoryList);
}

export function markStoryViewed(storyId) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/view`, { method: 'POST' }, ignore);
}

export function getStoryViewers(storyId, cursor = null) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/viewers`, page(cursor), normalizeViewerPage);
}

export function deleteStory(storyId) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}`, { method: 'DELETE' }, ignore);
}

/** S18a: only the story's author sees likes (in the viewer list). */
export function likeStory(storyId) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/like`, { method: 'PUT' }, ignore);
}

export function unlikeStory(storyId) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/like`, { method: 'DELETE' }, ignore);
}

export { STORY_REACTIONS, isStoryReaction } from '../utils/storyReactions';

export function replyToStory(storyId, { body, clientMessageId }) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/reply`, {
    method: 'POST',
    body: { client_message_id: clientMessageId, body },
  }, (payload) => ({ conversationId: payload?.conversation_id ?? null }));
}

export function getStoryArchive(cursor = null) {
  return requestApiV1('/v1/social/stories/archive', page(cursor), normalizeStoryList);
}

export function getUserHighlights(userId) {
  return requestApiV1(`/v1/social/users/${id(userId)}/highlights`, {}, normalizeHighlightList);
}

export function getHighlight(highlightId) {
  return requestApiV1(`/v1/social/highlights/${id(highlightId)}`, {}, normalizeHighlightDetail);
}

export function createHighlight({ title, storyIds }) {
  return requestApiV1('/v1/social/highlights', { method: 'POST', body: { title, story_ids: storyIds } }, normalizeHighlight);
}

export function updateHighlight(highlightId, { title, addStoryIds, removeStoryIds, coverStoryId }) {
  return requestApiV1(`/v1/social/highlights/${id(highlightId)}`, {
    method: 'PATCH',
    body: {
      ...(title !== undefined ? { title } : {}),
      ...(addStoryIds?.length ? { add_story_ids: addStoryIds } : {}),
      ...(removeStoryIds?.length ? { remove_story_ids: removeStoryIds } : {}),
      ...(coverStoryId !== undefined ? { cover_story_id: coverStoryId } : {}),
    },
  }, normalizeHighlight);
}

export function deleteHighlight(highlightId) {
  return requestApiV1(`/v1/social/highlights/${id(highlightId)}`, { method: 'DELETE' }, ignore);
}

// S17b: poll and question stickers. Results and answers are for the story's author only.
export function votePoll(storyId, option) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/poll/vote`, { method: 'PUT', body: { option } }, normalizeVote);
}

export function getPollVoters(storyId, cursor = null) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/poll/voters`, page(cursor), normalizePollVoters);
}

export function answerQuestion(storyId, body) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/question/answers`, { method: 'POST', body: { body } }, normalizeAnswerResult);
}

export function getQuestionAnswers(storyId, cursor = null) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/question/answers`, page(cursor), normalizeQuestionAnswers);
}

export function deleteQuestionAnswer(storyId, answerId) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/question/answers/${id(answerId)}`, { method: 'DELETE' }, ignore);
}

// S22b: quiz and emoji slider. Answers are final; the author sees who answered what.
export function answerQuiz(storyId, option) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/quiz/answer`, { method: 'PUT', body: { option } }, normalizeQuizAnswer);
}

export function voteSlider(storyId, value) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/slider/vote`, { method: 'PUT', body: { value } }, normalizeSliderVote);
}

export function getStickerResponses(storyId, sticker, cursor = null) {
  return requestApiV1(`/v1/social/stories/${id(storyId)}/responses`, { query: { sticker, ...(cursor ? { cursor } : {}) } }, normalizeResponders);
}
