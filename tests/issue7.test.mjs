// Issue #7: ask when two unmatched item numbers differ only by O/0 or I/l/1.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../src/words.js');
const C = require('../src/core.js');

const META = [
  ['Invoice No:', 'INV-7'],
  ['Buyer:', 'Holmvik Trading B.V.'],
  ['Incoterms:', 'FOB'],
  ['Currency:', 'USD']
];

const read = (rows) => C.readDocument(rows, C.detectTable(rows));
const check = (inv, pl, opts) => C.compareDocuments(read(inv), read(pl), opts);

// 1. Must be found: A10 vs A1O (and I/l/1) with similar description or same quantity becomes one possible_match.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['A10', 'Cotton T-shirt', 100],
    ['B-I2', 'Wool Scarf', 50]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['A1O', 'Cotton T-shirt', 100],
    ['B-12', 'Wool Scarf', 40]
  ];
  const res = check(inv, pl);
  assert.deepEqual(res.issues.map((i) => i.code), ['possible_match', 'possible_match']);
  // B-I2 vs B-12 also surfaces its quantity difference in the question.
  const bIssue = res.issues.find((i) => i.params.a.includes('B-I2'));
  assert.deepEqual(bIssue.params.quantity, [50, 40]);

  // Confirming "same" compares them normally; confirming "different" reports both as missing.
  const aId = res.issues.find((i) => i.params.a.includes('A10')).ref;
  const bId = bIssue.ref;
  const answered = check(inv, pl, { sameItems: { [aId]: true, [bId]: false } });
  assert.equal(answered.issues.some((i) => i.code === 'possible_match'), false);
  assert.deepEqual(answered.issues.map((i) => i.code), ['missing_on_packing', 'missing_on_invoice']);
}

// 2. Same quantity alone is enough when SKUs differ only by O/0 or I/l/1.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['L05', 'Alpha', 25]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['1O5', 'Beta', 25]
  ];
  const res = check(inv, pl);
  assert.deepEqual(res.issues.map((i) => i.code), ['possible_match']);
}

// 3. Must not raise an alarm / must not suggest: A10 vs A11 are never suggested as the same item.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['A10', 'Cotton T-shirt', 100]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['A11', 'Cotton T-shirt', 100]
  ];
  const res = check(inv, pl);
  assert.deepEqual(res.issues.map((i) => i.code), ['missing_on_packing', 'missing_on_invoice']);
}

// 4. Must not suggest when neither description is similar nor quantity matches.
{
  const inv = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['A10', 'Cotton T-shirt white', 100]
  ];
  const pl = [
    ...META,
    ['Item No', 'Description', 'Qty'],
    ['A1O', 'Leather belt black', 5]
  ];
  const res = check(inv, pl);
  assert.deepEqual(res.issues.map((i) => i.code), ['missing_on_packing', 'missing_on_invoice']);
}

console.log('issue #7 tests passed');
