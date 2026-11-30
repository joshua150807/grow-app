export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK_SIZE = 100;
const REQUEST_TIMEOUT_MS = 10_000;

export type ExpoPushMessage = {
  to: string;
  title?: string;
  body?: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  channelId?: string;
  priority?: 'default' | 'normal' | 'high';
};

export type ExpoPushResult = {
  sent: number;
  failed: number;
  invalidTokens: string[];
};

export type ExpoPushClient = {
  send(messages: ExpoPushMessage[]): Promise<ExpoPushResult>;
};

type FetchLike = (url: string, init: Record<string, unknown>) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

type Ticket = { status?: string; details?: { error?: string } };

/**
 * Minimal Expo Push API client (no SDK dependency). Sends in chunks of 100 and reports
 * tokens Expo marks as DeviceNotRegistered so callers can delete them.
 */
export function createExpoPushClient({
  accessToken = process.env.EXPO_ACCESS_TOKEN,
  fetchImpl = globalThis.fetch as unknown as FetchLike,
}: { accessToken?: string; fetchImpl?: FetchLike } = {}): ExpoPushClient {
  return {
    async send(messages) {
      const result: ExpoPushResult = { sent: 0, failed: 0, invalidTokens: [] };

      for (let start = 0; start < messages.length; start += CHUNK_SIZE) {
        const chunk = messages.slice(start, start + CHUNK_SIZE);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

        try {
          const response = await fetchImpl(EXPO_PUSH_URL, {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Accept-Encoding': 'gzip, deflate',
              'Content-Type': 'application/json',
              ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            },
            body: JSON.stringify(chunk),
            signal: controller.signal,
          });

          if (!response.ok) {
            result.failed += chunk.length;
            continue;
          }

          const payload = await response.json() as { data?: Ticket[] };
          const tickets = Array.isArray(payload?.data) ? payload.data : [];
          chunk.forEach((message, index) => {
            const ticket = tickets[index];
            if (ticket?.status === 'ok') {
              result.sent += 1;
              return;
            }
            result.failed += 1;
            if (ticket?.details?.error === 'DeviceNotRegistered') result.invalidTokens.push(message.to);
          });
        } catch {
          result.failed += chunk.length;
        } finally {
          clearTimeout(timeout);
        }
      }

      return result;
    },
  };
}
