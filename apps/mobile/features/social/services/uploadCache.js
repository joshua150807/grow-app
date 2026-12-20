/**
 * S22h: uploads that start early and run in the background. The editors start an upload as soon as
 * the file is final (a video, a camera photo, the photos of a post on the caption step) and take
 * the result on share. Each entry is keyed (one per file) and carries a signature of the edit; a
 * new signature replaces the old upload. Uploads that are dropped, or that finish after being
 * dropped, are deleted on the server.
 *
 * `upload(item)` resolves with { id, ... }; `remove(id)` deletes an unused upload (errors ignored).
 */
export function createUploadCache({ upload, remove }) {
  const entries = new Map();

  const discard = (entry) => {
    entry.dropped = true;
    if (entry.result) {
      Promise.resolve()
        .then(() => remove(entry.result.id))
        .catch(() => null);
    }
  };

  const begin = (key, sig, item) => {
    const entry = { sig, dropped: false, failed: false, result: null, promise: null };
    entry.promise = Promise.resolve()
      .then(() => upload(item))
      .then((result) => {
        entry.result = result;
        // Dropped while it was running: nobody will use it.
        if (entry.dropped) discard(entry);
        return result;
      }, (error) => {
        entry.failed = true;
        throw error;
      });
    // Background uploads must not report unhandled rejections; `get` reports the error.
    entry.promise.catch(() => null);
    entries.set(key, entry);
    return entry;
  };

  return {
    /** Starts an upload unless one for the same key and signature is running or done. */
    start(key, sig, item) {
      const current = entries.get(key);
      if (current && current.sig === sig && !current.failed) return;
      if (current) discard(current);
      begin(key, sig, item);
    },

    /**
     * The upload for this key and signature: waits for a running one, starts it otherwise. A
     * background upload that failed is tried once more here, so its error reaches the user.
     */
    async get(key, sig, item) {
      let entry = entries.get(key);
      if (entry && (entry.sig !== sig || entry.failed)) {
        discard(entry);
        entry = null;
      }
      if (!entry) entry = begin(key, sig, item);
      try {
        return await entry.promise;
      } catch (error) {
        if (entries.get(key) === entry) entries.delete(key);
        throw error;
      }
    },

    has(key, sig) {
      const entry = entries.get(key);
      return Boolean(entry && entry.sig === sig && !entry.failed);
    },

    /** Drops one upload (deleted on the server once it exists). */
    drop(key) {
      const entry = entries.get(key);
      if (!entry) return;
      entries.delete(key);
      discard(entry);
    },

    /** Drops every upload except the given keys. */
    dropExcept(keys = []) {
      const keep = new Set(keys);
      for (const key of [...entries.keys()]) if (!keep.has(key)) this.drop(key);
    },

    dropAll() {
      this.dropExcept([]);
    },

    /** After a successful share: the used uploads belong to the post/story now, the rest go. */
    commit(usedKeys = []) {
      const used = new Set(usedKeys);
      for (const [key, entry] of [...entries.entries()]) {
        entries.delete(key);
        if (!used.has(key)) discard(entry);
      }
    },
  };
}
