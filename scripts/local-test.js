// Local sanity test for the Netlify Functions v2 (ESM, Request/Response)
// handlers. Mocks @netlify/blobs via an ESM loader hook (test-loader.mjs)
// so we can exercise the real reserve/approve/reject logic without live Blobs.
import { register } from 'node:module';
import assert from 'node:assert';

register('./test-loader.mjs', import.meta.url);

process.env.ADMIN_USERNAME = 'yorefader';
process.env.ADMIN_PASSWORD = 'TestOnly-NotReal-9x2q';
process.env.ADMIN_SESSION_SECRET = 'test-secret';

const seatsHandler = (await import('../netlify/functions/seats.js')).default;
const reserveHandler = (await import('../netlify/functions/reserve.js')).default;
const loginHandler = (await import('../netlify/functions/admin-login.js')).default;
const requestsHandler = (await import('../netlify/functions/admin-requests.js')).default;
const decideHandler = (await import('../netlify/functions/admin-decide.js')).default;

function req(method, body, headers = {}) {
  const init = { method, headers: { 'Content-Type': 'application/json', ...headers } };
  if (body !== undefined) init.body = JSON.stringify(body);
  return new Request('https://example.com/api/test', init);
}

async function main() {
  // 1. Seats list starts empty/available
  let res = await seatsHandler(req('GET'));
  let body = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(body.rows.reduce((s, r) => s + r.seats.length, 0), 566);
  assert.deepStrictEqual(body.seatStatus, {});
  console.log('✓ seats.js: 566 koltuk, hepsi boş');

  // 2. Reserve two seats
  res = await reserveHandler(req('POST', { name: 'Ali Veli', phone: '0532 111 22 33', seatIds: ['A1', 'A2'] }));
  body = await res.json();
  assert.strictEqual(res.status, 200, JSON.stringify(body));
  assert.match(body.code, /^YFD\d{3}$/);
  const requestId1 = body.requestId;
  console.log('✓ reserve.js: rezervasyon oluşturuldu, kod =', body.code);

  // 3. Same seat again should be rejected (taken)
  res = await reserveHandler(req('POST', { name: 'Mehmet', phone: '0533 444 55 66', seatIds: ['A2', 'A3'] }));
  assert.strictEqual(res.status, 409);
  console.log('✓ reserve.js: dolu koltuk reddedildi (409)');

  // 4. A3 alone should succeed
  res = await reserveHandler(req('POST', { name: 'Mehmet', phone: '0533 444 55 66', seatIds: ['A3'] }));
  body = await res.json();
  assert.strictEqual(res.status, 200);
  const requestId2 = body.requestId;
  console.log('✓ reserve.js: boş koltuk için ikinci talep başarılı');

  // 5. Seats now show pending for A1/A2/A3
  res = await seatsHandler(req('GET'));
  body = await res.json();
  assert.strictEqual(body.seatStatus.A1.status, 'pending');
  assert.strictEqual(body.seatStatus.A3.status, 'pending');
  console.log('✓ seats.js: rezerve koltuklar "pending" görünüyor');

  // 6. Admin login wrong password
  res = await loginHandler(req('POST', { username: 'yorefader', password: 'wrong' }));
  assert.strictEqual(res.status, 401);
  console.log('✓ admin-login.js: yanlış şifre reddedildi');

  // 7. Admin login correct
  res = await loginHandler(req('POST', { username: 'yorefader', password: 'TestOnly-NotReal-9x2q' }));
  body = await res.json();
  assert.strictEqual(res.status, 200);
  const token = body.token;
  console.log('✓ admin-login.js: doğru giriş, token alındı');

  // 8. Without token, admin-requests rejected
  res = await requestsHandler(req('GET'));
  assert.strictEqual(res.status, 401);
  console.log('✓ admin-requests.js: tokensız erişim reddedildi');

  // 9. With token, see 2 pending requests, summary correct
  res = await requestsHandler(req('GET', undefined, { Authorization: `Bearer ${token}` }));
  body = await res.json();
  assert.strictEqual(res.status, 200);
  assert.strictEqual(body.pending.length, 2);
  assert.strictEqual(body.summary.total, 566);
  assert.strictEqual(body.summary.pending, 3);
  assert.strictEqual(body.summary.available, 563);
  console.log('✓ admin-requests.js: özet doğru (3 pending, 563 müsait)');

  // 10. Approve request 1 (A1, A2 -> sold)
  res = await decideHandler(req('POST', { requestId: requestId1, action: 'approve' }, { Authorization: `Bearer ${token}` }));
  assert.strictEqual(res.status, 200);
  console.log('✓ admin-decide.js: onaylama başarılı');

  // 11. Reject request 2 (A3 -> available again)
  res = await decideHandler(req('POST', { requestId: requestId2, action: 'reject' }, { Authorization: `Bearer ${token}` }));
  assert.strictEqual(res.status, 200);
  console.log('✓ admin-decide.js: reddetme başarılı');

  // 12. Final seat state check
  res = await seatsHandler(req('GET'));
  body = await res.json();
  assert.strictEqual(body.seatStatus.A1.status, 'sold');
  assert.strictEqual(body.seatStatus.A2.status, 'sold');
  assert.strictEqual(body.seatStatus.A3, undefined); // back to available
  console.log('✓ seats.js: A1/A2 satıldı, A3 tekrar boş');

  // 13. A3 can be reserved again by a new customer
  res = await reserveHandler(req('POST', { name: 'Ayşe', phone: '0534 777 88 99', seatIds: ['A3'] }));
  assert.strictEqual(res.status, 200);
  console.log('✓ reserve.js: reddedilen koltuk tekrar satışa açıldı');

  // 14. Double-decide guard
  res = await decideHandler(req('POST', { requestId: requestId1, action: 'approve' }, { Authorization: `Bearer ${token}` }));
  assert.strictEqual(res.status, 409);
  console.log('✓ admin-decide.js: zaten işlenmiş talep tekrar işlenemiyor');

  console.log('\nTÜM TESTLER BAŞARILI ✅');
}

main().catch((err) => {
  console.error('TEST BAŞARISIZ ❌', err);
  process.exit(1);
});
