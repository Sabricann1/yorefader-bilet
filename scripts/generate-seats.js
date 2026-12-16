// Generates shared/seats-config.json from the Hezar Dinari salon layout
// (Kütahya Belediyesi) parsed from the uploaded seating chart PDF.
//
// ALT KAT (ground floor): rows A-O, 26 seats each (1-26).
//   Rows A-N have a visual center aisle between seat 13 and 14 (numbering stays continuous).
//   Row O has no aisle.
//   (The PDF's separate 27-seat "PRO" protocol row is intentionally excluded from sale.)
// ÜST KAT / BALKON: P(26), R(28), S(28), T(28), U(28), V(28), Y(10) - no aisles.
//
// Total sellable seats: 390 (Alt Kat) + 176 (Üst Kat) = 566

const fs = require('fs');
const path = require('path');

const rows = [];

// ALT KAT
const altKatRows = ['A','B','C','D','E','F','G','H','I','J','K','L','M','N','O'];
for (const letter of altKatRows) {
  const seats = [];
  for (let n = 1; n <= 26; n++) {
    seats.push({
      id: `${letter}${n}`,
      num: n,
      aisleAfter: (letter !== 'O' && n === 13) // visual gap after seat 13, except row O
    });
  }
  rows.push({ letter, floor: 'alt', seats });
}

// ÜST KAT / BALKON
const ustKatRows = [
  { letter: 'P', count: 26 },
  { letter: 'R', count: 28 },
  { letter: 'S', count: 28 },
  { letter: 'T', count: 28 },
  { letter: 'U', count: 28 },
  { letter: 'V', count: 28 },
  { letter: 'Y', count: 10 },
];
for (const { letter, count } of ustKatRows) {
  const seats = [];
  for (let n = 1; n <= count; n++) {
    seats.push({ id: `${letter}${n}`, num: n, aisleAfter: false });
  }
  rows.push({ letter, floor: 'ust', seats });
}

const totalSeats = rows.reduce((sum, r) => sum + r.seats.length, 0);
const altTotal = rows.filter(r => r.floor === 'alt').reduce((s, r) => s + r.seats.length, 0);
const ustTotal = rows.filter(r => r.floor === 'ust').reduce((s, r) => s + r.seats.length, 0);

console.log(`Alt Kat: ${altTotal} (expected 390)`);
console.log(`Üst Kat: ${ustTotal} (expected 176)`);
console.log(`Toplam: ${totalSeats} (expected 566)`);

if (altTotal !== 390 || ustTotal !== 176 || totalSeats !== 566) {
  console.error('UYARI: Koltuk sayıları beklenenle eşleşmiyor!');
  process.exit(1);
}

const config = {
  salon: 'Hezar Dinari Salonu',
  venue: 'Kütahya Belediyesi',
  totalSeats,
  rows,
};

const outDir = path.join(__dirname, '..', 'shared');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'seats-config.json'), JSON.stringify(config, null, 2));
console.log('shared/seats-config.json yazıldı.');
