const { getState } = require('./_lib/state');
const seatsConfig = require('./_lib/seats-config');

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  const { data } = await getState();

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify({
      salon: seatsConfig.salon,
      venue: seatsConfig.venue,
      rows: seatsConfig.rows,
      seatStatus: data.seats, // { seatId: { status: 'pending'|'sold' } } - absent key = available
      price: process.env.TICKET_PRICE || '250',
    }),
  };
};
