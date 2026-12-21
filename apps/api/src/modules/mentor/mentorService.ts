import type { AuthUser } from '../../auth/types.js';
import { config as defaultConfig, type AppConfig } from '../../config/index.js';
import {
  createMentorWeeklyReviewRepository,
  type MentorWeeklyReviewRepository,
} from './weeklyReview/mentorWeeklyReviewRepository.js';
import {
  createMentorWeeklyReviewNotifier,
  createMentorWeeklyReviewService,
  type MentorWeeklyReviewService,
} from './weeklyReview/mentorWeeklyReviewService.js';
import {
  createMonetizationService,
  type MonetizationService,
} from '../monetization/monetizationService.js';
import { AppError } from '../../errors/appError.js';
import { addLocalDays, dateKey, localDateTimeToUtc, localParts } from '../profileStats/timezone.js';
import {
  createMentorReplyEngine,
  type MentorReplyEngine,
  type MentorReplyLogger,
} from './mentorReplyEngine.js';
import {
  createMentorRepository,
  type MentorConversationRecord,
  type MentorMessageRecord,
  type MentorRepository,
  type MentorSettingsRecord,
} from './mentorRepository.js';
import {
  grantMentorConsentRequestSchema,
  listMentorConversationsQuerySchema,
  listMentorMessagesQuerySchema,
  MENTOR_CONSENT_VERSION,
  mentorConversationIdSchema,
  mentorMessageFeedbackRequestSchema,
  mentorMessageIdSchema,
  renameMentorConversationRequestSchema,
  sendMentorMessageRequestSchema,
} from './mentorSchemas.js';
import { createMentorProvider } from './provider/createMentorProvider.js';
import { createMemoryExtractor } from './memory/mentorMemoryExtractor.js';
import { createConversationTitler, type MentorConversationTitler } from './mentorConversationTitler.js';
import { createDefaultMentorActionRegistry } from './tools/defaultRegistry.js';
import { createMentorActionRepository, type MentorActionRecord } from './actions/mentorActionRepository.js';
import {
  createMentorActionService,
  describeActionsForHistory,
  mapAction,
  type MentorActionService,
} from './actions/mentorActionService.js';
import { createMentorMemoryRepository } from './memory/mentorMemoryRepository.js';
import { updateMentorSettingsRequestSchema } from './memory/mentorMemorySchemas.js';
import {
  createMentorMemoryService,
  type MentorMemoryService,
} from './memory/mentorMemoryService.js';

export type MentorServiceConfig = Pick<
  AppConfig,
  | 'MENTOR_PROVIDER'
  | 'ANTHROPIC_API_KEY'
  | 'MENTOR_ANTHROPIC_MODEL'
  | 'MENTOR_ANTHROPIC_EFFORT'
  | 'MENTOR_MEMORY_MODEL'
  | 'MENTOR_MEMORY_MAX_ACTIVE'
  | 'MENTOR_PROVIDER_TIMEOUT_MS'
  | 'MENTOR_MAX_OUTPUT_TOKENS'
  | 'MENTOR_HISTORY_MESSAGES'
  | 'MENTOR_FREE_DAILY_LIMIT'
  | 'MENTOR_PREMIUM_DAILY_LIMIT'
  | 'MENTOR_BURST_LIMIT_PER_MINUTE'
  | 'MENTOR_QUOTA_TIME_ZONE'
  | 'MENTOR_WEEKLY_REVIEW_WEEKDAY'
  | 'MENTOR_WEEKLY_REVIEW_HOUR'
  | 'MENTOR_WEEKLY_REVIEW_BATCH'
>;

export type MentorServiceDependencies = {
  repository?: MentorRepository;
  replyEngine?: MentorReplyEngine;
  config?: MentorServiceConfig;
  now?: () => Date;
  logger?: MentorReplyLogger;
  memoryService?: MentorMemoryService;
  actionService?: MentorActionService;
  /** Runs work after the response; tests inject a collector to await it. */
  runInBackground?: (task: () => Promise<void>) => void;
  /** Grow Premium check (store subscription, trial or admin grant). */
  isPremium?: (userId: string) => Promise<boolean>;
  /** P4b: AI title for new conversations (default: Anthropic small model, mock keeps the derived title). */
  titler?: MentorConversationTitler;
  /** P3 weekly review storage and push (defaults: Postgres and Expo push). */
  weeklyReviewRepository?: MentorWeeklyReviewRepository;
  notifyWeeklyReview?: (userId: string, conversationId: string) => Promise<void>;
};

export type MentorTier = 'free' | 'premium';

export type MentorAccess = {
  tier: MentorTier;
  dailyLimit: number;
};

export type MentorService = ReturnType<typeof createMentorService>;

const TITLE_MAX_LENGTH = 60;
const BURST_WINDOW_MS = 60_000;

function toIso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapConversation(record: MentorConversationRecord) {
  return {
    id: record.id,
    title: record.title,
    last_message_at: toIso(record.last_message_at),
    created_at: toIso(record.created_at),
    updated_at: toIso(record.updated_at),
  };
}

function mapFeedback(record: MentorMessageRecord) {
  if (record.role !== 'assistant' || (record.feedback_rating !== 1 && record.feedback_rating !== -1)) return null;
  return {
    rating: record.feedback_rating === 1 ? 'up' as const : 'down' as const,
    reason: record.feedback_rating === -1 ? record.feedback_reason ?? null : null,
  };
}

function mapMessage(record: MentorMessageRecord, actions: MentorActionRecord[] = []) {
  return {
    id: record.id,
    conversation_id: record.conversation_id,
    role: record.role,
    content: record.content,
    created_at: toIso(record.created_at),
    feedback: mapFeedback(record),
    actions: actions.filter((action) => action.message_id === record.id).map(mapAction),
  };
}

function mapSettings(record: MentorSettingsRecord | null, access: MentorAccess) {
  const consentVersion = record?.consent_version ?? null;
  return {
    tier: access.tier,
    available: access.dailyLimit > 0,
    daily_limit: access.dailyLimit,
    consent_required_version: MENTOR_CONSENT_VERSION,
    has_consent: consentVersion === MENTOR_CONSENT_VERSION,
    consent_version: consentVersion,
    consented_at: toIso(record?.consented_at ?? null),
    memory_enabled: record?.memory_enabled ?? true,
    journal_access_enabled: record?.journal_access_enabled ?? false,
    notes_access_enabled: record?.notes_access_enabled ?? false,
    weekly_review_enabled: record?.weekly_review_enabled ?? true,
    persona: record?.persona ?? 'balanced',
  };
}

export function deriveConversationTitle(message: string): string {
  const firstLine = message.split('\n').find((line) => line.trim()) ?? message;
  const collapsed = firstLine.replace(/\s+/g, ' ').trim();
  if (collapsed.length <= TITLE_MAX_LENGTH) return collapsed;
  return `${collapsed.slice(0, TITLE_MAX_LENGTH - 1).trimEnd()}…`;
}

function messageNotFound(): AppError {
  return new AppError(404, 'MENTOR_MESSAGE_NOT_FOUND', 'Mentor message was not found.');
}

function conversationNotFound(): AppError {
  return new AppError(404, 'MENTOR_CONVERSATION_NOT_FOUND', 'Mentor conversation was not found.');
}

/**
 * Per-process sliding window against bursts. The daily quota in the database
 * stays the authoritative limit across instances.
 */
function createBurstLimiter(limit: number) {
  const hits = new Map<string, number[]>();
  return {
    tryAcquire(userId: string, nowMs: number): boolean {
      const recent = (hits.get(userId) ?? []).filter((timestamp) => nowMs - timestamp < BURST_WINDOW_MS);
      if (recent.length >= limit) {
        hits.set(userId, recent);
        return false;
      }
      recent.push(nowMs);
      hits.set(userId, recent);
      return true;
    },
    release(userId: string) {
      const recent = hits.get(userId);
      recent?.pop();
      if (recent && recent.length === 0) hits.delete(userId);
    },
  };
}

export function createMentorService(dependencies: MentorServiceDependencies = {}) {
  const config = dependencies.config ?? defaultConfig;
  const repository = dependencies.repository ?? createMentorRepository();
  const replyEngine = dependencies.replyEngine
    ?? createMentorReplyEngine(createMentorProvider(config), config, dependencies.logger);
  const now = dependencies.now ?? (() => new Date());
  const burstLimiter = createBurstLimiter(config.MENTOR_BURST_LIMIT_PER_MINUTE);
  const runInBackground = dependencies.runInBackground ?? ((task) => { void task(); });
  let monetization: MonetizationService | null = null;
  const isPremium = dependencies.isPremium
    ?? ((userId: string) => (monetization ??= createMonetizationService()).isPremium(userId));
  const actionService = dependencies.actionService ?? createMentorActionService({
    repository: createMentorActionRepository(),
    registry: createDefaultMentorActionRegistry({ timeZone: config.MENTOR_QUOTA_TIME_ZONE, now }),
    getAccessSettings: async (userId) => {
      const settings = await repository.getSettings(userId);
      return {
        journal_access_enabled: settings?.journal_access_enabled === true,
        notes_access_enabled: settings?.notes_access_enabled === true,
      };
    },
    logger: dependencies.logger,
  });
  const memoryService = dependencies.memoryService ?? createMentorMemoryService({
    repository: createMentorMemoryRepository(),
    extractor: createMemoryExtractor(config),
    maxActive: config.MENTOR_MEMORY_MAX_ACTIVE,
    timeZone: config.MENTOR_QUOTA_TIME_ZONE,
    timeoutMs: config.MENTOR_PROVIDER_TIMEOUT_MS,
    recordTokens: (userId, inputTokens, outputTokens) => repository.addTokenUsage(
      userId,
      dateKey(localParts(now(), config.MENTOR_QUOTA_TIME_ZONE)),
      inputTokens,
      outputTokens,
    ),
    logger: dependencies.logger,
    now,
  });

  let titler: MentorConversationTitler | null = dependencies.titler ?? null;
  const getTitler = () => (titler ??= createConversationTitler(config));

  /** Best effort, after the reply: never throws, never logs content. */
  async function retitleConversation(input: {
    userId: string;
    conversationId: string;
    derivedTitle: string;
    userMessage: string;
    assistantReply: string;
  }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.MENTOR_PROVIDER_TIMEOUT_MS);
    try {
      const activeTitler = getTitler();
      const result = await activeTitler.generate({
        userMessage: input.userMessage,
        assistantReply: input.assistantReply,
        signal: controller.signal,
      });
      if (result.inputTokens || result.outputTokens) {
        await repository.addTokenUsage(
          input.userId,
          dateKey(localParts(now(), config.MENTOR_QUOTA_TIME_ZONE)),
          result.inputTokens,
          result.outputTokens,
        );
      }
      if (result.title && result.title !== input.derivedTitle) {
        await repository.replaceDerivedTitle(input.userId, input.conversationId, input.derivedTitle, result.title);
      }
    } catch (error) {
      dependencies.logger?.warn(
        { error: error instanceof Error ? error.name : 'unknown' },
        'Mentor conversation title failed',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  let weeklyReview: MentorWeeklyReviewService | null = null;
  const getWeeklyReview = () => (weeklyReview ??= createMentorWeeklyReviewService({
    repository: dependencies.weeklyReviewRepository ?? createMentorWeeklyReviewRepository(),
    replyEngine,
    actionService,
    memoryService,
    isPremium,
    notify: dependencies.notifyWeeklyReview ?? createMentorWeeklyReviewNotifier(),
    config,
    now,
    logger: dependencies.logger,
  }));

  function usageWindow(instant: Date) {
    const today = localParts(instant, config.MENTOR_QUOTA_TIME_ZONE);
    return {
      usageDate: dateKey(today),
      resetsAt: localDateTimeToUtc(addLocalDays(today, 1), config.MENTOR_QUOTA_TIME_ZONE).toISOString(),
    };
  }

  function usagePayload(access: MentorAccess, used: number, resetsAt: string) {
    const limit = access.dailyLimit;
    return {
      tier: access.tier,
      used,
      limit,
      remaining: Math.max(limit - used, 0),
      resets_at: resetsAt,
      upgrade_available: access.tier === 'free',
    };
  }

  async function resolveAccess(userId: string): Promise<MentorAccess> {
    const premium = await isPremium(userId);
    return premium
      ? { tier: 'premium', dailyLimit: config.MENTOR_PREMIUM_DAILY_LIMIT }
      : { tier: 'free', dailyLimit: config.MENTOR_FREE_DAILY_LIMIT };
  }

  async function settingsPayload(userId: string, record: MentorSettingsRecord | null) {
    return mapSettings(record, await resolveAccess(userId));
  }

  async function requireConsent(userId: string) {
    const settings = await repository.getSettings(userId);
    if (!settings || settings.consent_version !== MENTOR_CONSENT_VERSION) {
      throw new AppError(403, 'MENTOR_CONSENT_REQUIRED', 'Please agree to the KI Mentor terms first.', {
        consent_required_version: MENTOR_CONSENT_VERSION,
      });
    }
    return settings;
  }

  async function requireConversation(userId: string, conversationIdValue: unknown) {
    const parsed = mentorConversationIdSchema.safeParse(conversationIdValue);
    if (!parsed.success) throw conversationNotFound();
    const conversation = await repository.findConversation(userId, parsed.data);
    if (!conversation) throw conversationNotFound();
    return conversation;
  }

  return {
    async getSettings(user: AuthUser) {
      return settingsPayload(user.id, await repository.getSettings(user.id));
    },

    async grantConsent(user: AuthUser, body: unknown) {
      const input = grantMentorConsentRequestSchema.parse(body);
      return settingsPayload(user.id, await repository.grantConsent(user.id, input.version));
    },

    async withdrawConsent(user: AuthUser) {
      return settingsPayload(user.id, await repository.withdrawConsent(user.id));
    },

    async updateSettings(user: AuthUser, body: unknown) {
      const input = updateMentorSettingsRequestSchema.parse(body);
      return settingsPayload(user.id, await repository.updateSettings(user.id, input));
    },

    memories: memoryService,

    /** P3: run by the ticker in server.ts behind MENTOR_WEEKLY_REVIEW_ENABLED. */
    weeklyReview: {
      tick: () => getWeeklyReview().tick(),
    },

    async confirmAction(user: AuthUser, actionId: unknown) {
      return actionService.confirm(user, actionId);
    },

    async rejectAction(user: AuthUser, actionId: unknown) {
      return actionService.reject(user, actionId);
    },

    async getUsage(user: AuthUser) {
      const window = usageWindow(now());
      const [access, used] = await Promise.all([
        resolveAccess(user.id),
        repository.getDailyUsage(user.id, window.usageDate),
      ]);
      return usagePayload(access, used, window.resetsAt);
    },

    async listConversations(user: AuthUser, query: unknown) {
      const input = listMentorConversationsQuerySchema.parse(query ?? {});
      const records = await repository.listConversations(user.id, input.limit + 1, input.page * input.limit);
      return {
        conversations: records.slice(0, input.limit).map(mapConversation),
        page: input.page,
        limit: input.limit,
        has_more: records.length > input.limit,
      };
    },

    async listMessages(user: AuthUser, conversationIdValue: unknown, query: unknown) {
      const conversation = await requireConversation(user.id, conversationIdValue);
      const input = listMentorMessagesQuerySchema.parse(query ?? {});
      const records = await repository.listMessages(user.id, conversation.id, input.limit + 1, input.before);
      if (!records) {
        throw new AppError(400, 'VALIDATION_ERROR', 'The message cursor is invalid.');
      }
      const page = records.slice(0, input.limit);
      const actions = await actionService.listForMessages(
        user.id,
        page.filter((message) => message.role === 'assistant').map((message) => message.id),
      );
      return {
        conversation: mapConversation(conversation),
        // Oldest first for direct rendering in the chat.
        messages: page.reverse().map((message) => mapMessage(message, actions)),
        has_more: records.length > input.limit,
      };
    },

    async renameConversation(user: AuthUser, conversationIdValue: unknown, body: unknown) {
      const conversation = await requireConversation(user.id, conversationIdValue);
      const input = renameMentorConversationRequestSchema.parse(body);
      const updated = await repository.renameConversation(user.id, conversation.id, input.title);
      if (!updated) throw conversationNotFound();
      return mapConversation(updated);
    },

    /** P4c: thumbs up/down on an own mentor reply (rating null removes it). */
    async setMessageFeedback(user: AuthUser, messageIdValue: unknown, body: unknown) {
      await requireConsent(user.id);
      const parsedId = mentorMessageIdSchema.safeParse(messageIdValue);
      if (!parsedId.success) throw messageNotFound();
      const input = mentorMessageFeedbackRequestSchema.parse(body);
      const rating = input.rating === 'up' ? 1 : input.rating === 'down' ? -1 : null;
      const updated = await repository.setMessageFeedback(user.id, parsedId.data, rating, input.reason ?? null);
      if (!updated) throw messageNotFound();
      return { message_id: updated.id, feedback: mapFeedback(updated) };
    },

    async deleteConversation(user: AuthUser, conversationIdValue: unknown) {
      const parsed = mentorConversationIdSchema.safeParse(conversationIdValue);
      if (!parsed.success || !(await repository.deleteConversation(user.id, parsed.data))) {
        throw conversationNotFound();
      }
    },

    async sendMessage(user: AuthUser, body: unknown, options: { onTextDelta?: (text: string) => void } = {}) {
      const input = sendMentorMessageRequestSchema.parse(body);
      const settings = await requireConsent(user.id);

      const conversation = input.conversation_id
        ? await requireConversation(user.id, input.conversation_id)
        : null;

      const access = await resolveAccess(user.id);
      if (access.dailyLimit === 0) {
        throw new AppError(402, 'MENTOR_PREMIUM_REQUIRED', 'The KI Mentor is part of Grow Premium.', {
          upgrade_available: true,
        });
      }

      const receivedAt = now();
      if (!burstLimiter.tryAcquire(user.id, receivedAt.getTime())) {
        throw new AppError(429, 'MENTOR_RATE_LIMITED', 'You are sending messages too quickly. Please wait a moment.');
      }

      const window = usageWindow(receivedAt);
      const used = await repository.consumeDailyQuota(
        user.id,
        window.usageDate,
        access.dailyLimit,
      );
      if (used === null) {
        burstLimiter.release(user.id);
        throw new AppError(429, 'MENTOR_DAILY_LIMIT_REACHED', 'You have reached today\'s mentor message limit.', {
          usage: usagePayload(access, access.dailyLimit, window.resetsAt),
          upgrade_available: access.tier === 'free',
        });
      }

      try {
        const history = conversation
          ? await repository.recentMessages(user.id, conversation.id, config.MENTOR_HISTORY_MESSAGES)
          : [];

        const historyActions = await actionService.listForMessages(
          user.id,
          history.filter((message) => message.role === 'assistant').map((message) => message.id),
        );
        const toolSession = actionService.hasTools()
          ? actionService.createToolSession(user.id, {
            journal_access_enabled: settings.journal_access_enabled === true,
            notes_access_enabled: settings.notes_access_enabled === true,
          })
          : null;

        const memories = settings.memory_enabled
          ? await memoryService.forPrompt(user.id).catch(() => [])
          : [];

        const reply = await replyEngine.generateReply({
          history: history.map((message) => {
            const note = describeActionsForHistory(
              historyActions.filter((action) => action.message_id === message.id),
            );
            return { role: message.role, content: note ? `${message.content}\n\n${note}` : message.content };
          }),
          userMessage: input.content,
          now: receivedAt,
          timeZone: config.MENTOR_QUOTA_TIME_ZONE,
          memories,
          persona: settings.persona ?? 'balanced',
          ...(toolSession ? { tools: toolSession.tools, onToolCall: toolSession.onToolCall } : {}),
          ...(options.onTextDelta ? { onTextDelta: options.onTextDelta } : {}),
        });

        const derivedTitle = deriveConversationTitle(input.content);
        const saved = await repository.saveExchange({
          userId: user.id,
          conversationId: conversation?.id ?? null,
          newConversationTitle: derivedTitle,
          userContent: input.content,
          userCreatedAt: receivedAt,
          assistant: {
            content: reply.content,
            promptVersion: reply.promptVersion,
            provider: reply.provider,
            model: reply.model,
            inputTokens: reply.inputTokens,
            outputTokens: reply.outputTokens,
          },
          usageDate: window.usageDate,
          proposedActions: toolSession?.proposals ?? [],
        });
        if (!saved) throw conversationNotFound();

        if (!conversation && !reply.crisisSignal) {
          runInBackground(() => retitleConversation({
            userId: user.id,
            conversationId: saved.conversation.id,
            derivedTitle,
            userMessage: input.content,
            assistantReply: reply.content,
          }));
        }

        if (settings.memory_enabled && !reply.crisisSignal) {
          runInBackground(() => memoryService.processExchange({
            userId: user.id,
            userMessage: input.content,
            assistantReply: reply.content,
            sourceMessageId: saved.userMessage.id,
          }));
        }

        return {
          conversation: mapConversation(saved.conversation),
          user_message: mapMessage(saved.userMessage),
          assistant_message: mapMessage(saved.assistantMessage, saved.actions),
          safety: { crisis_resources_shown: reply.crisisSignal },
          usage: usagePayload(access, used, window.resetsAt),
        };
      } catch (error) {
        // A failed reply must not cost the user a message.
        await repository.refundDailyQuota(user.id, window.usageDate).catch(() => undefined);
        burstLimiter.release(user.id);
        throw error;
      }
    },
  };
}
