const { updateState } = require('./_lib/state');

// Best-effort: lets the customer flag "I made the payment" so the admin
// panel can show how long ago they claimed it. Does not change seat status
// (that only happens on admin approve/reject) and never blocks the UI flow.
exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Geçersiz istek.' }) };
  }

  const { requestId } = body;
  if (!requestId) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Geçersiz istek.' }) };
  }

  const result = await updateState((draft) => {
    const req = draft.requests.find((r) => r.id === requestId);
    if (!req) return { abort: true, reason: 'not_found' };
    if (req.status === 'beklemede' && !req.paymentClaimedAt) {
      req.paymentClaimedAt = new Date().toISOString();
    }
  });

  // Even on conflict/not-found we return ok, since this is just a courtesy
  // flag for the admin panel and must never block the customer's flow.
  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ok: true, noted: result.ok }),
  };
};
