// Issue #5: convert kg, g, t and lb before comparing weights and checking net > gross.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../src/words.js');
const C = require('../src/core.js');
require('../src/i18n.js');
const TR = globalThis.TradeDocI18n.LANGS.tr;

const META = [
  ['Invoice No:', 'INV-5'],
  ['Buyer:', 'Holmvik Trading B.V.'],
  ['Incoterms:', 'FOB'],
  ['Currency:', 'USD']
];

const read = (rows) => C.readDocument(rows, C.detectTable(rows));
const check = (inv, pl, opts) => C.compareDocuments(read(inv), read(pl), opts);

// 1. Must not raise an alarm: equal weights in kg vs g, kg vs t, and kg vs lb.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight (kg)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', 10, 50, 1000]
  ];
  const plGramsTons = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight (g)', 'Gross Weight (t)'],
    ['A-1', 'Valve', 10, 50000, 1]
  ];
  assert.deepEqual(check(inv, plGramsTons).issues, []);

  const plLbs = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight (lb)', 'Gross Weight (lb)'],
    ['A-1', 'Valve', 10, 110.23, 2204.62]
  ];
  assert.deepEqual(check(inv, plLbs).issues, []);
}

// 2. Must be found: real difference after conversion reports both original values and mentions conversion in EN and TR.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight (kg)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', 10, 50, 60]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight (g)', 'Gross Weight (lb)'],
    ['A-1', 'Valve', 10, 48000, 120]
  ];
  const res = check(inv, pl);
  assert.deepEqual(res.issues.map((i) => i.code), ['num_mismatch', 'num_mismatch']);
  assert.equal(res.issues[0].params.a, 50);
  assert.equal(res.issues[0].params.b, 48000);
  assert.equal(res.issues[0].params.converted, true);
  assert.match(res.issues[0].message, /50 kg.*48,000 g.*conversion/i);
  assert.match(res.issues[1].message, /60 kg.*120 lb.*conversion/i);

  const trMsg = TR.messages.num_mismatch(res.issues[1].params, (n) => C.fmt(n, 'tr-TR'), TR.fields);
  assert.match(trMsg, /60 kg.*120 lb.*çevrilerek/i);
}

// 3. Pieces, sets, pairs and dozens are never converted.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight'],
    ['A-1', 'Gloves', '12 PCS', '1 kg'],
    ['A-2', 'Tool', '2 SETS', '1 kg'],
    ['A-3', 'Shoes', '2 PAIRS', '1 kg']
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight'],
    ['A-1', 'Gloves', '1 DOZ', '1 kg'],
    ['A-2', 'Tool', '2 PCS', '1 kg'],
    ['A-3', 'Shoes', '4 PCS', '1 kg']
  ];
  const res = check(inv, pl);
  assert.deepEqual(res.issues.map((i) => i.code), ['units_differ', 'units_differ', 'units_differ']);
}

// 4. net > gross works when net and gross columns use different units (both alarm and no-alarm).
{
  const invBad = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight (g)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', 10, 600, 0.5]
  ];
  const plOk = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight (g)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', 10, 600, 0.7]
  ];
  const resBad = check(invBad, plOk);
  const netGt = resBad.issues.find((i) => i.code === 'net_gt_gross');
  assert.ok(netGt, '600 g net > 0.5 kg gross must raise net_gt_gross');
  assert.equal(netGt.params.converted, true);
  assert.match(netGt.message, /600 g.*0\.5 kg.*conversion/i);

  // 400 g net <= 0.5 kg gross must not raise net_gt_gross.
  const invOk = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight (g)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', 10, 400, 0.5]
  ];
  const resOk = check(invOk, invOk);
  assert.equal(resOk.issues.some((i) => i.code === 'net_gt_gross'), false);
}

console.log('issue #5 tests passed');
