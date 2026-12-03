export function createReorderQueue({ persist, reload, isOwnerCurrent }) {
  let pending = [];
  let running = false;
  let generation = 0;

  async function drain() {
    if (running) return;
    running = true;
    const workerGeneration = generation;
    try {
      while (pending.length > 0 && workerGeneration === generation) {
        const entry = pending[0];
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
        }
      }
    } finally {
      running = false;
      if (pending.length > 0) void drain();
    }
  }

  return {
    enqueue(entry) {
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
