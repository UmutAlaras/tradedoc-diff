// Issue #13: warn when a document's labelled delivery term differs from the term in its total row.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../src/words.js');
const C = require('../src/core.js');
require('../src/i18n.js');
const M = require('../src/letter.js');
const R = require('../src/report.js');

const BASE_META = [
  ['Invoice No:', 'INV-13'],
  ['Seller:', 'Kestrel Exports Ltd.'],
  ['Buyer:', 'Holmvik Trading B.V.'],
  ['Currency:', 'USD']
];

const read = (rows) => C.readDocument(rows, C.detectTable(rows));
const check = (inv, pl) => C.compareDocuments(read(inv), read(pl));

// 1. Must be found: PDF-style invoice with Incoterms: FOB Mumbai at top and ["", "", "", "TOTAL (FCA)", "33,700.00 USD"] in total row.
{
  const invRows = [
    ...BASE_META,
    ['Incoterms:', 'FOB Mumbai'],
    ['Item No', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Cotton fabric', 1000, 33.7, 33700],
    ['', '', '', 'TOTAL (FCA)', '33,700.00 USD']
  ];
  // Packing list has no delivery term at all: warning must still fire on the invoice.
  const plRows = [
    ...BASE_META,
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Cotton fabric', 1000]
  ];
  const invDoc = read(invRows);
  const plDoc = read(plRows);
  assert.ok(invDoc.places.details.delivery_term, 'labelled delivery term place must be recorded');
  assert.ok(invDoc.places.details.delivery_term_total, 'total row delivery term place must be recorded');
  assert.equal(invDoc.places.details.delivery_term_total.col, 3);

  const res = C.compareDocuments(invDoc, plDoc);
  const issue = res.issues.find((i) => i.code === 'mixed_delivery_term');
  assert.ok(issue, 'must warn when labelled term differs from total row term');
  assert.equal(issue.severity, 'warning');
  assert.equal(issue.params.doc, 'invoice');
  assert.equal(issue.params.a, 'FOB');
  assert.equal(issue.params.b, 'FCA');
  assert.deepEqual(issue.at, [
    { doc: 'invoice', detail: 'delivery_term' },
    { doc: 'invoice', detail: 'delivery_term_total' }
  ]);
  assert.match(issue.message, /invoice.*FOB.*FCA/i);

  // Appears in Excel report and correction e-mail in both EN and TR.
  const reportEn = R.buildReportSheets(res, 'en');
  assert.ok(reportEn[0].rows.some((r) => /FOB.*FCA/.test(r[1])));
  const reportTr = R.buildReportSheets(res, 'tr');
  assert.ok(reportTr[0].rows.some((r) => /FOB.*FCA/.test(r[1])));

  const mailEn = M.write(res, new Map(), 'en', 'INV-13');
  assert.match(mailEn, /FOB.*FCA/);
  const mailTr = M.write(res, new Map(), 'tr', 'INV-13');
  assert.match(mailTr, /FOB.*FCA/);
}

// 2. Works for packing list too, and labelled term is still the one compared with the other document.
{
  const invRows = [
    ...BASE_META,
    ['Incoterms:', 'FOB Izmir'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  const plRows = [
    ...BASE_META,
    ['Incoterms:', 'FOB Izmir'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10],
    ['TOTAL (CIF)', '', '10']
  ];
  const res = check(invRows, plRows);
  assert.deepEqual(res.issues.map((i) => i.code), ['mixed_delivery_term']);
  assert.equal(res.issues[0].params.doc, 'packing');
  // Because labelled terms both say FOB Izmir, there is no cross-document detail_mismatch.
  assert.equal(res.issues.some((i) => i.code === 'detail_mismatch'), false);
}

// 3. Must not raise an alarm: same term in both places, including CNF / C&F / CFR equivalence.
{
  const invSame = [
    ...BASE_META,
    ['Incoterms:', 'FOB Mumbai'],
    ['Item No', 'Description', 'Qty', 'Amount'],
    ['A-1', 'Valve', 10, 500],
    ['TOTAL (FOB)', '', '', '500 USD']
  ];
  const plSame = [
    ...BASE_META,
    ['Incoterms:', 'FOB Mumbai'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  assert.deepEqual(check(invSame, plSame).issues, []);

  const invCfr = [
    ...BASE_META,
    ['Incoterms:', 'CFR Rotterdam'],
    ['Item No', 'Description', 'Qty', 'Amount'],
    ['A-1', 'Valve', 10, 500],
    ['TOTAL (C&F)', '', '', '500 USD']
  ];
  const plCnf = [
    ...BASE_META,
    ['Incoterms:', 'CNF Rotterdam'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  assert.deepEqual(check(invCfr, plCnf).issues, []);
}

// 4. Must not raise an alarm: price breakdown with Freight / Insurance (FOB value + Freight + Insurance = Total CIF).
{
  const invBreakdown = [
    ...BASE_META,
    ['Incoterms:', 'FOB Mumbai'],
    ['Item No', 'Description', 'Qty', 'Amount'],
    ['A-1', 'Valve', 10, 500],
    ['Subtotal', '', '', 500],
    ['Freight', '', '', 80],
    ['Insurance', '', '', 20],
    ['TOTAL CIF', '', '', 600]
  ];
  const plClean = [
    ...BASE_META,
    ['Incoterms:', 'FOB Mumbai'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'Valve', 10]
  ];
  const res = check(invBreakdown, plClean);
  assert.equal(res.issues.some((i) => i.code === 'mixed_delivery_term'), false);
}

// 5. Must not raise an alarm: terms in notes, bank details, or item descriptions.
{
  const invNotes = [
    ...BASE_META,
    ['Incoterms:', 'FOB Mumbai'],
    ['Item No', 'Description', 'Qty', 'Amount'],
    ['A-1', 'FCA certified brass valve', 10, 500],
    ['TOTAL', '', '', 500],
    ['Bank details: North Bank CIF branch, account 000123'],
    ['Note: DDP delivery available on request.']
  ];
  const plClean = [
    ...BASE_META,
    ['Incoterms:', 'FOB Mumbai'],
    ['Item No', 'Description', 'Qty'],
    ['A-1', 'FCA certified brass valve', 10]
  ];
  assert.deepEqual(check(invNotes, plClean).issues, []);
}

console.log('issue #13 tests passed');
