import { updateState } from './_lib/state.js';

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Best-effort: lets the customer flag "I made the payment" so the admin
// panel can show how long ago they claimed it. Does not change seat status
// (that only happens on admin approve/reject) and never blocks the UI flow.
export default async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Geçersiz istek.' }, 400);
  }

  const { requestId } = body;
  if (!requestId) {
    return json({ error: 'Geçersiz istek.' }, 400);
  }

  const result = await updateState((draft) => {
    const target = draft.requests.find((r) => r.id === requestId);
    if (!target) return { abort: true, reason: 'not_found' };
    if (target.status === 'beklemede' && !target.paymentClaimedAt) {
      target.paymentClaimedAt = new Date().toISOString();
    }
  });

  // Even on conflict/not-found we return ok, since this is just a courtesy
  // flag for the admin panel and must never block the customer's flow.
  return json({ ok: true, noted: result.ok }, 200);
};
