import { updateState } from './_lib/state.js';
import { requireAdmin } from './_lib/auth.js';

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const admin = requireAdmin(req);
  if (!admin) {
    return json({ error: 'Yetkisiz. Lütfen tekrar giriş yapın.' }, 401);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Geçersiz istek.' }, 400);
  }

  const { requestId, action } = body;
  if (!requestId || !['approve', 'reject'].includes(action)) {
    return json({ error: 'Geçersiz işlem.' }, 400);
  }

  const result = await updateState((draft) => {
    const target = draft.requests.find((r) => r.id === requestId);
    if (!target) return { abort: true, reason: 'not_found' };
    if (target.status !== 'beklemede') return { abort: true, reason: 'already_decided' };

    const now = new Date().toISOString();
    if (action === 'approve') {
      target.status = 'onaylandı';
      for (const seatId of target.seats) {
        draft.seats[seatId] = { status: 'sold', requestId: target.id };
      }
    } else {
      target.status = 'reddedildi';
      for (const seatId of target.seats) {
        if (draft.seats[seatId] && draft.seats[seatId].requestId === target.id) {
          delete draft.seats[seatId];
        }
      }
    }
    target.decidedAt = now;
  });

  if (!result.ok) {
    if (result.reason === 'not_found') {
      return json({ error: 'Talep bulunamadı.' }, 404);
    }
    if (result.reason === 'already_decided') {
      return json({ error: 'Bu talep zaten işlenmiş.' }, 409);
    }
    return json({ error: 'Sistem şu anda yoğun, lütfen tekrar deneyin.' }, 503);
  }

  return json({ ok: true }, 200);
};
