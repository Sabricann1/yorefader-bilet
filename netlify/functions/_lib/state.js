const { getStore } = require('@netlify/blobs');

const STORE_NAME = 'bilet-data';
const STATE_KEY = 'state';

function emptyState() {
  return { seats: {}, requests: [] };
}

async function getState() {
  const store = getStore(STORE_NAME);
  const result = await store.getWithMetadata(STATE_KEY, { type: 'json', consistency: 'strong' });
  if (!result || result.data == null) {
    return { data: emptyState(), etag: null };
  }
  return { data: result.data, etag: result.etag };
}

// Atomic read-modify-write with optimistic-concurrency retry.
// mutateFn(draft) may mutate draft in place and optionally return
// { abort: true, reason } to cancel, or { info } to pass extra data back.
async function updateState(mutateFn, maxRetries = 8) {
  const store = getStore(STORE_NAME);
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const { data, etag } = await getState();
    const draft = JSON.parse(JSON.stringify(data));
    const outcome = mutateFn(draft) || {};
    if (outcome.abort) {
      return { ok: false, reason: outcome.reason };
    }
    const writeOpts = etag ? { onlyIfMatch: etag } : { onlyIfNew: true };
    const { modified } = await store.setJSON(STATE_KEY, draft, writeOpts);
    if (modified) {
      return { ok: true, data: draft, info: outcome.info };
    }
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 120));
  }
  return { ok: false, reason: 'conflict_retry_exhausted' };
}

module.exports = { getState, updateState, emptyState };
