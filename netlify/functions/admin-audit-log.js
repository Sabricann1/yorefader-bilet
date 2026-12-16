import { getState } from './_lib/state.js';
import { requireAdmin } from './_lib/auth.js';

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export default async (req) => {
  if (req.method !== 'GET') {
    return new Response('Method not allowed', { status: 405 });
  }

  const admin = requireAdmin(req);
  if (!admin) {
    return json({ error: 'Yetkisiz. Lütfen tekrar giriş yapın.' }, 401);
  }

  const { data } = await getState();
  const log = Array.isArray(data.auditLog) ? data.auditLog : [];
  const entries = [...log].reverse(); // most recent first

  return json({ entries }, 200);
};
