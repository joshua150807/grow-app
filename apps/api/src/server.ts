import { buildApp } from './app.js';
import { config } from './config/index.js';
import { closeDb } from './db/client.js';
import { createChallengePointsGranter, createChallengeTicker } from './modules/community/challengeTicker.js';
import { createScheduledMessageDispatcher } from './modules/community/scheduledMessageService.js';

const app = buildApp();
let isShuttingDown = false;

// Scheduled community messages ("Nachricht planen"): a small poller in the API process.
// SKIP LOCKED in the claim query keeps several instances from sending a message twice.
const SCHEDULED_MESSAGE_POLL_MS = 30_000;
let scheduledMessageTimer: NodeJS.Timeout | null = null;
// C3: challenge chat messages and reminders; claims in SQL keep several instances from sending twice.
const CHALLENGE_TICK_MS = 5 * 60_000;
let challengeTimer: NodeJS.Timeout | null = null;
if (config.COMMUNITY_ENABLED) {
  const dispatcher = createScheduledMessageDispatcher({
    notifyNewMessage: (messageId) => app.communityNotifier.notifyNewMessage(messageId),
    log: (context, message) => app.log.warn(context, message),
  });
  scheduledMessageTimer = setInterval(() => {
    dispatcher.tick().catch((error) => app.log.error({ error }, 'community_scheduled_message_tick_failed'));
  }, SCHEDULED_MESSAGE_POLL_MS);
  scheduledMessageTimer.unref();

  const challengeTicker = createChallengeTicker({
    notifier: app.communityNotifier,
    log: (context, message) => app.log.warn(context, message),
    points: createChallengePointsGranter(),
  });
  challengeTimer = setInterval(() => {
    challengeTicker.tick().catch((error) => app.log.error({ error }, 'community_challenge_tick_failed'));
  }, CHALLENGE_TICK_MS);
  challengeTimer.unref();
}

app.addHook('onClose', async () => {
  if (scheduledMessageTimer) clearInterval(scheduledMessageTimer);
  if (challengeTimer) clearInterval(challengeTimer);
  await closeDb();
});

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  try {
    app.log.info({ signal }, 'Shutting down Grow backend');
    await app.close();
  } catch (error) {
    app.log.error({ error, signal }, 'Failed to shut down Grow backend');
    process.exitCode = 1;
  }
}

process.once('SIGINT', () => {
  void shutdown('SIGINT');
});

process.once('SIGTERM', () => {
  void shutdown('SIGTERM');
});

try {
  await app.listen({
    host: config.HOST,
    port: config.PORT,
  });
} catch (error) {
  app.log.error({ error }, 'Failed to start Grow backend');
  process.exitCode = 1;
  await shutdown('LISTEN_ERROR');
}
