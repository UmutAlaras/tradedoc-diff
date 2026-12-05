// Builds samples/*.pdf from the sample CSV files, plus test PDFs in tests/fixtures/.
// Run: node tools/build-sample-pdfs.mjs
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tablePdf, emptyPdf } from './make-pdf.mjs';
const C = createRequire(import.meta.url)('../src/core.js');
const here = (p) => new URL('../' + p, import.meta.url);

function fromCsv(csv, pdfFile, extra = {}) {
  const rows = C.parseCSV(readFileSync(here(csv), 'utf8')).filter((r) => r.some((c) => String(c).trim() !== ''));
  const { headerRow } = C.detectTable(rows);
  const head = rows[headerRow];
  const body = rows.slice(headerRow + 1);
  const numeric = head.map((_, i) => body.every((r) => r[i] === '' || C.parseNumber(r[i]) != null) && !/hs|code|item|part/i.test(head[i]));
  const wide = head.map((h) => (/desc/i.test(h) ? 3 : 1.25));
  const total = wide.reduce((a, b) => a + b, 0);
  const columns = head.map((h, i) => ({ head: h, w: 523 * wide[i] / total, align: numeric[i] ? 'right' : 'left' }));
  const data = body.map((r) => { const o = r.slice(); if (/^total/i.test(r[0])) o.bold = true; return o; });
  tablePdf(here(pdfFile), { title: rows[0][0], before: rows.slice(1, headerRow).map((r) => r.filter(Boolean).join('  ')), columns, rows: data, ...extra });
}

fromCsv('samples/commercial-invoice.csv', 'samples/commercial-invoice.pdf');
fromCsv('samples/packing-list.csv', 'samples/packing-list.pdf');

// Test fixtures: long descriptions that wrap onto a second line, and a table split over two pages.
mkdirSync(here('tests/fixtures'), { recursive: true });
fromCsv('samples/commercial-invoice.csv', 'tests/fixtures/invoice-two-pages.pdf', { rowsPerPage: 3, company: 'Example Textiles Ltd.' });
tablePdf(here('tests/fixtures/packing-wrapped.pdf'), {
  title: 'PACKING LIST', before: ['Ref. invoice: CI-2026-0412'],
  columns: [{ head: 'Item No', w: 60 }, { head: 'Description', w: 150 }, { head: 'Cartons', w: 60, align: 'right' }, { head: 'Qty', w: 60, align: 'right' }, { head: 'Net Weight (kg)', w: 95, align: 'right' }, { head: 'Gross Weight (kg)', w: 98, align: 'right' }],
  wrap: { 1: 24 },
  rows: [
    ['A-100', 'Cotton T-shirt men, crew neck, assorted colours', 10, 500, 60, 64],
    ['A-101', 'Cotton T-shirt women, v-neck, assorted colours', 8, 400, 48, 51.2],
    ['B-200', 'Denim jeans', 15, 300, 165, 172],
  ],
  after: ['Country of origin: Turkey', 'Marks: SAMPLE / HAMBURG'],
});
emptyPdf(here('tests/fixtures/scanned.pdf'));
console.log('PDFs written');
