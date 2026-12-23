// Issue #6: check cartons × pieces per carton against the quantity.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../src/words.js');
const C = require('../src/core.js');
require('../src/i18n.js');
const TR = globalThis.TradeDocI18n.LANGS.tr;

const META = [
  ['Invoice No:', 'INV-6'],
  ['Buyer:', 'Holmvik Trading B.V.'],
  ['Incoterms:', 'FOB'],
  ['Currency:', 'USD']
];

const read = (rows) => C.readDocument(rows, C.detectTable(rows));
const check = (inv, pl) => C.compareDocuments(read(inv), read(pl));

// 1. Column recognition: PCS/CTN and Qty per carton are mapped to pcs_per_carton, never quantity or cartons.
{
  const map1 = C.mapColumns(['Item No', 'Description', 'Qty', 'PCS/CTN', 'Cartons']);
  assert.equal(map1.quantity, 2);
  assert.equal(map1.pcs_per_carton, 3);
  assert.equal(map1.cartons, 4);

  const map2 = C.mapColumns(['Item No', 'Description', 'Qty per carton', 'Quantity', 'No. of Cartons']);
  assert.equal(map2.pcs_per_carton, 2);
  assert.equal(map2.quantity, 3);
  assert.equal(map2.cartons, 4);

  const mapTr = C.mapColumns(['Ürün Kodu', 'Açıklama', 'Miktar', 'Koli İçi Adet', 'Koli Sayısı']);
  assert.equal(mapTr.quantity, 2);
  assert.equal(mapTr.pcs_per_carton, 3);
  assert.equal(mapTr.cartons, 4);
}

// 2. Must be found: 10 cartons × 38 per carton = 380, but quantity says 400.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Cartons'],
    ['A-1', 'T-shirt', 400, 10]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty', 'PCS/CTN', 'Cartons'],
    ['A-1', 'T-shirt', 400, 38, 10]
  ];
  const res = check(inv, pl);
  const cm = res.issues.find((i) => i.code === 'carton_math');
  assert.ok(cm, '10 × 38 = 380 vs 400 must raise carton_math');
  assert.equal(cm.severity, 'warning');
  assert.match(cm.message, /10 cartons × 38 per carton = 380.*400/);
  const trMsg = TR.messages.carton_math(cm.params, (n) => C.fmt(n, 'tr-TR'));
  assert.match(trMsg, /10 koli × 38 adet\/koli = 380.*400/);
}

// 3. Must not raise an alarm: exact match, partly filled last carton, and shared cartons.
{
  const invExact = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Cartons'],
    ['A-1', 'T-shirt', 380, 10]
  ];
  const plExact = [
    ...META,
    ['Item No', 'Description', 'Qty', 'PCS/CTN', 'Cartons'],
    ['A-1', 'T-shirt', 380, 38, 10]
  ];
  assert.deepEqual(check(invExact, plExact).issues, []);

  // Partly filled last carton: 400 pieces, 38 per carton, 11 cartons (10*38 < 400 <= 11*38).
  const invPartial = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Cartons'],
    ['A-1', 'T-shirt', 400, 11]
  ];
  const plPartial = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Qty per carton', 'Cartons'],
    ['A-1', 'T-shirt', 400, 38, 11]
  ];
  assert.deepEqual(check(invPartial, plPartial).issues, []);

  // Shared carton: two items share carton 1, so carton_math must not raise a false alarm.
  const invShared = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Cartons'],
    ['A-1', 'T-shirt', 20, 1],
    ['A-2', 'Shorts', 15, 1]
  ];
  const plShared = [
    ...META,
    ['Item No', 'Description', 'Qty', 'PCS/CTN', 'Carton No', 'Cartons'],
    ['A-1', 'T-shirt', 20, 50, '1', 1],
    ['A-2', 'Shorts', 15, 50, '1', 1]
  ];
  const resShared = check(invShared, plShared);
  assert.equal(resShared.issues.some((i) => i.code === 'carton_math'), false);
}

console.log('issue #6 tests passed');
