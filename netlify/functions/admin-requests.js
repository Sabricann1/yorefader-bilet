import { getState } from './_lib/state.js';
import { requireAdmin } from './_lib/auth.js';
import seatsConfig from './_lib/seats-config.js';

const TOTAL_SEATS = seatsConfig.rows.reduce((sum, r) => sum + r.seats.length, 0);

const SEAT_FLOOR = new Map();
for (const row of seatsConfig.rows) {
  for (const seat of row.seats) SEAT_FLOOR.set(seat.id, row.floor);
}

function getPrices() {
  return {
    alt: Number(process.env.ALT_KAT_PRICE || 500),
    ust: Number(process.env.BALKON_PRICE || 400),
  };
}

function withTotal(request, prices) {
  const totalPrice = request.seats.reduce((sum, id) => sum + (prices[SEAT_FLOOR.get(id)] || 0), 0);
  return { ...request, totalPrice };
}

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

  const prices = getPrices();

  const pending = data.requests
    .filter((r) => r.status === 'beklemede')
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    .map((r) => withTotal(r, prices));

  const history = data.requests
    .filter((r) => r.status !== 'beklemede')
    .sort((a, b) => new Date(b.decidedAt || b.createdAt) - new Date(a.decidedAt || a.createdAt))
    .map((r) => withTotal(r, prices));

  const seatStatuses = Object.values(data.seats);
  const sold = seatStatuses.filter((s) => s.status === 'sold').length;
  const pendingSeats = seatStatuses.filter((s) => s.status === 'pending').length;
  const available = TOTAL_SEATS - sold - pendingSeats;

  return json(
    {
      pending,
      history,
      summary: { total: TOTAL_SEATS, sold, pending: pendingSeats, available },
    },
    200
  );
};
