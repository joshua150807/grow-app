import { buildApp } from './app.js';
import { config } from './config/index.js';
import { closeDb } from './db/client.js';
import { createScheduledMessageDispatcher } from './modules/community/scheduledMessageService.js';

const app = buildApp();
let isShuttingDown = false;

// Scheduled community messages ("Nachricht planen"): a small poller in the API process.
// SKIP LOCKED in the claim query keeps several instances from sending a message twice.
const SCHEDULED_MESSAGE_POLL_MS = 30_000;
let scheduledMessageTimer: NodeJS.Timeout | null = null;
if (config.COMMUNITY_ENABLED) {
  const dispatcher = createScheduledMessageDispatcher({
    notifyNewMessage: (messageId) => app.communityNotifier.notifyNewMessage(messageId),
    log: (context, message) => app.log.warn(context, message),
  });
  scheduledMessageTimer = setInterval(() => {
    dispatcher.tick().catch((error) => app.log.error({ error }, 'community_scheduled_message_tick_failed'));
  }, SCHEDULED_MESSAGE_POLL_MS);
  scheduledMessageTimer.unref();
}

app.addHook('onClose', async () => {
  if (scheduledMessageTimer) clearInterval(scheduledMessageTimer);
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
