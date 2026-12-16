// Local sanity test: mocks @netlify/blobs with an in-memory store that
// honors onlyIfMatch/onlyIfNew semantics, then exercises reserve + admin
// approve/reject flows through the real function handlers.

const Module = require('module');
const assert = require('assert');

const memStore = new Map(); // key -> { data, etag }
let etagCounter = 0;

const fakeBlobsModule = {
  getStore(_name) {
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
  },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '@netlify/blobs') return fakeBlobsModule;
  return originalLoad.apply(this, arguments);
};

process.env.ADMIN_USERNAME = 'yorefader';
process.env.ADMIN_PASSWORD = 'TestOnly-NotReal-9x2q';
process.env.ADMIN_SESSION_SECRET = 'test-secret';

const seatsHandler = require('../netlify/functions/seats').handler;
const reserveHandler = require('../netlify/functions/reserve').handler;
const loginHandler = require('../netlify/functions/admin-login').handler;
const requestsHandler = require('../netlify/functions/admin-requests').handler;
const decideHandler = require('../netlify/functions/admin-decide').handler;

async function main() {
  // 1. Seats list starts empty/available
  let res = await seatsHandler({ httpMethod: 'GET' });
  let body = JSON.parse(res.body);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(body.rows.reduce((s, r) => s + r.seats.length, 0), 566);
  assert.deepStrictEqual(body.seatStatus, {});
  console.log('✓ seats.js: 566 koltuk, hepsi boş');

  // 2. Reserve two seats
  res = await reserveHandler({
    httpMethod: 'POST',
    body: JSON.stringify({ name: 'Ali Veli', phone: '0532 111 22 33', seatIds: ['A1', 'A2'] }),
  });
  body = JSON.parse(res.body);
  assert.strictEqual(res.statusCode, 200, JSON.stringify(body));
  assert.match(body.code, /^YFD\d{3}$/);
  const requestId1 = body.requestId;
  console.log('✓ reserve.js: rezervasyon oluşturuldu, kod =', body.code);

  // 3. Same seat again should be rejected (taken)
  res = await reserveHandler({
    httpMethod: 'POST',
    body: JSON.stringify({ name: 'Mehmet', phone: '0533 444 55 66', seatIds: ['A2', 'A3'] }),
  });
  assert.strictEqual(res.statusCode, 409);
  console.log('✓ reserve.js: dolu koltuk reddedildi (409)');

  // 4. A3 alone should succeed
  res = await reserveHandler({
    httpMethod: 'POST',
    body: JSON.stringify({ name: 'Mehmet', phone: '0533 444 55 66', seatIds: ['A3'] }),
  });
  body = JSON.parse(res.body);
  assert.strictEqual(res.statusCode, 200);
  const requestId2 = body.requestId;
  console.log('✓ reserve.js: boş koltuk için ikinci talep başarılı');

  // 5. Seats now show pending for A1/A2/A3
  res = await seatsHandler({ httpMethod: 'GET' });
  body = JSON.parse(res.body);
  assert.strictEqual(body.seatStatus.A1.status, 'pending');
  assert.strictEqual(body.seatStatus.A3.status, 'pending');
  console.log('✓ seats.js: rezerve koltuklar "pending" görünüyor');

  // 6. Admin login wrong password
  res = await loginHandler({ httpMethod: 'POST', body: JSON.stringify({ username: 'yorefader', password: 'wrong' }) });
  assert.strictEqual(res.statusCode, 401);
  console.log('✓ admin-login.js: yanlış şifre reddedildi');

  // 7. Admin login correct
  res = await loginHandler({ httpMethod: 'POST', body: JSON.stringify({ username: 'yorefader', password: 'TestOnly-NotReal-9x2q' }) });
  body = JSON.parse(res.body);
  assert.strictEqual(res.statusCode, 200);
  const token = body.token;
  console.log('✓ admin-login.js: doğru giriş, token alındı');

  // 8. Without token, admin-requests rejected
  res = await requestsHandler({ httpMethod: 'GET', headers: {} });
  assert.strictEqual(res.statusCode, 401);
  console.log('✓ admin-requests.js: tokensız erişim reddedildi');

  // 9. With token, see 2 pending requests, summary correct
  res = await requestsHandler({ httpMethod: 'GET', headers: { authorization: `Bearer ${token}` } });
  body = JSON.parse(res.body);
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(body.pending.length, 2);
  assert.strictEqual(body.summary.total, 566);
  assert.strictEqual(body.summary.pending, 3);
  assert.strictEqual(body.summary.available, 563);
  console.log('✓ admin-requests.js: özet doğru (3 pending, 563 müsait)');

  // 10. Approve request 1 (A1, A2 -> sold)
  res = await decideHandler({
    httpMethod: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ requestId: requestId1, action: 'approve' }),
  });
  assert.strictEqual(res.statusCode, 200);
  console.log('✓ admin-decide.js: onaylama başarılı');

  // 11. Reject request 2 (A3 -> available again)
  res = await decideHandler({
    httpMethod: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ requestId: requestId2, action: 'reject' }),
  });
  assert.strictEqual(res.statusCode, 200);
  console.log('✓ admin-decide.js: reddetme başarılı');

  // 12. Final seat state check
  res = await seatsHandler({ httpMethod: 'GET' });
  body = JSON.parse(res.body);
  assert.strictEqual(body.seatStatus.A1.status, 'sold');
  assert.strictEqual(body.seatStatus.A2.status, 'sold');
  assert.strictEqual(body.seatStatus.A3, undefined); // back to available
  console.log('✓ seats.js: A1/A2 satıldı, A3 tekrar boş');

  // 13. A3 can be reserved again by a new customer
  res = await reserveHandler({
    httpMethod: 'POST',
    body: JSON.stringify({ name: 'Ayşe', phone: '0534 777 88 99', seatIds: ['A3'] }),
  });
  assert.strictEqual(res.statusCode, 200);
  console.log('✓ reserve.js: reddedilen koltuk tekrar satışa açıldı');

  // 14. Double-decide guard
  res = await decideHandler({
    httpMethod: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ requestId: requestId1, action: 'approve' }),
  });
  assert.strictEqual(res.statusCode, 409);
  console.log('✓ admin-decide.js: zaten işlenmiş talep tekrar işlenemiyor');

  console.log('\nTÜM TESTLER BAŞARILI ✅');
}

main().catch((err) => {
  console.error('TEST BAŞARISIZ ❌', err);
  process.exit(1);
});
