import { getCurrentUserId } from '../../../services/authUser';
import { supabase } from '../../../services/supabaseClient';
import { createReorderQueue } from './reorderQueue';

const queues = new Map();
let currentOwnerId = null;
let authSubscription = null;

function cancelAll() {
  queues.forEach(queue => queue.cancel());
  queues.clear();
}

function ensureAuthSubscription() {
  if (authSubscription) return;
  const { data: { subscription } = {} } = supabase.auth.onAuthStateChange((_event, session) => {
    const nextOwnerId = session?.user?.id ?? null;
    if (currentOwnerId !== nextOwnerId) cancelAll();
    currentOwnerId = nextOwnerId;
  });
  authSubscription = subscription ?? { unsubscribe() {} };
}

export async function enqueueOwnerScopedReorder({ scope, payload, persist, reload, onError }) {
  ensureAuthSubscription();
  const ownerId = await getCurrentUserId();
  if (!ownerId || (currentOwnerId && currentOwnerId !== ownerId)) return false;
  currentOwnerId = ownerId;

  const queueKey = `${ownerId}:${scope}`;
  let queue = queues.get(queueKey);
  if (!queue) {
    queue = createReorderQueue({
      persist: entry => entry.persist(entry.payload, entry.ownerId),
      isOwnerCurrent: entryOwnerId => currentOwnerId === entryOwnerId,
      reload: async (error, entry) => {
        entry.onError?.(error);
        await entry.reload(error, entry.ownerId, entry.payload);
      },
    });
    queues.set(queueKey, queue);
  }

  queue.enqueue({ ownerId, payload, persist, reload, onError });
  return true;
}

export function __resetReorderCoordinatorForTests() {
  cancelAll();
  currentOwnerId = null;
  authSubscription?.unsubscribe?.();
  authSubscription = null;
}

