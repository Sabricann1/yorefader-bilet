const crypto = require('crypto');
const { updateState } = require('./_lib/state');
const seatsConfig = require('./_lib/seats-config');

const ALL_SEAT_IDS = new Set();
for (const row of seatsConfig.rows) {
  for (const seat of row.seats) ALL_SEAT_IDS.add(seat.id);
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

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Geçersiz istek.' }) };
  }

  const name = String(body.name || '').trim().slice(0, 100);
  const phone = normalizePhone(body.phone);
  const seatIds = Array.isArray(body.seatIds)
    ? [...new Set(body.seatIds.map(String))].slice(0, 20)
    : [];

  if (!name || name.length < 3) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Lütfen ad soyad girin.' }) };
  }
  if (phone.length < 10) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Lütfen geçerli bir telefon numarası girin.' }) };
  }
  if (seatIds.length === 0) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Lütfen en az bir koltuk seçin.' }) };
  }
  for (const id of seatIds) {
    if (!ALL_SEAT_IDS.has(id)) {
      return { statusCode: 400, body: JSON.stringify({ error: 'Geçersiz koltuk seçimi.' }) };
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
    const now = new Date().toISOString();

    for (const id of seatIds) {
      draft.seats[id] = { status: 'pending', requestId };
    }
    draft.requests.push({
      id: requestId,
      code,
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
      return {
        statusCode: 409,
        body: JSON.stringify({
          error: 'Seçtiğiniz koltuklardan biri az önce başka bir müşteri tarafından alındı. Lütfen tekrar seçin.',
        }),
      };
    }
    return {
      statusCode: 503,
      body: JSON.stringify({ error: 'Sistem şu anda yoğun, lütfen birkaç saniye sonra tekrar deneyin.' }),
    };
  }

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: result.info.code,
      requestId: result.info.requestId,
      iban: {
        accountName: process.env.IBAN_ACCOUNT_NAME || 'GÜNCELLENECEK',
        bankName: process.env.IBAN_BANK_NAME || 'GÜNCELLENECEK',
        ibanNumber: process.env.IBAN_NUMBER || 'GÜNCELLENECEK',
      },
      price: process.env.TICKET_PRICE || '250',
      seatCount: seatIds.length,
    }),
  };
};
