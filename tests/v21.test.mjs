import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../src/core.js');
const P = require('../src/pdf.js');
require('../src/i18n.js');

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
async function readPdf(path) {
  const task = pdfjs.getDocument({ data: new Uint8Array(readFileSync(new URL(path, import.meta.url))), isEvalSupported: false, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) pages.push(P.wordsFromTextContent((await (await doc.getPage(i)).getTextContent()).items));
  await task.destroy();
  return P.pagesToRows(pages);
}
function documentData({ rows, refs }) {
  const table = C.detectTable(rows);
  return {
    items: C.extractItems(rows, table.headerRow, table.mapping, refs),
    declared: C.extractDeclaredTotals(rows, table.headerRow, table.mapping),
    references: C.extractReferences(rows, table.headerRow)
  };
}
function compareDocs(a, b, opts = {}) {
  return C.compare(a.items, b.items, {
    ...opts,
    declaredTotals: { invoice: a.declared, packing: b.declared },
    references: { invoice: a.references, packing: b.references }
  });
}

// The supplied PDFs have exactly four planted discrepancies.
{
  const invoice = documentData(await readPdf('./fixtures/umut1/invoice.pdf'));
  const packing = documentData(await readPdf('./fixtures/umut1/packing.pdf'));
  const result = compareDocs(invoice, packing);
  assert.deepEqual(result.issues.map((i) => [i.code, i.params.field || i.params.label, i.params.a, i.params.b]), [
    ['num_mismatch', 'quantity', 250, 240],
    ['text_mismatch', 'hs_code', '8481.30.91', '8481.30.99'],
    ['declared_total_mismatch', 'cartons', 30, 32],
    ['declared_total_mismatch', 'gross_weight', 940, 955]
  ]);
  assert.equal(result.issues.length, 4);
  const cartonIssue = result.issues.find((i) => i.code === 'declared_total_mismatch' && i.params.field === 'cartons');
  assert.equal(cartonIssue.message, 'Total cartons: 30 on the invoice, 32 on the packing list.');
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.messages.declared_total_mismatch(cartonIssue.params, String),
    'Toplam koli: faturada 30, çeki listesinde 32.');
}

// The sample line sums already cover declared quantity, so no duplicate is reported.
{
  const load = (path) => {
    const rows = C.parseCSV(readFileSync(new URL(path, import.meta.url), 'utf8'));
    return documentData({ rows });
  };
  const invoice = load('../samples/commercial-invoice.csv');
  const packing = load('../samples/packing-list.csv');
  const result = compareDocs(invoice, packing);
  assert.equal(result.issues.length, 6);
  assert.equal(result.issues.some((i) => i.code === 'declared_total_mismatch' && i.params.field === 'quantity'), false);
}

// Comma-decimal documents parse a dot followed by three digits as a thousands separator.
{
  assert.equal(C.parseNumber('1.000'), 1);
  const rows = [
    ['Item', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['1', 'A', '1.000', '12,50', '12.500,00']
  ];
  const table = C.detectTable(rows);
  const items = C.extractItems(rows, table.headerRow, table.mapping);
  assert.equal(items[0].quantity, 1000);
  assert.equal(items[0].unit_price, 12.5);
  assert.equal(items[0].amount, 12500);
}

// Numeric-only item columns are line numbers, so reordered descriptions still match.
{
  const a = [
    { sku: '1', description: 'Red valve', quantity: 2 },
    { sku: '2', description: 'Blue valve', quantity: 3 }
  ];
  const b = [
    { sku: '1', description: 'Blue valve', quantity: 3 },
    { sku: '2', description: 'Red valve', quantity: 2 }
  ];
  const result = C.compare(a, b);
  assert.equal(result.key, 'description');
  assert.equal(result.issues.length, 0);
}

// Unit differences require a manual check and suppress the misleading numeric mismatch.
{
  const a = C.extractItems([
    ['Item', 'Description', 'Qty', 'Gross Weight'],
    ['A', 'Fasteners', '12 PCS', '2 kg']
  ], 0, C.mapColumns(['Item', 'Description', 'Qty', 'Gross Weight']));
  const b = C.extractItems([
    ['Item', 'Description', 'Qty', 'Gross Weight'],
    ['A', 'Fasteners', '1 DOZ', '4 lbs']
  ], 0, C.mapColumns(['Item', 'Description', 'Qty', 'Gross Weight']));
  const result = C.compare(a, b);
  assert.deepEqual(result.issues.map((i) => i.code), ['units_differ', 'num_mismatch']);
  assert.match(result.issues[0].message, /units differ \(PCS vs DOZ\), check by hand/);
  assert.equal(result.issues[1].params.converted, true);
}

// Label-value totals are read under the table; totals and references are compared.
{
  const invoiceRows = [
    ['Item', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A', 'Valve', '2', '5', '10'],
    ['', 'Total Packages: 3 Cartons', '', '', ''],
    ['', 'Total Gross Weight: 20.00 kg', '', '', ''],
    ['', 'Invoice No:', 'INV-1', 'PO No:', 'PO-1'],
    ['', 'AWB: 12345']
  ];
  const packingRows = [
    ['Item', 'Description', 'Qty', 'Cartons', 'Gross Weight'],
    ['A', 'Valve', '2', '4', '25 kg'],
    ['', 'Total Gross Weight: 25.00 kg'],
    ['', 'Ref. Invoice No:', 'INV-1', 'Purchase Order:', 'PO-2'],
    ['', 'AWB: 99999']
  ];
  const a = documentData({ rows: invoiceRows });
  const b = documentData({ rows: packingRows });
  const result = compareDocs(a, b);
  assert.equal(a.declared.cartons, 3);
  assert.equal(a.declared.gross_weight, 20);
  assert.equal(result.issues.filter((i) => i.code === 'declared_total_mismatch').length, 2);
  assert.equal(result.issues.filter((i) => i.code === 'reference_mismatch').length, 2);
  assert.ok(result.notices.some((i) => i.code === 'total_not_found' && i.params.field === 'net_weight'));
  assert.ok(result.totals.cartons.invoice === 3);
}

// A TOTAL row is also exposed as declared totals, independently of label-value blocks.
{
  const rows = [
    ['Item', 'Description', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight', 'Amount'],
    ['A', 'Valve', '2', '3', '4 kg', '5 kg', '10'],
    ['TOTAL', '', '2', '3', '4 kg', '5 kg', '10']
  ];
  const table = C.detectTable(rows);
  const declared = C.extractDeclaredTotals(rows, table.headerRow, table.mapping);
  assert.deepEqual(
    { quantity: declared.quantity, cartons: declared.cartons, net_weight: declared.net_weight, gross_weight: declared.gross_weight, subtotal: declared.subtotal },
    { quantity: 2, cartons: 3, net_weight: 4, gross_weight: 5, subtotal: 10 }
  );
}

// Line amounts vs subtotal and subtotal + freight + insurance vs invoice value.
{
  const rows = [
    ['Item', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A', 'Valve', '2', '5', '10'],
    ['', 'Subtotal:', '', '', '11'],
    ['', 'Freight:', '', '', '1'],
    ['', 'Insurance:', '', '', '1'],
    ['', 'Total Invoice Value:', '', '', '14']
  ];
  const declared = C.extractDeclaredTotals(rows, 0, C.mapColumns(rows[0]));
  const result = C.compare(C.extractItems(rows, 0, C.mapColumns(rows[0])), [], {
    declaredTotals: { invoice: declared, packing: {} }
  });
  assert.deepEqual(result.issues.filter((i) => i.code === 'amount_arithmetic').map((i) => i.params.check), ['lines', 'invoice']);
}

// New English core issue messages have matching Turkish implementations.
{
  const codes = Object.keys(C.MESSAGES_EN);
  for (const code of codes) assert.equal(typeof globalThis.TradeDocI18n.LANGS.tr.messages[code], 'function', `Turkish is missing ${code}`);
}

console.log('v2.1 tests passed');
