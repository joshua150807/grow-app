// Every entry carries the complete target order for its scope, so only the
// newest pending entry matters. While one write is in flight, later drags
// replace each other instead of queueing one request per drag.
export function createReorderQueue({ persist, reload, isOwnerCurrent }) {
  let pending = [];
  let inFlight = null;
  let running = false;
  let generation = 0;

  async function drain() {
    if (running) return;
    running = true;
    const workerGeneration = generation;
    try {
      while (pending.length > 0 && workerGeneration === generation) {
        const entry = pending[0];
        inFlight = entry;
        try {
          await persist(entry);
          if (workerGeneration !== generation) return;
          if (pending[0] === entry) pending.shift();
        } catch (error) {
          if (workerGeneration !== generation) return;
          pending = [];
          generation += 1;
          if (isOwnerCurrent(entry.ownerId)) await reload(error, entry);
          return;
        } finally {
          if (inFlight === entry) inFlight = null;
        }
      }
    } finally {
      running = false;
      if (pending.length > 0) void drain();
    }
  }

  return {
    enqueue(entry) {
      pending = pending.filter(queued => queued === inFlight);
      pending.push(entry);
      void drain();
    },
    cancel() {
      pending = [];
      generation += 1;
    },
    get size() { return pending.length; },
  };
}
