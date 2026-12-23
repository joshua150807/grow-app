import { createExpoPushClient, type ExpoPushClient, type ExpoPushMessage } from './expoPushClient.js';
import { createPushRepository, type PushRecipient, type PushRepository } from './pushRepository.js';
import { isStoryReaction } from '../social/storySchemas.js';
import { extractMentions } from '../social/mentions.js';
import type { MessagePushContext, MessagePushRecipient } from './pushRepository.js';
import { imageFallbackText } from './chatImages.js';
import { voiceFallbackText } from './chatVoice.js';

export type CommunityNotifier = {
  notifyNewMessage(messageId: string): Promise<void>;
  /** B2a: "… hat mit ❤️ auf deine Nachricht reagiert" to the author of the message. */
  notifyReaction(messageId: string, actorId: string, emoji: string): Promise<void>;
  notifyFriendRequestReceived(senderId: string, recipientId: string): Promise<void>;
  notifyFriendRequestAccepted(accepterId: string, requesterId: string): Promise<void>;
  notifyNewReport(reportId: string): Promise<void>;
  /** Admin/CEO alert: an upload landed in the social moderation queue. */
  notifyModerationQueued(decision: 'pending_review' | 'blocked'): Promise<void>;
  /** Social-Profil pushes (S14). Likes are not pushed one by one (scope); callers pass them anyway. */
  notifySocialActivity(event: SocialActivityEvent): Promise<void>;
  /** B7: "… gefällt deine Notiz" (only the first like of a person per note). */
  notifyNoteLike(actorId: string, recipientId: string): Promise<void>;
  /** C3: "@kevin fordert dich heraus: „10k Woche“" to each invitee. */
  notifyChallengeInvite(challengeId: string, inviterId: string, title: string, inviteeIds: string[]): Promise<void>;
  /** C3: "@anna hat das Ziel erreicht" to the challenge chat (same rules as chat pushes). */
  notifyChallengeGoal(event: { challengeId: string; conversationId: string; title: string; achieverId: string; achieverUsername: string }): Promise<void>;
  /** C3: evening reminder for a daily goal that is still open. */
  notifyChallengeReminder(event: { challengeId: string; userId: string; title: string; body: string }): Promise<void>;
  /** C4: result the morning after the end ("geschafft", place, Grow Points). */
  notifyChallengeResult(event: { challengeId: string; userId: string; title: string; body: string }): Promise<void>;
  /** C4: a challenge was cancelled (creator, admin or after a report). */
  notifyChallengeCancelled(challengeId: string, title: string, userIds: string[]): Promise<void>;
  /** Creator-System: new applications and videos for the admins, decisions for the creator. */
  notifyCreator(event: CreatorPushEvent): Promise<void>;
};

export type CreatorPushEvent =
  | { type: 'application_submitted' }
  | { type: 'video_submitted' }
  | { type: 'application_decided'; userId: string; decision: 'approved' | 'rejected' }
  | { type: 'video_decided'; userId: string; decision: 'approved' | 'rejected'; title: string }
  | { type: 'creator_suspended'; userId: string; suspended: boolean };

/** Push texts for the creator events (no content of the application or the reason). */
export function creatorPushText(event: CreatorPushEvent): { title: string; body: string } {
  switch (event.type) {
    case 'application_submitted':
      return { title: 'Neuer Creator-Antrag', body: 'Ein Creator-Antrag wartet im Dashboard auf Prüfung.' };
    case 'video_submitted':
      return { title: 'Neues Creator-Video', body: 'Ein Creator-Video wartet im Dashboard auf Freigabe.' };
    case 'application_decided':
      return event.decision === 'approved'
        ? { title: 'Du bist jetzt Creator 🎉', body: 'Dein Antrag wurde angenommen. Du kannst jetzt Videos hochladen.' }
        : { title: 'Dein Creator-Antrag', body: 'Dein Antrag wurde leider abgelehnt. Die Begründung findest du in der App.' };
    case 'video_decided':
      return event.decision === 'approved'
        ? { title: 'Dein Video ist live', body: truncatePushText(`„${event.title}“ ist jetzt im Feed.`) }
        : { title: 'Dein Video wurde nicht freigegeben', body: truncatePushText(`„${event.title}“: Die Begründung findest du in der App.`) };
    case 'creator_suspended':
      return event.suspended
        ? { title: 'Creator-Zugang gesperrt', body: 'Dein Creator-Zugang wurde vorübergehend gesperrt.' }
        : { title: 'Creator-Zugang wieder aktiv', body: 'Du kannst wieder Videos hochladen.' };
  }
}

export type SocialActivityEvent =
  | { type: 'like'; actorId: string; recipientId: string; postId: string }
  | { type: 'comment'; actorId: string; recipientId: string; postId: string; commentId: string }
  | { type: 'follow'; actorId: string; recipientId: string }
  | { type: 'follow_request'; actorId: string; recipientId: string }
  | { type: 'follow_accepted'; actorId: string; recipientId: string }
  | { type: 'tag'; actorId: string; recipientId: string; postId: string }
  | { type: 'mention'; actorId: string; recipientId: string; postId: string; commentId?: string }
  | { type: 'story_mention'; actorId: string; recipientId: string; storyId: string }
  | { type: 'story_answer'; actorId: string; recipientId: string; storyId: string };

const SOCIAL_PUSH: Record<Exclude<SocialActivityEvent['type'], 'like'>, { title: string; body: (name: string, event: SocialActivityEvent) => string }> = {
  comment: { title: 'Neuer Kommentar', body: (name) => `${name} hat deinen Beitrag kommentiert.` },
  follow: { title: 'Neuer Follower', body: (name) => `${name} folgt dir jetzt.` },
  follow_request: { title: 'Neue Follow-Anfrage', body: (name) => `${name} möchte dir folgen.` },
  follow_accepted: { title: 'Anfrage angenommen', body: (name) => `${name} hat deine Follow-Anfrage angenommen.` },
  tag: { title: 'Neue Markierung', body: (name) => `${name} hat dich in einem Beitrag markiert.` },
  mention: {
    title: 'Neue Erwähnung',
    body: (name, event) => `${name} hat dich in einem ${'commentId' in event && event.commentId ? 'Kommentar' : 'Beitrag'} erwähnt.`,
  },
  story_mention: { title: 'Neue Erwähnung', body: (name) => `${name} hat dich in einer Story erwähnt.` },
  // No answer text in the push: the author reads it in the app.
  story_answer: { title: 'Neue Antwort', body: (name) => `${name} hat auf deine Frage in der Story geantwortet.` },
};

type Log = (context: Record<string, unknown>, message: string) => void;

export const PUSH_BODY_MAX_LENGTH = 100;

const REASON_LABELS: Record<string, string> = {
  spam: 'Spam',
  harassment: 'Beleidigung',
  hate: 'Hass',
  sexual: 'Sexuelle Inhalte',
  violence: 'Gewalt',
  self_harm: 'Selbstverletzung',
  other: 'Sonstiges',
};

const TARGET_LABELS: Record<string, string> = {
  user: 'Profil',
  message: 'Nachricht',
  conversation: 'Chat',
  post: 'Beitrag',
  comment: 'Kommentar',
  story: 'Story',
  note: 'Notiz',
};

/** Story replies (S18a): "reagierte auf deine Story: 🔥" or the reply text. */
export function storyReplyPushText(body: string | null): string {
  const text = (body ?? '').trim();
  if (isStoryReaction(text)) return `hat auf deine Story reagiert: ${text}`;
  return `hat auf deine Story geantwortet: ${truncatePushText(text, PUSH_BODY_MAX_LENGTH - 32)}`;
}

export function truncatePushText(value: string, max = PUSH_BODY_MAX_LENGTH): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * B2b: members on "Erwähnungen" only get messages that mention them (@name) or answer one
 * of their messages. Everyone else on "all" gets every message.
 */
export function filterByNotifyLevel(context: Pick<MessagePushContext, 'body' | 'reply_to_sender_id'>, recipients: MessagePushRecipient[]): MessagePushRecipient[] {
  const mentioned = new Set(extractMentions(context.body ?? ''));
  return recipients.filter((recipient) => recipient.notify_level !== 'mentions'
    || (recipient.username && mentioned.has(recipient.username.toLowerCase()))
    || (context.reply_to_sender_id && context.reply_to_sender_id === recipient.user_id));
}

function at(username: string | null) {
  return username ? `@${username}` : 'Jemand';
}

/**
 * Sends community pushes. Never throws: every call is fire-and-forget from the routes,
 * so failures are logged and swallowed. Invalid device tokens are deleted.
 */
export function createCommunityNotifier(
  repository: PushRepository = createPushRepository(),
  client: ExpoPushClient = createExpoPushClient(),
  warn: Log = () => undefined,
): CommunityNotifier {
  async function deliver(recipients: PushRecipient[], build: (recipient: PushRecipient) => Omit<ExpoPushMessage, 'to'>) {
    const unique = new Map(recipients.map((recipient) => [recipient.token, recipient]));
    if (unique.size === 0) return;
    const messages = [...unique.values()].map((recipient) => ({ to: recipient.token, sound: 'default' as const, ...build(recipient) }));
    const result = await client.send(messages);
    if (result.invalidTokens.length) await repository.deleteTokens(result.invalidTokens);
    if (result.failed) warn({ event: 'community_push_partial_failure', failed: result.failed, sent: result.sent }, 'Some community pushes failed');
  }

  async function safely(event: string, operation: () => Promise<void>) {
    try {
      await operation();
    } catch {
      warn({ event, category: 'push_error' }, 'Community push could not be sent');
    }
  }

  return {
    notifyNewMessage: (messageId) => safely('community_push_message_failed', async () => {
      const context = await repository.getMessageContext(messageId);
      if (!context) return;
      const recipients = filterByNotifyLevel(context, await repository.getMessageRecipients(context.conversation_id, context.sender_id));
      // B8: a request the recipient deleted stays silent.
      if (context.request_status === 'declined') return;
      if (context.request_status === 'pending') {
        // Only the requester can write into an open request, so every recipient is the one asked.
        // B8: one push per request; further messages wait in the request without a push.
        if ((context.request_message_index ?? 1) > 1) return;
        await deliver(recipients, () => ({
          title: 'Neue Nachrichtenanfrage',
          body: `${at(context.sender_username)} möchte dir eine Nachricht senden.`,
          data: { type: 'message_request', conversation_id: context.conversation_id },
          channelId: 'messages',
          priority: 'high',
        }));
        return;
      }
      const text = context.kind === 'video_share' ? 'hat ein Video geteilt'
        : context.kind === 'post_share' ? 'hat einen Beitrag geteilt'
        : context.kind === 'story_reply' ? storyReplyPushText(context.body)
        : context.kind === 'image' ? (context.body ? `📷 ${truncatePushText(context.body)}` : imageFallbackText(context.image_count))
        : context.kind === 'voice' ? voiceFallbackText(context.voice_duration_ms)
        : context.kind === 'gif' ? (context.body === 'Sticker' ? 'hat einen Sticker gesendet' : 'hat ein GIF gesendet')
        : context.note_reply ? `Antwort auf deine Notiz: ${truncatePushText(context.body ?? '', 70)}`
        : truncatePushText(context.body ?? '');
      const isGroup = context.conversation_type === 'group';

      await deliver(recipients, () => ({
        title: isGroup ? context.conversation_title ?? 'Gruppe' : at(context.sender_username),
        body: isGroup ? `${at(context.sender_username)}: ${text}` : text,
        data: { type: 'chat_message', conversation_id: context.conversation_id },
        channelId: 'messages',
        priority: 'high',
      }));
    }),

    notifyReaction: (messageId, actorId, emoji) => safely('community_push_reaction_failed', async () => {
      const context = await repository.getReactionContext(messageId, actorId);
      if (!context) return;
      const recipients = await repository.getReactionRecipients(context.conversation_id, context.recipient_id, actorId);
      if (!recipients.length) return;
      const quoted = context.kind === 'video_share' ? 'dein Video'
        : context.kind === 'post_share' ? 'deinen geteilten Beitrag'
        : context.kind === 'image' && !context.body ? 'dein Foto'
        : context.kind === 'voice' ? 'deine Sprachnachricht'
        : context.kind === 'gif' ? (context.body === 'Sticker' ? 'deinen Sticker' : 'dein GIF')
        : context.body ? `„${truncatePushText(context.body, 40)}“` : 'deine Nachricht';
      const text = `${at(context.actor_username)} hat mit ${emoji} auf ${quoted} reagiert`;
      const isGroup = context.conversation_type === 'group';
      await deliver(recipients, () => ({
        title: isGroup ? context.conversation_title ?? 'Gruppe' : at(context.actor_username),
        body: text,
        data: { type: 'chat_message', conversation_id: context.conversation_id },
        channelId: 'messages',
      }));
    }),

    notifyFriendRequestReceived: (senderId, recipientId) => safely('community_push_friend_request_failed', async () => {
      const recipients = await repository.getUserTokensUnlessBlocked(recipientId, senderId);
      if (!recipients.length) return;
      const username = await repository.getUsername(senderId);
      await deliver(recipients, () => ({
        title: 'Neue Freundschaftsanfrage',
        body: `${at(username)} möchte mit dir befreundet sein.`,
        data: { type: 'friend_request', user_id: senderId },
        channelId: 'social',
      }));
    }),

    notifyFriendRequestAccepted: (accepterId, requesterId) => safely('community_push_friend_accepted_failed', async () => {
      const recipients = await repository.getUserTokensUnlessBlocked(requesterId, accepterId);
      if (!recipients.length) return;
      const username = await repository.getUsername(accepterId);
      await deliver(recipients, () => ({
        title: 'Neuer Freund',
        body: `${at(username)} hat deine Anfrage angenommen.`,
        data: { type: 'friend_accepted', user_id: accepterId },
        channelId: 'social',
      }));
    }),

    // Admin/CEO alert for the 24h moderation promise. No reported content in the push.
    notifyNewReport: (reportId) => safely('community_push_report_failed', async () => {
      const report = await repository.getReportContext(reportId);
      if (!report) return;
      const recipients = await repository.getAdminTokens();
      await deliver(recipients, () => ({
        title: 'Neue Meldung',
        body: `${TARGET_LABELS[report.target_type] ?? 'Inhalt'} gemeldet: ${REASON_LABELS[report.reason] ?? 'Sonstiges'}`,
        data: { type: 'admin_report', report_id: report.id },
        channelId: 'moderation',
        priority: 'high',
      }));
    }),

    notifySocialActivity: (event) => safely('social_push_activity_failed', async () => {
      // Likes are bundled in the activity list instead of being pushed one by one.
      if (event.type === 'like' || event.actorId === event.recipientId) return;
      const recipients = await repository.getUserTokensUnlessBlocked(event.recipientId, event.actorId);
      if (!recipients.length) return;
      const username = await repository.getUsername(event.actorId);
      const copy = SOCIAL_PUSH[event.type];
      await deliver(recipients, () => ({
        title: copy.title,
        // No comment text in the push: it may still be under review.
        body: copy.body(at(username), event),
        data: {
          type: `social_${event.type}`,
          user_id: event.actorId,
          ...('postId' in event ? { post_id: event.postId } : {}),
          ...('storyId' in event ? { story_id: event.storyId } : {}),
        },
        channelId: 'social',
      }));
    }),

    notifyNoteLike: (actorId, recipientId) => safely('community_push_note_like_failed', async () => {
      if (actorId === recipientId) return;
      const recipients = await repository.getUserTokensUnlessBlocked(recipientId, actorId);
      if (!recipients.length) return;
      const username = await repository.getUsername(actorId);
      await deliver(recipients, () => ({
        title: 'Deine Notiz',
        body: `${at(username)} gefällt deine Notiz.`,
        data: { type: 'note_like', user_id: actorId },
        channelId: 'social',
      }));
    }),

    notifyChallengeInvite: (challengeId, inviterId, title, inviteeIds) => safely('community_push_challenge_invite_failed', async () => {
      const username = await repository.getUsername(inviterId);
      for (const inviteeId of inviteeIds) {
        if (inviteeId === inviterId) continue;
        const recipients = await repository.getUserTokensUnlessBlocked(inviteeId, inviterId);
        await deliver(recipients, () => ({
          title: 'Neue Challenge',
          body: `${at(username)} fordert dich heraus: „${truncatePushText(title, 60)}“`,
          data: { type: 'challenge_invite', challenge_id: challengeId },
          channelId: 'social',
        }));
      }
    }),

    notifyChallengeGoal: (event) => safely('community_push_challenge_goal_failed', async () => {
      const recipients = (await repository.getMessageRecipients(event.conversationId, event.achieverId))
        .filter((recipient) => recipient.notify_level !== 'mentions');
      await deliver(recipients, () => ({
        title: `🏆 ${truncatePushText(event.title, 60)}`,
        body: `${at(event.achieverUsername)} hat das Ziel erreicht! 🎉`,
        data: { type: 'challenge_goal', challenge_id: event.challengeId, conversation_id: event.conversationId },
        channelId: 'social',
      }));
    }),

    notifyChallengeReminder: (event) => safely('community_push_challenge_reminder_failed', async () => {
      const recipients = await repository.getUserTokens(event.userId);
      await deliver(recipients, () => ({
        title: `🏆 ${truncatePushText(event.title, 60)}`,
        body: event.body,
        data: { type: 'challenge_reminder', challenge_id: event.challengeId },
        channelId: 'social',
      }));
    }),

    notifyChallengeResult: (event) => safely('community_push_challenge_result_failed', async () => {
      const recipients = await repository.getUserTokens(event.userId);
      await deliver(recipients, () => ({
        title: `🏁 ${truncatePushText(event.title, 60)}`,
        body: event.body,
        data: { type: 'challenge_result', challenge_id: event.challengeId },
        channelId: 'social',
      }));
    }),

    notifyChallengeCancelled: (challengeId, title, userIds) => safely('community_push_challenge_cancelled_failed', async () => {
      for (const userId of userIds) {
        const recipients = await repository.getUserTokens(userId);
        await deliver(recipients, () => ({
          title: 'Challenge abgesagt',
          body: `„${truncatePushText(title, 60)}“ findet nicht statt.`,
          data: { type: 'challenge_cancelled', challenge_id: challengeId },
          channelId: 'social',
        }));
      }
    }),

    // No content and no user in the push, only that the queue needs a look.
    notifyModerationQueued: (decision) => safely('social_push_moderation_failed', async () => {
      const recipients = await repository.getAdminTokens();
      await deliver(recipients, () => ({
        title: decision === 'blocked' ? 'Inhalt automatisch blockiert' : 'Inhalt zur Prüfung',
        body: decision === 'blocked'
          ? 'Die KI-Prüfung hat einen Upload blockiert. Bitte im Dashboard prüfen.'
          : 'Ein Upload wartet auf Freigabe im Dashboard.',
        data: { type: 'admin_moderation', decision },
        channelId: 'moderation',
        priority: 'high',
      }));
    }),

    notifyCreator: (event) => safely('creator_push_failed', async () => {
      const text = creatorPushText(event);
      if (event.type === 'application_submitted' || event.type === 'video_submitted') {
        await deliver(await repository.getAdminTokens(), () => ({
          ...text,
          data: { type: 'admin_creator', event: event.type },
          channelId: 'moderation',
          priority: 'high',
        }));
        return;
      }
      await deliver(await repository.getUserTokens(event.userId), () => ({
        ...text,
        data: { type: 'creator', event: event.type },
      }));
    }),
  };
}

/** No-op notifier for tests and environments without push. */
export const silentNotifier: CommunityNotifier = {
  notifyNewMessage: async () => undefined,
  notifyReaction: async () => undefined,
  notifyFriendRequestReceived: async () => undefined,
  notifyFriendRequestAccepted: async () => undefined,
  notifyNewReport: async () => undefined,
  notifyModerationQueued: async () => undefined,
  notifySocialActivity: async () => undefined,
  notifyNoteLike: async () => undefined,
  notifyChallengeInvite: async () => undefined,
  notifyChallengeGoal: async () => undefined,
  notifyChallengeReminder: async () => undefined,
  notifyChallengeResult: async () => undefined,
  notifyChallengeCancelled: async () => undefined,
  notifyCreator: async () => undefined,
};
