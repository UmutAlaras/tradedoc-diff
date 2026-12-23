import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../src/core.js');
const X = require('../src/xlsx.js');
require('../src/i18n.js');
const R = require('../src/report.js');

const extract = (rows) => {
  const table = C.detectTable(rows);
  return C.extractItems(rows, table.headerRow, table.mapping);
};

// Workbook defaults skip hidden sheets and prefer packing-list names on the packing side.
{
  const names = ['Cover', 'Invoice', 'PL - Çeki', 'Archive'];
  const visibility = [true, true, true, false];
  assert.equal(C.pickDefaultSheet(names, visibility, 'invoice', true), 0);
  assert.equal(C.pickDefaultSheet(names, visibility, 'packing', true), 2);
  assert.equal(C.pickDefaultSheet(names, visibility, 'packing', false), 0);
  assert.equal(C.pickDefaultSheet(['Invoice', 'Details', 'Archive'], [true, true, false], 'packing', true), 1);
  assert.equal(C.pickDefaultSheet(['Hidden', 'Visible'], [false, true], 'invoice', false), 1);
  assert.equal(C.pickDefaultSheet(['Hidden'], [false], 'packing', true), -1);
}

// XLSX hidden-row attributes accept the OOXML boolean forms.
{
  assert.equal(X.isHiddenRow('1'), true);
  assert.equal(X.isHiddenRow('true'), true);
  assert.equal(X.isHiddenRow('TRUE'), true);
  assert.equal(X.isHiddenRow('0'), false);
  assert.equal(X.isHiddenRow(null), false);
}

// Subtotal rows are skipped, but a final total still stops item extraction.
{
  for (const subtotal of ['Subtotal', 'Ara toplam', 'Page total']) {
    const rows = [
      ['Item', 'Description', 'Qty'],
      ['A', 'Valve A', '1'],
      [subtotal, '', '1'],
      ['B', 'Valve B', '2'],
      ['Grand total', '', '3'],
      ['C', 'Valve C', '4']
    ];
    assert.deepEqual(extract(rows).map((item) => item.sku), ['A', 'B']);
  }
}

// Number style detection includes items after a subtotal and stops at the final total.
{
  const rows = [
    ['Item', 'Description', 'Qty'],
    ['A', 'Valve A', '1,5'],
    ['Subtotal', '', '1.25'],
    ['B', 'Valve B', '2,5'],
    ['Grand total', '', '4,0'],
    ['C', 'Valve C', '3.5']
  ];
  const table = C.detectTable(rows);
  assert.equal(C.detectNumberStyle(rows, table.headerRow, table.mapping), 'comma');
}

// Ambiguous-number checks skip subtotal values while checking later item rows.
{
  const subtotalOnly = [
    ['Item', 'Description', 'Qty'],
    ['A', 'Valve A', '1'],
    ['Subtotal', '', '1.234'],
    ['B', 'Valve B', '2'],
    ['Grand total', '', '3'],
    ['C', 'Valve C', '1.234']
  ];
  const table = C.detectTable(subtotalOnly);
  assert.equal(C.hasAmbiguousNumbers(subtotalOnly, table.headerRow, table.mapping), false);

  const itemAfterSubtotal = [
    ...subtotalOnly.slice(0, 3),
    ['B', 'Valve B', '1.234'],
    ...subtotalOnly.slice(4)
  ];
  assert.equal(C.hasAmbiguousNumbers(itemAfterSubtotal, table.headerRow, table.mapping), true);
}

// A final table total takes precedence over multiple in-table subtotals.
{
  const rows = [
    ['Item', 'Description', 'Qty', 'Amount'],
    ['A', 'Valve A', '1', '10'],
    ['Subtotal', '', '1', '10'],
    ['B', 'Valve B', '2', '12'],
    ['Sub total', '', '2', '12'],
    ['Grand total', '', '3', '22']
  ];
  const table = C.detectTable(rows);
  const declared = C.extractDeclaredTotals(rows, table.headerRow, table.mapping);
  assert.equal(declared.subtotal, 22);
}

// An invoice subtotal between items does not make matching packing-list items appear missing.
{
  const invoiceRows = [
    ['Item', 'Description', 'Qty'],
    ['A', 'Valve A', '1'],
    ['Subtotal', '', '1'],
    ['B', 'Valve B', '2'],
    ['Grand total', '', '3']
  ];
  const packingRows = [
    ['Item', 'Description', 'Qty'],
    ['A', 'Valve A', '1'],
    ['B', 'Valve B', '2']
  ];
  const result = C.compare(extract(invoiceRows), extract(packingRows));
  assert.equal(result.issues.length, 0);
}

console.log('v2.3 tests passed');

// A product whose name starts with "Transfer" is an item, not a carried-forward row.
{
  const rows = [['Description', 'Qty'], ['Transfer pump', 4], ['Transfer', ''], ['Valve', 2]];
  const t = C.detectTable(rows);
  assert.deepEqual(C.extractItems(rows, t.headerRow, t.mapping).map((i) => i.description), ['Transfer pump', 'Valve']);
}

// Vertical merges fill identifiers only, preserve numeric cells, and warn on merged numeric columns.
{
  const rows = [
    ['SKU', 'Description', 'Qty'],
    ['A1', 'Valve', 3],
    ['', '', ''],
    ['', '', ''],
    ['B2', 'Other item', 1]
  ];
  const mapping = { sku: 0, description: 1, quantity: 2 };
  const original = rows.map((row) => row.slice());
  const filled = C.fillMerged(rows, [
    { r0: 1, c0: 0, r1: 3, c1: 0 },
    { r0: 1, c0: 1, r1: 3, c1: 1 },
    { r0: 1, c0: 2, r1: 3, c1: 2 }
  ], mapping);
  assert.deepEqual(filled.slice(1, 4), [
    ['A1', 'Valve', 3],
    ['A1', 'Valve', ''],
    ['A1', 'Valve', '']
  ]);
  assert.deepEqual(filled[4], rows[4]);
  assert.deepEqual(rows, original);
  assert.notEqual(filled, rows);
  assert.equal(filled.hasNumericMerge, true);

  const notices = C.compare([], [], {
    mergedNumericDocs: filled.hasNumericMerge ? ['packing', 'packing'] : []
  }).notices;
  assert.deepEqual(notices.filter((notice) => notice.code === 'merged_numeric_cells').map((notice) => [
    notice.severity, notice.message
  ]), [['info', 'Merged cells in number columns: check those totals by hand.']]);
}

// Conflicting HS codes and origins on repeated item lines are reported per document.
{
  const compareLines = (invoice) => C.compare(invoice, [
    { sku: 'A-100', hs_code: '6109.10', origin: 'Turkey' }
  ]);
  const mixedHs = compareLines([
    { sku: 'A-100', hs_code: '6109.10', origin: 'Turkey' },
    { sku: 'A-100', hs_code: '6110.20', origin: 'Turkey' }
  ]);
  const hsIssue = mixedHs.issues.find((issue) => issue.code === 'mixed_hs_code');
  assert.equal(hsIssue.severity, 'error');
  assert.equal(hsIssue.message, '"A-100" has different HS codes on several lines of the invoice: 6109.10, 6110.20.');
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.messages.mixed_hs_code(hsIssue.params),
    '"A-100" faturanın birkaç satırında farklı GTİP ile yazılmış: 6109.10, 6110.20.');
  assert.deepEqual(R.buildReportSheets(mixedHs, 'en')[0].rows[0], ['error', hsIssue.message, 'a100']);

  const sameHs = compareLines([
    { sku: 'A-100', hs_code: '6109.10', origin: 'Turkey' },
    { sku: 'A-100', hs_code: '6109.10.00.10', origin: 'Turkey' }
  ]);
  assert.equal(sameHs.issues.some((issue) => issue.code === 'mixed_hs_code'), false);

  const mixedOrigin = compareLines([
    { sku: 'A-100', hs_code: '6109.10', origin: 'Turkey' },
    { sku: 'A-100', hs_code: '6109.10', origin: 'China' }
  ]);
  const originIssue = mixedOrigin.issues.find((issue) => issue.code === 'mixed_origin');
  assert.equal(originIssue.severity, 'warning');
  assert.equal(originIssue.message, '"A-100" has different origins on several lines of the invoice: Turkey, China.');
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.messages.mixed_origin(originIssue.params),
    '"A-100" faturanın birkaç satırında farklı menşe ile yazılmış: Turkey, China.');

  const emptyOrigin = compareLines([
    { sku: 'A-100', hs_code: '6109.10', origin: 'Turkey' },
    { sku: 'A-100', hs_code: '6109.10', origin: '' }
  ]);
  assert.equal(emptyOrigin.issues.some((issue) => issue.code === 'mixed_origin'), false);

  const sameOrigin = compareLines([
    { sku: 'A-100', hs_code: '6109.10', origin: 'TR' },
    { sku: 'A-100', hs_code: '6109.10', origin: 'Turkey' }
  ]);
  assert.equal(sameOrigin.issues.some((issue) => issue.code === 'mixed_origin'), false);
}

// Unit and origin synonyms compare canonically without matching words inside other text.
{
  const compareFields = (invoice, packing) => C.compare(
    [{ sku: 'A-100', ...invoice }],
    [{ sku: 'A-100', ...packing }]
  );
  for (const [a, b] of [['Adet', 'PCS'], ['KG', 'Kgs']]) {
    assert.equal(compareFields({ unit: a }, { unit: b }).issues.length, 0);
  }
  assert.equal(compareFields({ unit: 'PCS' }, { unit: 'KG' }).issues.some((issue) =>
    issue.code === 'text_mismatch' && issue.params.field === 'unit'), true);

  const unitRows = [
    ['SKU', 'Description', 'Qty', 'Unit'],
    ['A-100', 'A valve unit no. 4', '1,200 PCS', 'PCS'],
    ['B-200', 'A valve unit no. 5', '4 units in a box', 'item no unit']
  ];
  const unitItems = C.extractItems(unitRows, 0, { sku: 0, description: 1, quantity: 2, unit: 3 });
  assert.equal(unitItems[0].quantity, 1200);
  assert.equal(unitItems[0]._units.quantity, 'PCS');
  assert.equal(unitItems[1]._units.quantity, '');

  for (const [a, b] of [
    ['TR', 'Türkiye'],
    ['Türkiye', 'Made in Turkey'],
    ['country of origin: Turkey', 'Republic of Türkiye']
  ]) {
    assert.equal(compareFields({ origin: a }, { origin: b }).issues.some((issue) =>
      issue.code === 'text_mismatch' && issue.params.field === 'origin'), false);
  }
  assert.equal(compareFields({ origin: 'Turkey' }, { origin: 'China' }).issues.some((issue) =>
    issue.code === 'text_mismatch' && issue.params.field === 'origin'), true);
  assert.equal(compareFields({ origin: 'Atlantis' }, { origin: 'atlantis' }).issues.length, 0);
}

// Invoice-only charge and service lines are informational, not missing goods or shipped totals.
{
  const rows = [
    ['SKU', 'Description', 'HS Code', 'Quantity', 'Cartons', 'Net Weight', 'Gross Weight', 'Amount'],
    ['A-100', 'Valve', '8481.30', 10, 2, 20, 22, 100],
    ['FRT', 'Freight', '', 1, 1, 1, 1, 50],
    ['DISC', 'Discount', '', 0, 0, 0, 0, -5]
  ];
  const packingRows = [
    ['SKU', 'Description', 'HS Code', 'Quantity', 'Cartons', 'Net Weight', 'Gross Weight', 'Amount'],
    ['A-100', 'Valve', '8481.30', 10, 2, 20, 22, 100]
  ];
  const mapping = { sku: 0, description: 1, hs_code: 2, quantity: 3, cartons: 4, net_weight: 5, gross_weight: 6, amount: 7 };
  const invoice = C.extractItems(rows, 0, mapping);
  const packing = C.extractItems(packingRows, 0, mapping);
  const result = C.compare(invoice, packing);
  const chargeNotices = result.notices.filter((notice) => notice.code === 'charge_line');

  assert.equal(result.issues.some((issue) => issue.code === 'missing_on_packing'), false);
  assert.equal(chargeNotices.length, 2);
  assert.equal(chargeNotices[0].message, '"Freight" looks like a charge or service line; it was not looked for on the packing list.');
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.messages.charge_line(chargeNotices[0].params),
    '"Freight" bir masraf ya da hizmet satırı gibi görünüyor; çeki listesinde aranmadı.');
  assert.equal(C.summaryState(result).state, 'clean');
  assert.equal(result.totals.quantity.invoice, 10);
  assert.equal(result.totals.cartons.invoice, 2);
  assert.equal(result.totals.net_weight.invoice, 20);
  assert.equal(result.totals.gross_weight.invoice, 22);
  assert.equal(result.totals.amount.invoice, 145);

  const freightliner = C.compare([
    { sku: 'F-1', description: 'Freightliner truck parts', quantity: 1 }
  ], []);
  assert.equal(freightliner.issues.some((issue) => issue.code === 'missing_on_packing'), true);

  const skuFallback = C.compare([{ sku: 'Navlun', description: '', quantity: 1 }], []);
  assert.equal(skuFallback.notices.some((notice) => notice.code === 'charge_line'), true);

  const turkishCharge = C.compare([{ sku: 'FEE', description: 'Gümrük masrafı', quantity: 1 }], []);
  assert.equal(turkishCharge.notices.some((notice) => notice.code === 'charge_line'), true);

  const sharedCharge = C.compare(
    [{ sku: 'FRT', description: 'Freight', quantity: 1, amount: 50 }],
    [{ sku: 'FRT', description: 'Freight', quantity: 1, amount: 40 }]
  );
  assert.equal(sharedCharge.notices.some((notice) => notice.code === 'charge_line'), false);
  assert.equal(sharedCharge.issues.some((issue) => issue.code === 'num_mismatch' && issue.params.field === 'amount'), true);
}

// Sequential numeric item numbers are line numbers, while other numeric SKUs remain identifiers.
{
  const invoice = Array.from({ length: 25 }, (_, i) => ({
    sku: String(i + 1), description: `Product ${i + 1}`, quantity: 1
  }));
  const packing = Array.from({ length: 25 }, (_, i) => ({
    sku: String(i + 1), description: `Product ${25 - i}`, quantity: 1
  }));
  assert.equal(C.compare(invoice, packing).key, 'description');

  const numericSkus = [1001, 1002, 1005].map((sku) => ({ sku: String(sku), description: `Product ${sku}`, quantity: 1 }));
  assert.equal(C.compare(numericSkus, numericSkus).key, 'sku');
}

// Nonpositive line values warn, except commercial values on free-of-charge and charge lines.
{
  const zeroQuantity = C.compare(
    [{ sku: 'A-100', description: 'Valve', quantity: 0, row: 7 }],
    [{ sku: 'A-100', description: 'Valve', quantity: 1, row: 4 }]
  );
  const qtyWarning = zeroQuantity.issues.find((issue) => issue.code === 'nonpositive_value');
  assert.deepEqual(qtyWarning.params, { doc: 'invoice', row: 7, field: 'quantity', value: 0 });
  assert.equal(qtyWarning.message, 'Invoice row 7: quantity is 0.');
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.messages.nonpositive_value(
    qtyWarning.params, (value) => String(value), globalThis.TradeDocI18n.LANGS.tr.fields
  ), 'Fatura satır 7: miktar 0.');

  const freeOfCharge = C.compare(
    [{ sku: 'A-100', description: 'FOC sample', quantity: 1, unit_price: 0, amount: 0 }],
    [{ sku: 'A-100', description: 'FOC sample', quantity: 1, unit_price: 2, amount: 2 }]
  );
  assert.equal(freeOfCharge.issues.some((issue) => issue.code === 'nonpositive_value'), false);

  const freeQuantity = C.compare(
    [{ sku: 'A-100', description: 'FOC', quantity: 0 }],
    [{ sku: 'A-100', description: 'FOC', quantity: 1 }]
  );
  assert.equal(freeQuantity.issues.some((issue) =>
    issue.code === 'nonpositive_value' && issue.params.field === 'quantity'), true);

  const pdfRow = C.compare(
    [{ sku: 'A-100', description: 'Valve', net_weight: 1 }],
    [{ sku: 'A-100', description: 'Valve', net_weight: -2, row: { page: 2, line: 4 } }]
  ).issues.find((issue) => issue.code === 'nonpositive_value');
  assert.equal(pdfRow.message, 'Packing list page 2, line 4: net weight is -2.');
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.messages.nonpositive_value(
    pdfRow.params, (value) => String(value), globalThis.TradeDocI18n.LANGS.tr.fields
  ), 'Çeki listesi sayfa 2, satır 4: net ağırlık -2.');

  const discount = C.compare([
    { sku: 'DISC', description: 'Discount', quantity: -1, net_weight: 0, gross_weight: -1, unit_price: -5, amount: -5 }
  ], []);
  assert.equal(discount.issues.some((issue) => issue.code === 'nonpositive_value'), false);
}
