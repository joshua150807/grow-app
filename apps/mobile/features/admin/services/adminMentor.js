import { requestApiV1 } from '../../../services/apiClient';

// P4d: KI Mentor numbers for admin/CEO. The backend only returns aggregates (no chat content).
export const ADMIN_MENTOR_PERIODS = [7, 30, 90];

export const ADMIN_MENTOR_REASON_LABELS = {
  wrong: 'Falsch',
  unhelpful: 'Nicht hilfreich',
  tone: 'Ton passt nicht',
  too_long: 'Zu lang',
  other: 'Anderes',
  none: 'Ohne Grund',
};

const count = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : 0;
};

export function isAdminMentorEnabled() {
  return process.env.EXPO_PUBLIC_MENTOR_API_ENABLED === 'true';
}

export function normalizeAdminMentorOverview(payload) {
  const overview = payload?.overview ?? {};
  const perDay = Array.isArray(overview.messages?.per_day) ? overview.messages.per_day : [];
  const reasons = overview.feedback?.reasons ?? {};
  const up = count(overview.feedback?.up);
  const down = count(overview.feedback?.down);
  const actions = overview.actions ?? {};
  const reviews = overview.weekly_reviews ?? {};
  const tokens = overview.tokens ?? {};

  return {
    days: count(overview.period?.days) || 30,
    from: typeof overview.period?.from === 'string' ? overview.period.from : null,
    to: typeof overview.period?.to === 'string' ? overview.period.to : null,
    consentedUsers: count(overview.users?.consented),
    activeUsers: count(overview.users?.active),
    weeklyReviewUsers: count(overview.users?.weekly_review_enabled),
    messages: count(overview.messages?.total),
    perDay: perDay
      .filter((day) => typeof day?.date === 'string')
      .map((day) => ({ date: day.date, messages: count(day.messages), activeUsers: count(day.active_users) })),
    inputTokens: count(tokens.input),
    outputTokens: count(tokens.output),
    feedback: {
      up,
      down,
      positiveShare: up + down > 0 ? Math.round((up / (up + down)) * 100) : null,
      reasons: Object.keys(ADMIN_MENTOR_REASON_LABELS)
        .map((key) => ({ key, label: ADMIN_MENTOR_REASON_LABELS[key], count: count(reasons[key]) }))
        .filter((reason) => reason.count > 0),
    },
    actions: {
      proposed: count(actions.proposed),
      executed: count(actions.executed),
      rejected: count(actions.rejected),
      failed: count(actions.failed),
      expired: count(actions.expired),
      byType: (Array.isArray(actions.by_type) ? actions.by_type : [])
        .filter((entry) => typeof entry?.type === 'string')
        .map((entry) => ({ type: entry.type, total: count(entry.total), executed: count(entry.executed) })),
    },
    weeklyReviews: {
      done: count(reviews.done),
      skipped: count(reviews.skipped),
      failed: count(reviews.failed),
    },
    activeMemories: count(overview.memories?.active),
  };
}

export function loadAdminMentorOverview({ days = 30 } = {}) {
  return requestApiV1('/v1/admin/mentor/overview', { query: { days } }, normalizeAdminMentorOverview);
}
