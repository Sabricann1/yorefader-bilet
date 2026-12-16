import QRCode from 'qrcode';
import { getState } from './_lib/state.js';
import seatsConfig from './_lib/seats-config.js';

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// Public endpoint: given a ticket's code + token, returns its details and a
// QR code (as inline SVG) encoding the same code+token pair. No admin auth
// required — the token is the secret here (16 hex chars from reserve.js),
// so it's not meaningfully guessable, but we still only ever reveal
// approved ('onaylandı') requests through this endpoint.
export default async (req) => {
  if (req.method !== 'GET') {
    return new Response('Method not allowed', { status: 405 });
  }

  const url = new URL(req.url);
  const code = String(url.searchParams.get('c') || '').trim();
  const token = String(url.searchParams.get('t') || '').trim();

  if (!code || !token) {
    return json({ error: 'Eksik bilet bilgisi.' }, 400);
  }

  const { data } = await getState();
  const request = data.requests.find((r) => r.code === code && r.token === token);

  if (!request || request.status !== 'onaylandı') {
    return json({ error: 'Geçersiz veya henüz onaylanmamış bilet bağlantısı.' }, 404);
  }

  const qrPayload = JSON.stringify({ c: request.code, t: request.token });
  let qrSvg;
  try {
    qrSvg = await QRCode.toString(qrPayload, { type: 'svg', margin: 1, width: 280 });
  } catch {
    qrSvg = null;
  }

  return json(
    {
      name: request.name,
      code: request.code,
      seats: request.seats,
      seatCount: request.seats.length,
      salon: seatsConfig.salon,
      venue: seatsConfig.venue,
      usedAt: request.usedAt || null,
      qrSvg,
    },
    200
  );
};
