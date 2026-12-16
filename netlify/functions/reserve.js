import crypto from 'node:crypto';
import { updateState } from './_lib/state.js';
import seatsConfig from './_lib/seats-config.js';

const ALL_SEAT_IDS = new Set();
const SEAT_FLOOR = new Map();
for (const row of seatsConfig.rows) {
  for (const seat of row.seats) {
    ALL_SEAT_IDS.add(seat.id);
    SEAT_FLOOR.set(seat.id, row.floor);
  }
}

function getPrices() {
  return {
    alt: Number(process.env.ALT_KAT_PRICE || 500),
    ust: Number(process.env.BALKON_PRICE || 400),
  };
}

function computeTotal(seatIds, prices) {
  return seatIds.reduce((sum, id) => sum + (prices[SEAT_FLOOR.get(id)] || 0), 0);
}

function normalizePhone(raw) {
  return String(raw || '').replace(/[^\d]/g, '');
}

function generateCode(existingCodes) {
  let code;
  let guard = 0;
  do {
    const n = Math.floor(Math.random() * 900) + 100; // 100-999
    code = `YFD${n}`;
    guard++;
  } while (existingCodes.has(code) && guard < 50);
  return code;
}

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

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Geçersiz istek.' }, 400);
  }

  const name = String(body.name || '').trim().slice(0, 100);
  const phone = normalizePhone(body.phone);
  const seatIds = Array.isArray(body.seatIds)
    ? [...new Set(body.seatIds.map(String))].slice(0, 20)
    : [];

  if (!name || name.length < 3) {
    return json({ error: 'Lütfen ad soyad girin.' }, 400);
  }
  if (phone.length < 10) {
    return json({ error: 'Lütfen geçerli bir telefon numarası girin.' }, 400);
  }
  if (seatIds.length === 0) {
    return json({ error: 'Lütfen en az bir koltuk seçin.' }, 400);
  }
  for (const id of seatIds) {
    if (!ALL_SEAT_IDS.has(id)) {
      return json({ error: 'Geçersiz koltuk seçimi.' }, 400);
    }
  }

  const result = await updateState((draft) => {
    for (const id of seatIds) {
      if (draft.seats[id]) {
        return { abort: true, reason: 'taken' };
      }
    }
    const existingCodes = new Set(draft.requests.map((r) => r.code));
    const code = generateCode(existingCodes);
    const requestId = crypto.randomUUID();
    const token = crypto.randomBytes(8).toString('hex');
    const now = new Date().toISOString();

    for (const id of seatIds) {
      draft.seats[id] = { status: 'pending', requestId };
    }
    draft.requests.push({
      id: requestId,
      code,
      token,
      name,
      phone,
      seats: seatIds,
      status: 'beklemede',
      createdAt: now,
    });

    return { info: { code, requestId } };
  });

  if (!result.ok) {
    if (result.reason === 'taken') {
      return json(
        {
          error:
            'Seçtiğiniz koltuklardan biri az önce başka bir müşteri tarafından alındı. Lütfen tekrar seçin.',
        },
        409
      );
    }
    return json({ error: 'Sistem şu anda yoğun, lütfen birkaç saniye sonra tekrar deneyin.' }, 503);
  }

  const prices = getPrices();

  return json(
    {
      code: result.info.code,
      requestId: result.info.requestId,
      iban: {
        accountName: process.env.IBAN_ACCOUNT_NAME || 'GÜNCELLENECEK',
        bankName: process.env.IBAN_BANK_NAME || 'GÜNCELLENECEK',
        ibanNumber: process.env.IBAN_NUMBER || 'GÜNCELLENECEK',
      },
      prices,
      totalPrice: computeTotal(seatIds, prices),
      seatCount: seatIds.length,
    },
    200
  );
};
