// Pure helpers for KI Mentor API payloads. No React Native imports so they
// can be unit tested with node:test.

function toText(value) {
  return typeof value === 'string' ? value : '';
}

function toNumber(value, fallback = 0) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

/** P4e: selectable mentor styles (values match the backend). Tone only, rules stay the same. */
export const MENTOR_PERSONAS = [
  { value: 'balanced', label: 'Ausgewogen', hint: 'Motivierend und ehrlich. Der Standard.' },
  { value: 'direct', label: 'Klartext', hint: 'Kurz, direkt und fordernd. Weniger Lob, mehr Verbindlichkeit.' },
  { value: 'supportive', label: 'Einfühlsam', hint: 'Verständnisvoll, kleine Schritte, viel Ermutigung.' },
];

export function normalizeMentorSettings(payload) {
  const settings = payload?.settings ?? payload;
  return {
    // Grow Premium. Older backends send no tier and have no paywall.
    tier: settings?.tier === 'free' ? 'free' : 'premium',
    available: settings?.available !== false,
    dailyLimit: Math.max(toNumber(settings?.daily_limit), 0),
    hasConsent: settings?.has_consent === true,
    consentRequiredVersion: toText(settings?.consent_required_version) || 'v1',
    consentedAt: settings?.consented_at ?? null,
    memoryEnabled: settings?.memory_enabled !== false,
    journalAccessEnabled: settings?.journal_access_enabled === true,
    notesAccessEnabled: settings?.notes_access_enabled === true,
    weeklyReviewEnabled: settings?.weekly_review_enabled !== false,
    persona: MENTOR_PERSONAS.some((option) => option.value === settings?.persona) ? settings.persona : 'balanced',
  };
}

export function normalizeMentorUsage(payload) {
  const usage = payload?.usage ?? payload;
  const limit = Math.max(toNumber(usage?.limit), 0);
  const used = Math.max(toNumber(usage?.used), 0);
  return {
    tier: usage?.tier === 'free' ? 'free' : 'premium',
    used,
    limit,
    remaining: Math.max(toNumber(usage?.remaining, limit - used), 0),
    resetsAt: usage?.resets_at ?? null,
    upgradeAvailable: usage?.upgrade_available === true,
  };
}

export function normalizeMentorConversation(payload) {
  if (!payload || typeof payload !== 'object' || !payload.id) return null;
  return {
    id: payload.id,
    title: toText(payload.title).trim() || 'Neuer Chat',
    lastMessageAt: payload.last_message_at ?? null,
    createdAt: payload.created_at ?? null,
  };
}

const ACTION_STATUSES = ['proposed', 'executing', 'executed', 'rejected', 'failed', 'expired'];

export function normalizeMentorAction(payload) {
  if (!payload || typeof payload !== 'object' || !payload.id) return null;
  const summary = toText(payload.summary).trim();
  if (!summary) return null;
  return {
    id: payload.id,
    type: toText(payload.type),
    summary,
    status: ACTION_STATUSES.includes(payload.status) ? payload.status : 'failed',
    errorCode: payload.error_code ?? null,
  };
}

/** P4c: reasons for a thumbs down (values match the backend). */
export const MENTOR_FEEDBACK_REASONS = [
  { value: 'wrong', label: 'Falsch' },
  { value: 'unhelpful', label: 'Nicht hilfreich' },
  { value: 'tone', label: 'Ton passt nicht' },
  { value: 'too_long', label: 'Zu lang' },
  { value: 'other', label: 'Anderes' },
];

export function normalizeMentorFeedback(payload) {
  if (!payload || (payload.rating !== 'up' && payload.rating !== 'down')) return null;
  const reason = payload.rating === 'down'
    && MENTOR_FEEDBACK_REASONS.some((option) => option.value === payload.reason)
    ? payload.reason
    : null;
  return { rating: payload.rating, reason };
}

/** Replaces the feedback of one message inside a message list (immutable). */
export function replaceMentorFeedback(messages, messageId, feedback) {
  return messages.map((message) => (message.id === messageId ? { ...message, feedback } : message));
}

export function normalizeMentorMessage(payload) {
  if (!payload || typeof payload !== 'object' || !payload.id) return null;
  if (payload.role !== 'user' && payload.role !== 'assistant') return null;
  return {
    id: payload.id,
    conversationId: payload.conversation_id ?? null,
    role: payload.role,
    content: toText(payload.content),
    createdAt: payload.created_at ?? null,
    feedback: normalizeMentorFeedback(payload.feedback),
    actions: Array.isArray(payload.actions) ? payload.actions.map(normalizeMentorAction).filter(Boolean) : [],
  };
}

/** Replaces one action inside a message list (immutable). */
export function replaceMentorAction(messages, updatedAction) {
  if (!updatedAction) return messages;
  return messages.map((message) => (
    Array.isArray(message.actions) && message.actions.some((action) => action.id === updatedAction.id)
      ? { ...message, actions: message.actions.map((action) => (action.id === updatedAction.id ? updatedAction : action)) }
      : message
  ));
}

export const MENTOR_MEMORY_CATEGORY_LABELS = {
  goals: 'Ziele',
  health: 'Gesundheit',
  training: 'Training',
  habits: 'Gewohnheiten',
  business: 'Business & Karriere',
  learning: 'Lernen',
  preferences: 'Vorlieben',
  personal: 'Persönliches',
  challenges: 'Herausforderungen',
  other: 'Sonstiges',
};

export function normalizeMentorMemory(payload) {
  if (!payload || typeof payload !== 'object' || !payload.id) return null;
  const content = toText(payload.content).trim();
  if (!content) return null;
  const category = Object.prototype.hasOwnProperty.call(MENTOR_MEMORY_CATEGORY_LABELS, payload.category)
    ? payload.category
    : 'other';
  return {
    id: payload.id,
    category,
    content,
    status: payload.status === 'resolved' ? 'resolved' : 'active',
    updatedAt: payload.updated_at ?? null,
  };
}

export function normalizeMentorMemoryList(payload) {
  const memories = Array.isArray(payload?.memories) ? payload.memories : [];
  return memories.map(normalizeMentorMemory).filter(Boolean);
}

/** Groups memories by category in a fixed order; active before resolved. */
export function groupMentorMemories(memories) {
  return Object.keys(MENTOR_MEMORY_CATEGORY_LABELS)
    .map((category) => ({
      category,
      title: MENTOR_MEMORY_CATEGORY_LABELS[category],
      data: memories
        .filter((memory) => memory.category === category)
        .sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1)),
    }))
    .filter((section) => section.data.length > 0);
}

export function normalizeMentorConversationList(payload) {
  const conversations = Array.isArray(payload?.conversations) ? payload.conversations : [];
  return {
    conversations: conversations.map(normalizeMentorConversation).filter(Boolean),
    page: toNumber(payload?.page),
    hasMore: payload?.has_more === true,
  };
}

export function normalizeMentorMessagePage(payload) {
  const messages = Array.isArray(payload?.messages) ? payload.messages : [];
  return {
    conversation: normalizeMentorConversation(payload?.conversation),
    messages: messages.map(normalizeMentorMessage).filter(Boolean),
    hasMore: payload?.has_more === true,
  };
}

export function normalizeMentorSendResult(payload) {
  const conversation = normalizeMentorConversation(payload?.conversation);
  const userMessage = normalizeMentorMessage(payload?.user_message);
  const assistantMessage = normalizeMentorMessage(payload?.assistant_message);
  if (!conversation || !userMessage || !assistantMessage) {
    const error = new Error('Mentor API returned an invalid message response.');
    error.code = 'MENTOR_API_INVALID_RESPONSE';
    throw error;
  }
  return {
    conversation,
    userMessage,
    assistantMessage,
    crisisResourcesShown: payload?.safety?.crisis_resources_shown === true,
    usage: normalizeMentorUsage(payload?.usage),
  };
}

function formatResetTime(resetsAt) {
  if (!resetsAt) return null;
  const date = new Date(resetsAt);
  if (Number.isNaN(date.getTime())) return null;
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** German, user-facing text for an API error code. */
export function getMentorErrorMessage(code, { resetsAt = null, upgradeAvailable = false } = {}) {
  switch (code) {
    case 'MENTOR_PREMIUM_REQUIRED':
      return 'Der KI Mentor ist Teil von Grow Premium.';
    case 'MENTOR_AGE_RESTRICTED':
      return 'Der KI Mentor ist ab 16 Jahren verfügbar.';
    case 'AGE_DECLARATION_REQUIRED':
      return 'Bitte gib zuerst dein Geburtsdatum an. Starte die App dazu neu.';
    case 'MENTOR_DAILY_LIMIT_REACHED': {
      if (upgradeAvailable) {
        return 'Deine kostenlosen Mentor-Nachrichten für heute sind aufgebraucht. Mit Grow Premium schreibst du mehr.';
      }
      const time = formatResetTime(resetsAt);
      return time
        ? `Du hast dein Tageslimit für den Mentor erreicht. Ab ${time} Uhr geht es weiter.`
        : 'Du hast dein Tageslimit für den Mentor erreicht. Morgen geht es weiter.';
    }
    case 'MENTOR_RATE_LIMITED':
      return 'Du schreibst gerade sehr schnell. Warte kurz und versuch es dann noch einmal.';
    case 'MENTOR_PROVIDER_TIMEOUT':
      return 'Der Mentor braucht gerade zu lange. Versuch es bitte noch einmal.';
    case 'MENTOR_PROVIDER_RATE_LIMITED':
      return 'Der Mentor ist gerade sehr gefragt. Versuch es in ein paar Minuten noch einmal.';
    case 'MENTOR_PROVIDER_UNAVAILABLE':
      return 'Der Mentor ist gerade nicht erreichbar. Versuch es später noch einmal.';
    case 'MENTOR_CONVERSATION_NOT_FOUND':
      return 'Dieser Chat existiert nicht mehr.';
    case 'MENTOR_MESSAGE_NOT_FOUND':
      return 'Diese Nachricht gibt es nicht mehr.';
    case 'MENTOR_ACTION_NOT_FOUND':
      return 'Diesen Vorschlag gibt es nicht mehr.';
    case 'MENTOR_ACTION_ALREADY_DECIDED':
      return 'Über diesen Vorschlag wurde schon entschieden.';
    case 'MENTOR_ACTION_EXPIRED':
      return 'Dieser Vorschlag ist abgelaufen. Bitte deinen Mentor um einen neuen.';
    case 'MENTOR_MEMORY_NOT_FOUND':
      return 'Dieser Eintrag existiert nicht mehr.';
    case 'MENTOR_CONSENT_REQUIRED':
      return 'Bitte stimme zuerst den Hinweisen zum KI Mentor zu.';
    case 'VALIDATION_ERROR':
      return 'Deine Nachricht konnte nicht gesendet werden. Prüfe bitte die Länge.';
    case 'PROFILE_API_NETWORK_ERROR':
      return 'Keine Verbindung. Prüfe dein Internet und versuch es erneut.';
    case 'PROFILE_API_SESSION_MISSING':
    case 'UNAUTHORIZED':
      return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.';
    default:
      return 'Etwas ist schiefgelaufen. Versuch es bitte noch einmal.';
  }
}

/**
 * Incremental parser for Server-Sent Events (streamed mentor replies). Feed it text chunks;
 * it calls onEvent({ event, data }) for every complete event with JSON data.
 */
export function createMentorSseParser(onEvent) {
  let buffer = '';
  function flush(block) {
    let event = 'message';
    const dataLines = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length === 0) return;
    let data;
    try {
      data = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }
    onEvent({ event, data });
  }
  return {
    push(chunk) {
      buffer += String(chunk).replace(/\r\n/g, '\n');
      let index = buffer.indexOf('\n\n');
      while (index !== -1) {
        flush(buffer.slice(0, index));
        buffer = buffer.slice(index + 2);
        index = buffer.indexOf('\n\n');
      }
    },
    end() {
      if (buffer.trim()) flush(buffer);
      buffer = '';
    },
  };
}

