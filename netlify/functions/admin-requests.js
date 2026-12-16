const { getState } = require('./_lib/state');
const { requireAdmin } = require('./_lib/auth');
const seatsConfig = require('./_lib/seats-config');

const TOTAL_SEATS = seatsConfig.rows.reduce((sum, r) => sum + r.seats.length, 0);

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  const admin = requireAdmin(event);
  if (!admin) {
    return { statusCode: 401, body: JSON.stringify({ error: 'Yetkisiz. Lütfen tekrar giriş yapın.' }) };
  }

  const { data } = await getState();

  const pending = data.requests
    .filter((r) => r.status === 'beklemede')
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  const history = data.requests
    .filter((r) => r.status !== 'beklemede')
    .sort((a, b) => new Date(b.decidedAt || b.createdAt) - new Date(a.decidedAt || a.createdAt));

  const seatStatuses = Object.values(data.seats);
  const sold = seatStatuses.filter((s) => s.status === 'sold').length;
  const pendingSeats = seatStatuses.filter((s) => s.status === 'pending').length;
  const available = TOTAL_SEATS - sold - pendingSeats;

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify({
      pending,
      history,
      summary: { total: TOTAL_SEATS, sold, pending: pendingSeats, available },
    }),
  };
};
