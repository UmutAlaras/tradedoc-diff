// Issue #3: each units_differ issue on an item has its own id and names the field in EN and TR.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../src/words.js');
const C = require('../src/core.js');
require('../src/i18n.js');
const I = globalThis.TradeDocI18n;
const M = require('../src/letter.js');

const META = [
  ['Seller: Northwind', 'Buyer: Contoso', 'Invoice No: INV-3', 'Delivery: FOB', 'Currency: USD']
];

const read = (rows, options) => C.readDocument(rows, C.detectTable(rows), options);
const check = (inv, pl, opts) => C.compareDocuments(read(inv), read(pl), opts);

// 1. Must be found: three unit differences on one item produce three distinct ids and field-specific texts.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty (KGS)', 'Net Weight (kg)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', '8481.30', 10, 20, 22]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty (LBS)', 'Net Weight (PCS)', 'Gross Weight (PCS)'],
    ['A-1', 'Valve', '8481.30', 10, 20, 22]
  ];
  const res = check(inv, pl);
  assert.equal(res.issues.length, 3);
  assert.deepEqual(res.issues.map((i) => i.code), ['units_differ', 'units_differ', 'units_differ']);
  assert.deepEqual(res.issues.map((i) => i.params.field), ['quantity', 'net_weight', 'gross_weight']);

  const ids = res.issues.map((i) => M.issueId(i));
  assert.equal(new Set(ids).size, res.issues.length, 'no two issues of one comparison may share an id');

  // Deciding one issue does not answer the other two.
  const decisions = new Map([[ids[0], 'skip']]);
  const enPoints = M.points(res, decisions, 'en');
  assert.equal(enPoints.length, 2);
  assert.match(enPoints[0].fact, /net weight units differ/i);
  assert.match(enPoints[1].fact, /gross weight units differ/i);

  const trPoints = M.points(res, decisions, 'tr');
  assert.equal(trPoints.length, 2);
  assert.match(trPoints[0].fact, /net ağırlık birimleri farklı/i);
  assert.match(trPoints[1].fact, /brüt ağırlık birimleri farklı/i);

  // Full messages and short list texts name each field in both EN and TR.
  const enMsgs = res.issues.map((i) => i.message);
  assert.equal(new Set(enMsgs).size, 3);
  assert.match(enMsgs[0], /quantity units differ/i);
  assert.match(enMsgs[1], /net weight units differ/i);
  assert.match(enMsgs[2], /gross weight units differ/i);

  const trMsgs = res.issues.map((i) => I.LANGS.tr.messages.units_differ(i.params, (n) => C.fmt(n, 'tr-TR'), I.LANGS.tr.fields));
  assert.equal(new Set(trMsgs).size, 3);
  assert.match(trMsgs[0], /miktar birimleri farklı/i);
  assert.match(trMsgs[1], /net ağırlık birimleri farklı/i);
  assert.match(trMsgs[2], /brüt ağırlık birimleri farklı/i);

  const enShort = res.issues.map((i) => I.LANGS.en.short.units_differ(i.params, (n) => C.fmt(n, 'en-US'), C.FIELD_LABELS, 'A-1')[0]);
  assert.equal(new Set(enShort).size, 3);
  assert.match(enShort[0], /quantity units differ/i);
  assert.match(enShort[1], /net weight units differ/i);
  assert.match(enShort[2], /gross weight units differ/i);

  const trShort = res.issues.map((i) => I.LANGS.tr.short.units_differ(i.params, (n) => C.fmt(n, 'tr-TR'), I.LANGS.tr.fields, 'A-1')[0]);
  assert.equal(new Set(trShort).size, 3);
  assert.match(trShort[0], /miktar birimi farklı/i);
  assert.match(trShort[1], /net ağırlık birimi farklı/i);
  assert.match(trShort[2], /brüt ağırlık birimi farklı/i);
}

// 2. Mixed units on multiple fields inside one document also produce distinct ids.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight'],
    ['A-1', 'Valve', '10 PCS', '5 kg'],
    ['A-1', 'Valve', '2 DOZ', '5 lbs']
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Net Weight'],
    ['A-1', 'Valve', '12 PCS', '10 kg']
  ];
  const res = check(inv, pl);
  const ids = res.issues.map((i) => M.issueId(i));
  assert.equal(ids.length, 2);
  assert.equal(new Set(ids).size, 2, 'mixed-unit issues inside one document must have distinct ids');
}

// 3. Must not raise an alarm: matching units across quantity, net weight and gross weight produce no issues.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty (PCS)', 'Net Weight (kg)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', '8481.30', 10, 20, 22]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty (PCS)', 'Net Weight (KGS)', 'Gross Weight (KGS)'],
    ['A-1', 'Valve', '8481.30', 10, 20, 22]
  ];
  const res = check(inv, pl);
  assert.deepEqual(res.issues, []);
}

console.log('issue #3 tests passed');
