import { getStore } from '@netlify/blobs';

const STORE_NAME = 'bilet-data';
const STATE_KEY = 'state';

function emptyState() {
  return { seats: {}, requests: [], auditLog: [] };
}

const MAX_AUDIT_LOG = 500;

// Appends an entry to draft.auditLog (creating it if missing) and trims
// it to the most recent MAX_AUDIT_LOG entries. Call from inside an
// updateState mutateFn.
function logAction(draft, { action, by, code, name, seats, requestId, detail }) {
  if (!Array.isArray(draft.auditLog)) draft.auditLog = [];
  draft.auditLog.push({
    ts: new Date().toISOString(),
    action,
    by: by || 'bilinmiyor',
    code: code || null,
    name: name || null,
    seats: seats || null,
    requestId: requestId || null,
    detail: detail || null,
  });
  if (draft.auditLog.length > MAX_AUDIT_LOG) {
    draft.auditLog.splice(0, draft.auditLog.length - MAX_AUDIT_LOG);
  }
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
      return { ok: false, reason: outcome.reason, info: outcome.info };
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

export { getState, updateState, emptyState, logAction };
