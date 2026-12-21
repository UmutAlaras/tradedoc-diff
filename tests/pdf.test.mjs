// PDF tests. They need PDF.js for Node: run "npm install" once (dev only; the site itself needs no install).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../src/core.js');
const P = require('../src/pdf.js');

let pdfjs;
try { pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); }
catch { console.log('pdf tests skipped: run "npm install" first'); process.exit(0); }

const silence = { verbosity: 0 };
async function readPdf(path) {
  const task = pdfjs.getDocument({ data: new Uint8Array(readFileSync(new URL(path, import.meta.url))), isEvalSupported: false, ...silence });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) pages.push(P.wordsFromTextContent((await (await doc.getPage(i)).getTextContent()).items));
  await task.destroy();
  return P.pagesToRows(pages);
}
async function items(path) {
  const { rows, refs } = await readPdf(path);
  const t = C.detectTable(rows);
  assert.ok(t.headerRow >= 0, 'header found in ' + path);
  return C.extractItems(rows, t.headerRow, t.mapping, refs);
}
const codes = (r) => r.issues.map((i) => i.code).sort().join(',');

// The sample PDFs give the same six findings as the sample spreadsheets.
const inv = await items('../samples/commercial-invoice.pdf');
const pl = await items('../samples/packing-list.pdf');
assert.equal(inv.length, 5);
assert.equal(pl.length, 5);
assert.equal(inv[0].hs_code, '6109.10');
assert.deepEqual(inv[0].row, { page: 1, line: 7 }); // title, 3 info lines, 2-line heading
const fromPdf = C.compare(inv, pl, { weightTolerancePct: 0.5 });
const csv = (p) => { const rows = C.parseCSV(readFileSync(new URL(p, import.meta.url), 'utf8')); const t = C.detectTable(rows); return C.extractItems(rows, t.headerRow, t.mapping); };
const fromCsv = C.compare(csv('../samples/commercial-invoice.csv'), csv('../samples/packing-list.csv'), { weightTolerancePct: 0.5 });
assert.equal(fromPdf.issues.length, 6);
assert.equal(codes(fromPdf), codes(fromCsv));
assert.match(C.MESSAGES_EN.math(fromPdf.issues.find((i) => i.code === 'math').params, String), /^Invoice page 1, line \d+:/);

// A table over two pages: repeated header, company name and "Page 1 of 2" are skipped.
const two = await items('./fixtures/invoice-two-pages.pdf');
assert.deepEqual(two.map((i) => i.sku), ['A-100', 'A-101', 'B-200', 'C-300', 'D-400']);
assert.equal(two[3].row.page, 2);

// Descriptions that wrap onto a second line are joined; notes under the table are not items.
const wrapped = await items('./fixtures/packing-wrapped.pdf');
assert.equal(wrapped.length, 3);
assert.equal(wrapped[0].description, 'Cotton T-shirt men, crew neck, assorted colours');
assert.equal(wrapped[1].gross_weight, 51.2);

// A PDF without text (a scan) is reported, not misread.
await assert.rejects(readPdf('./fixtures/scanned.pdf'), (e) => e.code === 'pdf_no_text');

// Where things are on the page, so that marks land on the right words.
{
  const sheet = await readPdf('../samples/commercial-invoice.pdf');
  const t = C.detectTable(sheet.rows), read = C.readDocument(sheet.rows, t, { refs: sheet.refs });
  assert.equal(sheet.boxes.length, sheet.rows.length);
  assert.equal(sheet.header, t.headerRow);
  const row = t.headerRow + 2; // A-101
  assert.equal(sheet.rows[row][t.mapping.sku], 'A-101');
  const qty = P.cellBox(sheet, row, t.mapping.quantity), hs = P.cellBox(sheet, row, t.mapping.hs_code), line = P.rowBox(sheet, row);
  assert.equal(qty.page, 1);
  assert.ok(hs.x1 < qty.x0, 'the HS code is left of the quantity');
  assert.ok(line.x0 <= hs.x0 && line.x1 >= qty.x1 && line.y0 <= qty.y0 && line.y1 >= qty.y1, 'the row holds its cells');
  assert.ok(P.rowBox(sheet, row + 1).y1 < line.y1, 'the next row is lower');

  // Totals and details point to the cell they were read from, and only to their part of it.
  const total = read.places.totals.quantity, number = read.places.details.invoice_number;
  assert.equal(sheet.rows[total.row][total.col], '1550');
  assert.equal(number.text, 'CI-2026-0412');
  const cell = P.cellBox(sheet, number.row, number.col), value = P.cellBox(sheet, number.row, number.col, number.text);
  assert.ok(value.x0 > cell.x0 && value.x1 <= cell.x1 + 0.01, 'only the number, not its label');

  // An empty cell gets the place under its heading.
  const empty = { ...sheet, boxes: sheet.boxes.map((b) => ({ ...b, cells: b.cells.slice() })) };
  empty.boxes[row].cells[t.mapping.hs_code] = null;
  const under = P.cellBox(empty, row, t.mapping.hs_code);
  assert.equal(under.x0, sheet.columns[t.mapping.hs_code].x0);
  assert.equal(under.y0, line.y0);
}

// A description on two lines is one place; the second page keeps its own number.
{
  const sheet = await readPdf('./fixtures/packing-wrapped.pdf'), t = C.detectTable(sheet.rows);
  const text = P.cellBox(sheet, t.headerRow + 1, t.mapping.description), qty = P.cellBox(sheet, t.headerRow + 1, t.mapping.quantity);
  assert.ok(text.y1 - text.y0 > (qty.y1 - qty.y0) * 1.8);
  const pages = await readPdf('./fixtures/invoice-two-pages.pdf'), i = pages.rows.findIndex((r) => r.includes('C-300'));
  assert.equal(P.rowBox(pages, i).page, 2);
}

// PDF coordinates grow upwards, the screen downwards. Turned pages work too.
{
  const near = (a, b) => Object.keys(b).forEach((k) => assert.ok(Math.abs(a[k] - b[k]) < 1e-9, k + ': ' + a[k]));
  near(P.toPage({ x0: 20, x1: 60, y0: 180, y1: 190 }, { width: 100, height: 200, transform: [1, 0, 0, -1, 0, 200] }), { left: 20, top: 5, width: 40, height: 5 });
  near(P.toPage({ x0: 20, x1: 60, y0: 180, y1: 190 }, { width: 200, height: 100, transform: [0, 1, 1, 0, 0, 0] }), { left: 90, top: 20, width: 5, height: 40 });
}

console.log('pdf tests passed');
