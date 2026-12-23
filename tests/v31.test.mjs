import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../src/core.js');
require('../src/i18n.js');
const R = require('../src/report.js');
const TR = globalThis.TradeDocI18n.LANGS.tr;

const read = (rows) => C.readDocument(rows, C.detectTable(rows));
const check = (invoice, packing, opts) => C.compareDocuments(read(invoice), read(packing), opts);
const fieldNotes = (r) => r.notices.filter((n) => n.code === 'field_not_checked');

const META = [
  ['Invoice No:', 'INV-100'],
  ['Buyer:', 'Holmvik Trading B.V.'],
  ['Incoterms:', 'FOB Mersin'],
  ['Currency:', 'USD']
];
const HEAD = ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'];
const full = (...rows) => [...META, HEAD, ...rows];

const inv = full(
  ['A-1', 'Valve', '8481.30', 10, 2, 20, 22],
  ['B-2', 'Bolt', '7318.15', 20, 4, 30, 34]
);

// Complete and identical documents stay clean with no notices.
{
  const r = check(inv, inv);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.notices, []);
  assert.equal(C.summaryState(r).state, 'clean');
}

// Packing list without a quantity column: single notice and incomplete summary.
{
  const plNoQty = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 2, 20, 22],
    ['B-2', 'Bolt', '7318.15', 4, 30, 34]
  ];
  const r = check(inv, plNoQty);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(fieldNotes(r).map((n) => n.params), [{ field: 'quantity', doc: 'packing', items: [] }]);
  assert.equal(C.summaryState(r).state, 'incomplete');
  assert.equal(fieldNotes(r)[0].message, 'Quantity: not found on the packing list, not checked.');
  assert.equal(TR.messages.field_not_checked(fieldNotes(r)[0].params, String, TR.fields),
    'Miktar: çeki listesinde bulunamadı, kontrol edilmedi.');

  // Report export formats the notice in both languages.
  assert.ok(R.buildReportSheets(r, 'en')[0].rows.some((row) =>
    row[0] === 'info' && row[1] === 'Quantity: not found on the packing list, not checked.'));
  assert.ok(R.buildReportSheets(r, 'tr')[0].rows.some((row) =>
    row[0] === 'bilgi' && row[1] === 'Miktar: çeki listesinde bulunamadı, kontrol edilmedi.'));

  // Missing in both documents reports doc: 'either'.
  const both = check(plNoQty, plNoQty);
  assert.deepEqual(fieldNotes(both).map((n) => n.params), [{ field: 'quantity', doc: 'either', items: [] }]);
  assert.equal(C.summaryState(both).state, 'incomplete');
  assert.equal(fieldNotes(both)[0].message, 'Quantity: not found in either document, not checked.');
  assert.equal(TR.messages.field_not_checked(fieldNotes(both)[0].params, String, TR.fields),
    'Miktar: iki belgede de bulunamadı, kontrol edilmedi.');
}

// Packing list without an HS code column (and both without HS code).
{
  const plNoHs = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', 10, 2, 20, 22],
    ['B-2', 'Bolt', 20, 4, 30, 34]
  ];
  const r = check(inv, plNoHs);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(fieldNotes(r).map((n) => n.params), [{ field: 'hs_code', doc: 'packing', items: [] }]);
  assert.equal(C.summaryState(r).state, 'incomplete');

  const both = check(plNoHs, plNoHs);
  assert.deepEqual(fieldNotes(both).map((n) => n.params), [{ field: 'hs_code', doc: 'either', items: [] }]);
  assert.equal(C.summaryState(both).state, 'incomplete');
}

// Single blank quantity cell on the packing list, with and without a real mismatch elsewhere.
{
  const plBlankQty = full(
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22],
    ['B-2', 'Bolt', '7318.15', '', 4, 30, 34]
  );
  const r = check(inv, plBlankQty);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(fieldNotes(r).map((n) => n.params), [{ field: 'quantity', doc: 'packing', items: ['B-2 · Bolt'] }]);
  assert.equal(C.summaryState(r).state, 'incomplete');
  assert.equal(fieldNotes(r)[0].message, 'Quantity: missing on the packing list for B-2 · Bolt, not checked.');
  assert.equal(TR.messages.field_not_checked(fieldNotes(r)[0].params, String, TR.fields),
    'Miktar: çeki listesinde şu kalemlerde eksik (B-2 · Bolt), kontrol edilmedi.');

  const plDiffAndBlank = full(
    ['A-1', 'Valve', '8481.30', 8, 2, 20, 22],
    ['B-2', 'Bolt', '7318.15', '', 4, 30, 34]
  );
  const withDiff = check(inv, plDiffAndBlank);
  assert.deepEqual(withDiff.issues.map((i) => [i.code, i.params.field, i.params.a, i.params.b]), [
    ['num_mismatch', 'quantity', 10, 8]
  ]);
  assert.deepEqual(fieldNotes(withDiff).map((n) => n.params), [{ field: 'quantity', doc: 'packing', items: ['B-2 · Bolt'] }]);
  assert.equal(C.summaryState(withDiff).state, 'issues');
}

// A single item blank on both sides is still reported as unchecked.
{
  const blankHsBoth = full(
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22],
    ['B-2', 'Bolt', '', 20, 4, 30, 34]
  );
  const r = check(blankHsBoth, blankHsBoth);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(fieldNotes(r).map((n) => n.params), [
    { field: 'hs_code', doc: 'invoice', items: ['B-2 · Bolt'] },
    { field: 'hs_code', doc: 'packing', items: ['B-2 · Bolt'] }
  ]);
  assert.equal(C.summaryState(r).state, 'incomplete');
}

// Partial weight/carton blanks are reported; whole-column absence is left to total_not_found.
{
  const plPartialWeight = full(
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22],
    ['B-2', 'Bolt', '7318.15', 20, 4, '', 34]
  );
  const r = check(inv, plPartialWeight);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(fieldNotes(r).map((n) => n.params), [{ field: 'net_weight', doc: 'packing', items: ['B-2 · Bolt'] }]);
  assert.equal(C.summaryState(r).state, 'incomplete');

  const invNoWeights = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty'],
    ['A-1', 'Valve', '8481.30', 10],
    ['B-2', 'Bolt', '7318.15', 20]
  ];
  const noCol = check(invNoWeights, inv);
  assert.deepEqual(fieldNotes(noCol), []);
  assert.deepEqual(
    noCol.notices.filter((n) => n.code === 'total_not_found').map((n) => n.params.field).sort(),
    ['cartons', 'gross_weight', 'net_weight']
  );
}

// Multi-line item with one blank quantity line has an incomplete sum and is reported as unchecked.
{
  const invMultiBlank = full(
    ['A-1', 'Valve', '8481.30', 10, 2, 10, 11],
    ['A-1', 'Valve', '8481.30', '', 1, 10, 11]
  );
  const plMulti = full(['A-1', 'Valve', '8481.30', 10, 3, 20, 22]);
  const r = check(invMultiBlank, plMulti);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(fieldNotes(r).map((n) => n.params), [{ field: 'quantity', doc: 'invoice', items: ['A-1 · Valve'] }]);
  assert.equal(C.summaryState(r).state, 'incomplete');

  const plMultiDiff = full(['A-1', 'Valve', '8481.30', 15, 3, 20, 22]);
  const withDiff = check(invMultiBlank, plMultiDiff);
  assert.deepEqual(withDiff.issues.map((i) => [i.code, i.params.field, i.params.a, i.params.b]), [
    ['num_mismatch', 'quantity', 10, 15]
  ]);
  assert.deepEqual(fieldNotes(withDiff).map((n) => n.params), [{ field: 'quantity', doc: 'invoice', items: ['A-1 · Valve'] }]);
}

// Zero is a value, not a blank cell.
{
  const zeroDoc = full(['A-1', 'Valve', '8481.30', 0, 1, 10, 12]);
  const r = check(zeroDoc, zeroDoc);
  assert.deepEqual(fieldNotes(r), []);
  assert.ok(r.issues.some((i) => i.code === 'nonpositive_value' && i.params.field === 'quantity'));
}

// Charge lines and open suggested matches do not raise field_not_checked.
{
  const withCharge = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight', 'Amount'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22, 100],
    ['FRT', 'Freight', '', '', '', '', '', 50]
  ];
  const rSharedCharge = check(withCharge, withCharge);
  assert.deepEqual(fieldNotes(rSharedCharge), []);
  assert.equal(C.summaryState(rSharedCharge).state, 'clean');

  const invOnlyCharge = check(withCharge, full(['A-1', 'Valve', '8481.30', 10, 2, 20, 22]));
  assert.deepEqual(fieldNotes(invOnlyCharge), []);
  assert.equal(C.summaryState(invOnlyCharge).state, 'clean');

  const sugInv = [
    ...META,
    ['Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['Canvas bag', '4202.92', 10, 1, 5, 6],
    ['Leather belt brown', '4203.30', 200, 4, 20, 22]
  ];
  const sugPl = [
    ...META,
    ['Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['Canvas bag', '4202.92', 10, 1, 5, 6],
    ['Belt, genuine leather, brown', '', 180, 4, 20, 22]
  ];
  const rSuggested = check(sugInv, sugPl);
  assert.deepEqual(rSuggested.issues.map((i) => i.code), ['possible_match']);
  assert.deepEqual(fieldNotes(rSuggested), []);
}

// pair.unchecked marks partial rows and whole-column missing quantity, but not whole-column missing HS code.
{
  const clean = check(inv, inv);
  assert.deepEqual(clean.pairs.map((p) => p.unchecked), [[], []]);

  const plNoQty = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 2, 20, 22],
    ['B-2', 'Bolt', '7318.15', 4, 30, 34]
  ];
  assert.deepEqual(check(inv, plNoQty).pairs.map((p) => p.unchecked), [['quantity'], ['quantity']]);

  const plNoHs = [
    ...META,
    ['Item No', 'Description', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', 10, 2, 20, 22],
    ['B-2', 'Bolt', 20, 4, 30, 34]
  ];
  assert.deepEqual(check(inv, plNoHs).pairs.map((p) => p.unchecked), [[], []]);

  const plPartial = full(
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22],
    ['B-2', 'Bolt', '', '', 4, '', 34]
  );
  assert.deepEqual(check(inv, plPartial).pairs.map((p) => p.unchecked), [[], ['quantity', 'hs_code', 'net_weight']]);

  const bothBlankHs = full(
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22],
    ['B-2', 'Bolt', '', 20, 4, 30, 34]
  );
  assert.deepEqual(check(bothBlankHs, bothBlankHs).pairs.map((p) => p.unchecked), [[], ['hs_code']]);

  assert.equal(globalThis.TradeDocI18n.LANGS.en.ui.line_partial, 'not everything on this line could be checked');
  assert.equal(TR.ui.line_partial, 'bu satırda her şey kontrol edilemedi');
}

// Multi-line item with blank HS code on the first row uses the first filled HS code on a later row.
{
  const invLaterHs = full(
    ['A-1', 'Valve', '', 5, 1, 10, 11],
    ['A-1', 'Valve', '8481.30', 5, 1, 10, 11]
  );
  const plSameHs = full(['A-1', 'Valve', '8481.30', 10, 2, 20, 22]);
  const clean = check(invLaterHs, plSameHs);
  assert.deepEqual(clean.issues, []);
  assert.deepEqual(fieldNotes(clean), []);
  assert.deepEqual(clean.pairs[0].unchecked, []);
  assert.equal(C.summaryState(clean).state, 'clean');

  const plDiffHs = full(['A-1', 'Valve', '8481.99', 10, 2, 20, 22]);
  const diff = check(invLaterHs, plDiffHs);
  assert.deepEqual(diff.issues.map((i) => [i.code, i.params.field, i.params.a, i.params.b]), [
    ['text_mismatch', 'hs_code', '8481.30', '8481.99']
  ]);
  assert.deepEqual(fieldNotes(diff), []);

  // All lines blank on one item still triggers field_not_checked.
  const invAllBlankHs = full(
    ['A-1', 'Valve', '', 5, 1, 10, 11],
    ['A-1', 'Valve', '', 5, 1, 10, 11],
    ['B-2', 'Bolt', '7318.15', 20, 4, 30, 34]
  );
  const plTwo = full(
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22],
    ['B-2', 'Bolt', '7318.15', 20, 4, 30, 34]
  );
  const stillBlank = check(invAllBlankHs, plTwo);
  assert.deepEqual(fieldNotes(stillBlank).map((n) => n.params), [{ field: 'hs_code', doc: 'invoice', items: ['A-1 · Valve'] }]);
  assert.deepEqual(stillBlank.pairs.map((p) => p.unchecked), [['hs_code'], []]);
}

// SKU-less charge lines do not force description matching and stay separate by description.
{
  const invWithFreight = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight', 'Amount'],
    ['A1', 'Shirt', '6109.10', 10, 1, 5, 6, 100],
    ['B2', 'Jeans', '6203.42', 20, 2, 12, 13, 200],
    ['', 'Freight', '', '', '', '', '', 50]
  ];
  const plDiffDesc = full(
    ['A1', 'Knitted top', '6109.10', 10, 1, 5, 6],
    ['B2', 'Trousers blue', '6203.42', 20, 2, 12, 13]
  );
  const r = check(invWithFreight, plDiffDesc);
  assert.equal(r.key, 'sku');
  assert.equal(r.issues.some((i) => i.code.startsWith('missing_on_')), false);
  assert.deepEqual(r.notices.filter((n) => n.code === 'charge_line').map((n) => n.params.label), ['Freight']);
  assert.equal(r.pairs.find((p) => p.key.startsWith('charge:')).label, 'Freight');

  const plQtyDiff = full(
    ['A1', 'Knitted top', '6109.10', 10, 1, 5, 6],
    ['B2', 'Trousers blue', '6203.42', 18, 2, 12, 13]
  );
  const withQtyDiff = check(invWithFreight, plQtyDiff);
  assert.equal(withQtyDiff.key, 'sku');
  assert.ok(withQtyDiff.issues.some((i) => i.code === 'num_mismatch' && i.params.field === 'quantity' && i.params.a === 20 && i.params.b === 18));

  // Separate SKU-less charge lines do not merge and match across both documents.
  const invTwoCharges = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight', 'Amount'],
    ['A1', 'Shirt', '6109.10', 10, 1, 5, 6, 100],
    ['', 'Freight', '', '', '', '', '', 50],
    ['', 'Insurance', '', '', '', '', '', 15]
  ];
  const plTwoCharges = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight', 'Amount'],
    ['A1', 'Shirt', '6109.10', 10, 1, 5, 6, 100],
    ['', 'Freight', '', '', '', '', '', 50],
    ['', 'Insurance', '', '', '', '', '', 20]
  ];
  const shared = check(invTwoCharges, plTwoCharges);
  assert.equal(shared.key, 'sku');
  assert.deepEqual(shared.pairs.map((p) => p.label), ['A1 · Shirt', 'Freight', 'Insurance']);
  assert.deepEqual(shared.issues.map((i) => [i.code, i.params.label, i.params.field, i.params.a, i.params.b]), [
    ['num_mismatch', 'Insurance', 'amount', 15, 20]
  ]);
  assert.ok(R.buildReportSheets(shared, 'en')[0].rows.some((row) => row[2] === 'Insurance'));
  assert.equal(JSON.stringify(R.buildReportSheets(shared, 'en')).includes('charge:'), false);
  assert.deepEqual(fieldNotes(shared), []);

  // A real goods line without SKU still falls back to description matching.
  const invMissingSku = full(
    ['A1', 'Shirt', '6109.10', 10, 1, 5, 6],
    ['', 'Wool scarf', '6214.20', 5, 1, 2, 3]
  );
  assert.equal(check(invMissingSku, invMissingSku).key, 'description');

  // A document with only charge lines does not throw.
  const chargeOnly = [...META, ['Item No', 'Description', 'Amount'], ['', 'Freight', 50]];
  const onlySame = check(chargeOnly, chargeOnly);
  assert.deepEqual(onlySame.issues, []);
  assert.equal(onlySame.pairs.length, 1);
  assert.equal(onlySame.pairs[0].label, 'Freight');
  const onlyInv = C.compare(read(chargeOnly).items, []);
  assert.deepEqual(onlyInv.notices.filter((n) => n.code === 'charge_line').map((n) => n.params.label), ['Freight']);
}

console.log('v3.1 tests passed');
