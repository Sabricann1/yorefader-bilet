const { updateState } = require('./_lib/state');
const { requireAdmin } = require('./_lib/auth');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  const admin = requireAdmin(event);
  if (!admin) {
    return { statusCode: 401, body: JSON.stringify({ error: 'Yetkisiz. Lütfen tekrar giriş yapın.' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Geçersiz istek.' }) };
  }

  const { requestId, action } = body;
  if (!requestId || !['approve', 'reject'].includes(action)) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Geçersiz işlem.' }) };
  }

  const result = await updateState((draft) => {
    const req = draft.requests.find((r) => r.id === requestId);
    if (!req) return { abort: true, reason: 'not_found' };
    if (req.status !== 'beklemede') return { abort: true, reason: 'already_decided' };

    const now = new Date().toISOString();
    if (action === 'approve') {
      req.status = 'onaylandı';
      for (const seatId of req.seats) {
        draft.seats[seatId] = { status: 'sold', requestId: req.id };
      }
    } else {
      req.status = 'reddedildi';
      for (const seatId of req.seats) {
        if (draft.seats[seatId] && draft.seats[seatId].requestId === req.id) {
          delete draft.seats[seatId];
        }
      }
    }
    req.decidedAt = now;
  });

  if (!result.ok) {
    if (result.reason === 'not_found') {
      return { statusCode: 404, body: JSON.stringify({ error: 'Talep bulunamadı.' }) };
    }
    if (result.reason === 'already_decided') {
      return { statusCode: 409, body: JSON.stringify({ error: 'Bu talep zaten işlenmiş.' }) };
    }
    return {
      statusCode: 503,
      body: JSON.stringify({ error: 'Sistem şu anda yoğun, lütfen tekrar deneyin.' }),
    };
  }

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ok: true }),
  };
};
