import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../src/core.js');
require('../src/i18n.js');
const Z = require('../src/xlsx.js');
const R = require('../src/report.js');
const X = require('../vendor/sheetjs/xlsx.full.min.js');

// Repeated SKU lines add only quantity, cartons, weights and amount.
{
  const invoice = [
    { sku: 'A1', description: 'Valve', quantity: 1, cartons: 1, net_weight: 1, gross_weight: 2, unit_price: 5, amount: 5, row: 2 },
    { sku: 'A1', description: 'Valve', quantity: 2, cartons: 2, net_weight: 3, gross_weight: 4, unit_price: 6, amount: 12, row: 3 }
  ];
  const packing = [
    { sku: 'A1', description: 'Valve', quantity: 3, cartons: 3, net_weight: 4, gross_weight: 6, unit_price: 5, amount: 17, row: 2 }
  ];
  const result = C.compare(invoice, packing);
  const pair = result.pairs[0];
  assert.deepEqual(
    ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount', 'unit_price'].map((field) => pair.invoice[field]),
    [3, 3, 4, 6, 17, 5]
  );
  assert.deepEqual(result.issues.map((issue) => issue.code), ['mixed_unit_price']);
  assert.match(result.issues[0].message, /different unit prices/);
}

// Missing totals make a result incomplete, never a clean pass.
{
  const rows = [['Item', 'Description', 'Qty'], ['A1', 'Valve', '2']];
  const table = C.detectTable(rows);
  const items = C.extractItems(rows, table.headerRow, table.mapping);
  const result = C.compare(items, items);
  assert.equal(result.issues.length, 0);
  assert.equal(result.notices.length, 3);
  assert.deepEqual(C.summaryState(result), { state: 'incomplete', issues: 0, notices: 3, noticeSummary: 'no_diff' });
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.ui.no_diff_notices(3),
    'Kontrol edilebilenlerde fark yok — 3 kontrol yapılamadı');

  const withIssue = C.compare(items, [{ ...items[0], quantity: 3 }]);
  const summary = C.summaryState(withIssue);
  assert.equal(summary.state, 'issues');
  assert.equal(summary.issues, 1);
  assert.equal(summary.notices, 3);
  assert.equal(summary.noticeSummary, 'count');
  assert.equal(globalThis.TradeDocI18n.LANGS.en.ui.notices_count(summary.notices), '3 checks not possible');
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.ui.notices_count(summary.notices), '3 kontrol yapılamadı');
}

// Missing totals say whether both documents or just one document lack the value.
{
  const rows = [['Item', 'Description', 'Qty'], ['A1', 'Valve', '2']];
  const table = C.detectTable(rows);
  const items = C.extractItems(rows, table.headerRow, table.mapping);
  const bothMissing = C.compare(items, items).notices.find((notice) => notice.params.field === 'cartons');
  assert.equal(bothMissing.params.doc, 'either');
  assert.equal(bothMissing.message, 'Cartons: not found in either document, not checked.');
  assert.equal(globalThis.TradeDocI18n.LANGS.tr.messages.total_not_found(
    bothMissing.params, String, globalThis.TradeDocI18n.LANGS.tr.fields),
    'Koli: iki belgede de bulunamadı, kontrol edilmedi.');

  const invoiceItems = [{ ...items[0], cartons: 2 }];
  const oneMissing = C.compare(invoiceItems, items).notices.find((notice) => notice.params.field === 'cartons');
  assert.equal(oneMissing.params.doc, 'packing');
  assert.equal(oneMissing.message, 'Cartons: not found on the packing list, not checked.');
}

// An unknown decimal style flags dot-thousands-looking values; an explicit choice overrides detection.
{
  const rows = [['Item', 'Description', 'Qty'], ['A1', 'Valve', '1.234']];
  const table = C.detectTable(rows);
  assert.equal(C.detectNumberStyle(rows, table.headerRow, table.mapping), null);
  assert.equal(C.hasAmbiguousNumbers(rows, table.headerRow, table.mapping), true);
  assert.equal(C.extractItems(rows, table.headerRow, table.mapping)[0].quantity, 1.234);
  assert.equal(C.extractItems(rows, table.headerRow, table.mapping, undefined, 'comma')[0].quantity, 1234);
  const item = C.extractItems(rows, table.headerRow, table.mapping);
  const result = C.compare(item, item, { ambiguousNumberDocs: ['invoice'] });
  assert.equal(result.issues.filter((issue) => issue.code === 'ambiguous_number').length, 1);
  assert.match(result.issues[0].message, /Numbers like 1\.234 are ambiguous/);
}

// Clearing a failed replacement cannot leave the previous document available to compare.
{
  const state = { invoice: { name: 'old.csv' }, packing: { name: 'packing.csv' } };
  C.clearDocument(state, 'invoice');
  assert.equal(state.invoice, null);
  assert.equal(state.packing.name, 'packing.csv');
}

// The pure export builder returns localized sheet data as strings, including formula-like document text.
{
  const item = { sku: '=1+1', description: 'Formula test', quantity: 1, amount: 1, row: 2 };
  const result = C.compare([item], [item], {
    declaredTotals: { invoice: { amount: 1 }, packing: { amount: 1 } }
  });
  const en = R.buildReportSheets(result, 'en');
  const tr = R.buildReportSheets(result, 'tr');
  assert.deepEqual(en.map((sheet) => sheet.name), ['Issues', 'Lines', 'Totals']);
  assert.deepEqual(tr.map((sheet) => sheet.name), ['Sorunlar', 'Satırlar', 'Toplamlar']);
  assert.deepEqual(en[1].headers, ['Item', 'Field', 'Invoice', 'Packing list', 'Status']);
  assert.ok(en[1].rows.some((row) => row.includes('=1+1')));
  for (const sheet of en) for (const row of sheet.rows) for (const value of row) assert.equal(typeof value, 'string');

  const wb = X.utils.book_new();
  for (const sheet of en) {
    const ws = X.utils.aoa_to_sheet([sheet.headers, ...sheet.rows]);
    ws['!cols'] = sheet.widths.map((wch) => ({ wch }));
    for (const address of Object.keys(ws)) if (!address.startsWith('!')) {
      ws[address].t = 's';
      delete ws[address].f;
    }
    X.utils.book_append_sheet(wb, ws, sheet.name);
  }
  const bytes = await Z.formatReportXlsx(X.write(wb, { type: 'array', bookType: 'xlsx' }));
  const xml = new TextDecoder().decode(bytes);
  assert.match(xml, /<font><b\/><\/font>/);
  assert.match(xml, /<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"\/>/);
  assert.match(xml, /<c r="A1" t="str" s="1">/);
  assert.match(xml, /<v>=1\+1<\/v>/);
  assert.doesNotMatch(xml, /<f>/);
}

// File and parser limits are deterministic and tested at their boundaries.
{
  assert.equal(C.isFileSizeAllowed(C.MAX_FILE_SIZE), true);
  assert.equal(C.isFileSizeAllowed(C.MAX_FILE_SIZE + 1), false);
  assert.equal(C.isPdfPageCountAllowed(50), true);
  assert.equal(C.isPdfPageCountAllowed(51), false);
  assert.equal(C.isPdfPageCountAllowed(0), false);
  assert.equal(globalThis.TradeDocXlsx.isEntrySizeAllowed(globalThis.TradeDocXlsx.MAX_ENTRY_SIZE), true);
  assert.equal(globalThis.TradeDocXlsx.isEntrySizeAllowed(globalThis.TradeDocXlsx.MAX_ENTRY_SIZE + 1), false);
}

// Check the restrictive CSP and absence of inline executable/style content.
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /default-src 'self'/);
  assert.match(html, /script-src 'self'/);
  assert.match(html, /worker-src 'self' blob:/);
  assert.match(html, /style-src 'self'/);
  assert.match(html, /img-src 'self' data:/);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /<script(?:\s[^>]*)?>(?!\s*<\/script>)/i);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  for (const [, src] of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/gi))
    assert.doesNotMatch(src, /^(?:[a-z]+:)?\/\//i, `script is not same-origin: ${src}`);
  for (const [, href] of html.matchAll(/<link\b(?=[^>]*\brel="stylesheet")[^>]*\bhref="([^"]+)"/gi))
    assert.doesNotMatch(href, /^(?:[a-z]+:)?\/\//i, `stylesheet is not same-origin: ${href}`);
}

// Each language has the same UI keys and every new core issue has a Turkish message.
{
  const { LANGS } = globalThis.TradeDocI18n;
  for (const key of Object.keys(LANGS.en.ui)) assert.ok(key in LANGS.tr.ui, `Turkish is missing ${key}`);
  for (const code of ['mixed_unit_price', 'ambiguous_number'])
    assert.equal(typeof LANGS.tr.messages[code], 'function');
}

console.log('v2.2 tests passed');
