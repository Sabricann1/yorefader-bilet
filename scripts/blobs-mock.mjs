// In-memory mock of @netlify/blobs for local testing, honoring the
// onlyIfMatch/onlyIfNew optimistic-concurrency semantics our code relies on.
const memStore = new Map(); // key -> { data, etag }
let etagCounter = 0;

export function getStore(_name) {
  return {
    async getWithMetadata(key, _opts) {
      const entry = memStore.get(key);
      if (!entry) return { data: null, etag: undefined };
      return { data: JSON.parse(JSON.stringify(entry.data)), etag: entry.etag };
    },
    async setJSON(key, value, opts = {}) {
      const existing = memStore.get(key);
      if (opts.onlyIfNew && existing) {
        return { modified: false };
      }
      if (opts.onlyIfMatch) {
        if (!existing || existing.etag !== opts.onlyIfMatch) {
          return { modified: false };
        }
      }
      const etag = `etag-${++etagCounter}`;
      memStore.set(key, { data: JSON.parse(JSON.stringify(value)), etag });
      return { modified: true, etag };
    },
  };
}
