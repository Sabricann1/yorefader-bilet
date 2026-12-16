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
      prices: {
        alt: Number(process.env.ALT_KAT_PRICE || 500),
        ust: Number(process.env.BALKON_PRICE || 400),
      },
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    }
  );
};
