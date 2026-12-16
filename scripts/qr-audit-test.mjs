// Regression test for QR ticket verification, multi-admin accounts, and
// the audit log. Run alongside local-test.js (node scripts/qr-audit-test.mjs).
import { register } from 'node:module';
import assert from 'node:assert';

register('./test-loader.mjs', import.meta.url);

process.env.ADMIN_ACCOUNTS = JSON.stringify([
  { username: 'yorefader', password: 'TestOnly-NotReal-9x2q' },
  { username: 'sena', password: 'Sena-Test-1' },
  { username: 'ozgur', password: 'Ozgur-Test-1' },
]);

const reserveHandler = (await import('../netlify/functions/reserve.js')).default;
const loginHandler = (await import('../netlify/functions/admin-login.js')).default;
const decideHandler = (await import('../netlify/functions/admin-decide.js')).default;
const requestsHandler = (await import('../netlify/functions/admin-requests.js')).default;
const ticketInfoHandler = (await import('../netlify/functions/ticket-info.js')).default;
const verifyHandler = (await import('../netlify/functions/verify-ticket.js')).default;
const auditLogHandler = (await import('../netlify/functions/admin-audit-log.js')).default;

function req(method, body, headers = {}) {
  const init = { method, headers: { 'Content-Type': 'application/json', ...headers } };
  if (body !== undefined) init.body = JSON.stringify(body);
  return new Request('https://example.com/api/test', init);
}

function getReq(path) {
  return new Request(`https://example.com${path}`, { method: 'GET' });
}

async function main() {
  let res = await loginHandler(req('POST', { username: 'sena', password: 'Sena-Test-1' }));
  let body = await res.json();
  assert.strictEqual(res.status, 200, JSON.stringify(body));
  const senaAuth = { Authorization: `Bearer ${body.token}` };
  console.log('✓ sena hesabıyla giriş başarılı');

  res = await reserveHandler(req('POST', { name: 'QR Test Musteri', phone: '0532 999 88 77', seatIds: ['C5'] }));
  body = await res.json();
  assert.strictEqual(res.status, 200, JSON.stringify(body));
  const requestId = body.requestId;

  res = await decideHandler(req('POST', { requestId, action: 'approve' }, senaAuth));
  assert.strictEqual(res.status, 200);
  console.log('✓ sena bileti onayladı');

  res = await requestsHandler(new Request('https://example.com/api/admin-requests', { headers: senaAuth }));
  body = await res.json();
  const historyItem = body.history.find((r) => r.id === requestId);
  assert.ok(historyItem && historyItem.token, 'token alanı admin-requests üzerinden dönmüyor');
  const { code, token } = historyItem;
  console.log('✓ admin-requests üzerinden code+token alındı:', code);

  res = await ticketInfoHandler(getReq(`/api/ticket-info?c=${code}&t=${token}`));
  body = await res.json();
  assert.strictEqual(res.status, 200, JSON.stringify(body));
  assert.strictEqual(body.name, 'QR Test Musteri');
  assert.ok(body.qrSvg && body.qrSvg.includes('<svg'), 'QR svg üretilmedi');
  console.log('✓ ticket-info.js: bilet bilgisi ve QR SVG doğru döndü');

  res = await ticketInfoHandler(getReq(`/api/ticket-info?c=${code}&t=deadbeef`));
  assert.strictEqual(res.status, 404);
  console.log('✓ ticket-info.js: yanlış token reddedildi');

  res = await loginHandler(req('POST', { username: 'ozgur', password: 'Ozgur-Test-1' }));
  body = await res.json();
  const ozgurAuth = { Authorization: `Bearer ${body.token}` };

  res = await verifyHandler(req('POST', { code, token }, ozgurAuth));
  body = await res.json();
  assert.strictEqual(body.result, 'valid');
  console.log('✓ verify-ticket.js: ozgur QR\'ı taradı, GEÇERLİ');

  res = await verifyHandler(req('POST', { code, token }, ozgurAuth));
  body = await res.json();
  assert.strictEqual(body.result, 'already_used');
  console.log('✓ verify-ticket.js: ikinci tarama DAHA ÖNCE KULLANILDI döndü');

  res = await verifyHandler(req('POST', { code: 'YFD000', token: 'xxxx' }, ozgurAuth));
  body = await res.json();
  assert.strictEqual(body.result, 'invalid');
  console.log('✓ verify-ticket.js: bilinmeyen kod GEÇERSİZ döndü');

  res = await auditLogHandler(new Request('https://example.com/api/admin-audit-log', { headers: senaAuth }));
  body = await res.json();
  const approveEntry = body.entries.find((e) => e.action === 'approve' && e.requestId === requestId);
  const verifyEntry = body.entries.find((e) => e.action === 'verify_valid' && e.requestId === requestId);
  assert.ok(approveEntry && approveEntry.by === 'sena', 'onay kaydı sena olarak loglanmamış');
  assert.ok(verifyEntry && verifyEntry.by === 'ozgur', 'doğrulama kaydı ozgur olarak loglanmamış');
  console.log('✓ admin-audit-log.js: işlemler doğru kullanıcıyla loglanmış');

  console.log('\nTÜM QR + ÇOKLU-ADMİN + LOG TESTLERİ BAŞARILI ✅');
}

main().catch((e) => {
  console.error('✗ TEST BAŞARISIZ:', e);
  process.exit(1);
});
