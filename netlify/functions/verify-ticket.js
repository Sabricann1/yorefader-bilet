import { updateState, logAction } from './_lib/state.js';
import { requireAdmin } from './_lib/auth.js';

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// Admin-only: called by the door-scan screen after decoding a customer's
// QR code. Marks the ticket used (first scan) or reports it was already
// used (repeat scan) or invalid (unknown code/token or not approved).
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

  const code = String(body.code || '').trim();
  const token = String(body.token || '').trim();
  if (!code || !token) {
    return json({ result: 'invalid' }, 200);
  }

  const result = await updateState((draft) => {
    const target = draft.requests.find((r) => r.code === code && r.token === token);
    if (!target || target.status !== 'onaylandı') {
      return { abort: true, reason: 'invalid', info: { result: 'invalid' } };
    }
    if (target.usedAt) {
      return {
        abort: true,
        reason: 'already_used',
        info: {
          result: 'already_used',
          name: target.name,
          seats: target.seats,
          code: target.code,
          usedAt: target.usedAt,
        },
      };
    }
    target.usedAt = new Date().toISOString();
    logAction(draft, {
      action: 'verify_valid',
      by: admin.username,
      code: target.code,
      name: target.name,
      seats: target.seats,
      requestId: target.id,
    });
    return {
      info: {
        result: 'valid',
        name: target.name,
        seats: target.seats,
        code: target.code,
      },
    };
  });

  if (!result.ok) {
    if (result.reason === 'conflict_retry_exhausted') {
      return json({ result: 'invalid', error: 'Sistem şu anda yoğun, tekrar deneyin.' }, 200);
    }
    return json(result.info, 200);
  }

  return json(result.info, 200);
};
