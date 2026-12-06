import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../src/core.js');

const load = (p) => {
  const rows = C.parseCSV(readFileSync(new URL(p, import.meta.url), 'utf8'));
  const t = C.detectTable(rows);
  return { t, items: C.extractItems(rows, t.headerRow, t.mapping) };
};

// Number parsing
assert.equal(C.parseNumber('1,234.50'), 1234.5);
assert.equal(C.parseNumber('1.234,50'), 1234.5);
assert.equal(C.parseNumber('12,5'), 12.5);
assert.equal(C.parseNumber('1,234'), 1234);
assert.equal(C.parseNumber('12.5 kg'), 12.5);
assert.equal(C.parseNumber('$1,000'), 1000);
assert.equal(C.parseNumber(''), null);

const inv = load('../samples/commercial-invoice.csv');
const pl = load('../samples/packing-list.csv');
assert.equal(inv.t.headerRow, 5);
assert.equal(pl.t.headerRow, 3);
for (const f of ['sku', 'description', 'hs_code', 'quantity', 'unit', 'unit_price', 'amount']) assert.ok(f in inv.t.mapping, 'invoice maps ' + f);
for (const f of ['sku', 'cartons', 'quantity', 'net_weight', 'gross_weight']) assert.ok(f in pl.t.mapping, 'packing maps ' + f);
assert.equal(inv.items.length, 5);
assert.equal(pl.items.length, 5);

const r = C.compare(inv.items, pl.items);
assert.equal(r.key, 'sku');
const msgs = r.issues.map((i) => i.message).join('\n');
console.log(msgs);
assert.match(msgs, /D-400.*invoice.*not on the packing list/);
assert.match(msgs, /E-500.*packing list.*not on the invoice/);
assert.match(msgs, /A-101.*quantity is 400.*380/);
assert.match(msgs, /B-200.*HS code/);
assert.match(msgs, /row 10.*600.*620/);
assert.match(msgs, /net weight \(30\) is higher than gross weight \(28\.5\)/);
assert.equal(r.issues.length, 6);

// Same docs should be clean
const clean = C.compare(inv.items.slice(0, 1), inv.items.slice(0, 1));
assert.equal(clean.issues.length, 0);

// Matching by description when there is no SKU column, and different HS lengths
const a = [{ row: 2, description: 'Steel bolt M8', hs_code: '7318.15', quantity: 1000 }];
const b = [{ row: 2, description: 'steel  bolt m8', hs_code: '7318150000', quantity: 1000 }];
const r2 = C.compare(a, b);
assert.equal(r2.key, 'description');
assert.equal(r2.issues.length, 0);

// Semicolon CSV with decimal commas
const rows = C.parseCSV('Item;Qty;Net weight\nX1;10;2,5\n');
const t = C.detectTable(rows);
const items = C.extractItems(rows, t.headerRow, t.mapping);
assert.equal(items[0].net_weight, 2.5);

const lateHeaderRows = Array.from({ length: 60 }, () => []);
lateHeaderRows.push(['Item No', 'Qty']);
assert.equal(C.detectTable(lateHeaderRows).headerRow, 60);

console.log('\nall tests passed');

// HS codes that Excel turned into numbers
{
  const rows = [['Item', 'HS Code', 'Qty'], ['X', 6109.1, 1], ['Y', 101.21, 2], ['Z', 61091000, 3]];
  const t = C.detectTable(rows);
  const its = C.extractItems(rows, t.headerRow, t.mapping);
  assert.deepEqual(its.map((i) => i.hs_code), ['6109.10', '0101.21', '61091000']);
  console.log('hs number tests passed');
}

// Old .xls files, read through the bundled SheetJS the same way the page does
{
  const X = require('../vendor/sheetjs/xlsx.full.min.js');
  const read = (p) => {
    const wb = X.read(readFileSync(new URL(p, import.meta.url)), { type: 'buffer' });
    const rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '', blankrows: true });
    const t = C.detectTable(rows);
    return C.extractItems(rows, t.headerRow, t.mapping);
  };
  const r = C.compare(read('../samples/commercial-invoice.xls'), read('../samples/packing-list.xls'));
  assert.equal(r.issues.length, 6);
  console.log('xls tests passed');
}

// Every issue code has a text in every language
{
  require('../src/i18n.js');
  const { LANGS } = globalThis.TradeDocI18n;
  const codes = Object.keys(C.MESSAGES_EN);
  for (const [k, L] of Object.entries(LANGS)) {
    if (!L.messages) continue;
    for (const c of codes) assert.equal(typeof L.messages[c], 'function', `${k} is missing ${c}`);
    for (const key of Object.keys(LANGS.en.ui)) assert.ok(key in L.ui, `${k} ui is missing ${key}`);
  }
  console.log('i18n tests passed');
}
