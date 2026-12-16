import { getState } from './_lib/state.js';
import seatsConfig from './_lib/seats-config.js';

export default async (req) => {
  if (req.method !== 'GET') {
    return new Response('Method not allowed', { status: 405 });
  }

  const { data } = await getState();

  return new Response(
    JSON.stringify({
      salon: seatsConfig.salon,
      venue: seatsConfig.venue,
      rows: seatsConfig.rows,
      seatStatus: data.seats, // { seatId: { status: 'pending'|'sold' } } - absent key = available
      price: process.env.TICKET_PRICE || '250',
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    }
  );
};
