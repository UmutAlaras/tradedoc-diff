// Issue #8: compare Country of Origin written above or below the table.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../src/words.js');
const C = require('../src/core.js');
require('../src/i18n.js');
const TR = globalThis.TradeDocI18n.LANGS.tr;

const META = [
  ['Invoice No:', 'INV-8'],
  ['Buyer:', 'Holmvik Trading B.V.'],
  ['Incoterms:', 'FOB'],
  ['Currency:', 'USD']
];

const read = (rows) => C.readDocument(rows, C.detectTable(rows));
const check = (inv, pl) => C.compareDocuments(read(inv), read(pl));

// 1. Must be found: Country of Origin above/below the table differs between documents.
{
  const inv = [
    ...META,
    ['Country of Origin:', 'Turkey'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10],
    ['Country of Origin: China']
  ];
  const res = check(inv, pl);
  assert.equal(res.issues.length, 1);
  assert.equal(res.issues[0].code, 'detail_mismatch');
  assert.equal(res.issues[0].params.field, 'origin');
  assert.match(res.issues[0].message, /Country of origin is "Turkey" on the invoice but "China" on the packing list/);
  const trMsg = TR.messages.detail_mismatch(res.issues[0].params);
  assert.match(trMsg, /Menşe ülke faturada "Turkey", çeki listesinde "China"/);
}

// 2. Must not raise an alarm: TR, Türkiye and Turkey are equal.
{
  const inv = [
    ...META,
    ['Country of Origin:', 'Turkey'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  const pl = [
    ...META,
    ['Menşe Ülke:', 'Türkiye'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  assert.deepEqual(check(inv, pl).issues, []);

  const plCode = [
    ...META,
    ['Origin:', 'TR'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  assert.deepEqual(check(inv, plCode).issues, []);
}

// 3. One document with an origin column and the other with a header label are compared.
{
  const invLabel = [
    ...META,
    ['Country of Origin:', 'Turkey'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  const plColDiff = [
    ...META,
    ['Item No', 'Description', 'Origin', 'Qty'],
    ['A-1', 'Valve', 'China', 10]
  ];
  const resDiff = check(invLabel, plColDiff);
  assert.equal(resDiff.issues.length, 1);
  assert.equal(resDiff.issues[0].code, 'detail_mismatch');
  assert.equal(resDiff.issues[0].params.field, 'origin');

  const plColSame = [
    ...META,
    ['Item No', 'Description', 'Origin', 'Qty'],
    ['A-1', 'Valve', 'TR', 10]
  ];
  assert.deepEqual(check(invLabel, plColSame).issues, []);
}

// 4. Must not raise an alarm: a document that lists several origins (in label or in column).
{
  const invMultiLabel = [
    ...META,
    ['Country of Origin:', 'Turkey, China'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  const plSingle = [
    ...META,
    ['Country of Origin:', 'Turkey'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  assert.deepEqual(check(invMultiLabel, plSingle).issues, []);

  const invLabel = [
    ...META,
    ['Country of Origin:', 'Turkey'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10],
    ['A-2', 'Bolt', 20]
  ];
  const plMultiCol = [
    ...META,
    ['Item No', 'Description', 'Origin', 'Qty'],
    ['A-1', 'Valve', 'Turkey', 10],
    ['A-2', 'Bolt', 'China', 20]
  ];
  assert.deepEqual(check(invLabel, plMultiCol).issues, []);
}

console.log('issue #8 tests passed');
