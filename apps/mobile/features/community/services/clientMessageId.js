let fallbackCounter = 0;

function randomSegment(random) {
  return Math.floor(random() * Number.MAX_SAFE_INTEGER).toString(36);
}

/**
 * Idempotency key for sending messages. Retries reuse the same id so the backend
 * stores a message only once. Matches the backend schema: 8-128 chars of [A-Za-z0-9:_-].
 * Hermes may lack crypto.randomUUID, so a time/counter/random fallback is used.
 */
export function createClientMessageId({
  cryptoImpl = globalThis.crypto,
  now = Date.now,
  random = Math.random,
  nextCounter,
} = {}) {
  if (typeof cryptoImpl?.randomUUID === 'function') {
    const runtimeId = String(cryptoImpl.randomUUID()).trim();

    if (/^[A-Za-z0-9:_-]{8,128}$/.test(runtimeId)) {
      return runtimeId;
    }
  }

  const counter = nextCounter ? nextCounter() : ++fallbackCounter;
  const id = [
    'cm',
    Math.max(0, Number(now()) || 0).toString(36),
    Math.max(0, Number(counter) || 0).toString(36),
    randomSegment(random),
    randomSegment(random),
    randomSegment(random),
  ].join('-');

  return id.slice(0, 128);
}
