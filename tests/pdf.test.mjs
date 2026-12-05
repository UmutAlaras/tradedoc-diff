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

console.log('pdf tests passed');
