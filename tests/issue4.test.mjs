// Issue #4: warn when the invoice and packing list are in the wrong boxes.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../src/words.js');
const C = require('../src/core.js');
require('../src/i18n.js');

function doc(rows) {
  const t = C.detectTable(rows);
  return { rows, headerRow: t.headerRow };
}

const TABLE = [
  ['Item No', 'Description', 'Qty', 'Cartons'],
  ['A-1', 'Valve', 10, 2]
];

// 1. Must be found: Packing List in invoice box and Commercial Invoice in packing box (all languages).
const pairs = [
  ['COMMERCIAL INVOICE', 'PACKING LIST'],
  ['Handelsrechnung', 'Packliste'],
  ['Factura Comercial', 'Lista de Empaque'],
  ['Facture Commerciale', 'Liste de Colisage'],
  ['TİCARİ FATURA', 'ÇEKİ LİSTESİ'],
  ['商业发票', '装箱单']
];

for (const [invTitle, plTitle] of pairs) {
  const inv = doc([[invTitle], ['Invoice No: INV-1'], ...TABLE]);
  const pl = doc([[plTitle], ['Invoice No: INV-1'], ...TABLE]);
  assert.equal(C.detectDocumentType(inv.rows, inv.headerRow), 'invoice', `should detect invoice: ${invTitle}`);
  assert.equal(C.detectDocumentType(pl.rows, pl.headerRow), 'packing', `should detect packing: ${plTitle}`);
  assert.equal(C.areDocumentsSwapped(pl, inv), true, `swapped pair should warn: ${plTitle} / ${invTitle}`);
  assert.equal(C.areDocumentsSwapped(inv, pl), false, `normal pair must not warn: ${invTitle} / ${plTitle}`);
}

// 2. Must not raise an alarm: only one document loaded.
{
  const pl = doc([['PACKING LIST'], ...TABLE]);
  assert.equal(C.areDocumentsSwapped(pl, null), false);
  assert.equal(C.areDocumentsSwapped(null, doc([['COMMERCIAL INVOICE'], ...TABLE])), false);
}

// 3. Must not raise an alarm: titles are missing.
{
  const a = doc([['Invoice No: INV-1'], ...TABLE]);
  const b = doc([['Invoice No: INV-1'], ...TABLE]);
  assert.equal(C.detectDocumentType(a.rows, a.headerRow), null);
  assert.equal(C.areDocumentsSwapped(a, b), false);
}

// 4. Must not raise an alarm: one file has both titles (combined invoice & packing list).
{
  const combined = doc([['COMMERCIAL INVOICE & PACKING LIST'], ...TABLE]);
  const inv = doc([['COMMERCIAL INVOICE'], ...TABLE]);
  const pl = doc([['PACKING LIST'], ...TABLE]);
  assert.equal(C.detectDocumentType(combined.rows, combined.headerRow), 'both');
  assert.equal(C.areDocumentsSwapped(combined, inv), false);
  assert.equal(C.areDocumentsSwapped(pl, combined), false);
}

// 5. Must not mistake "Commercial Invoice No: 123" on a packing list for an invoice title.
{
  const plWithRef = doc([['PACKING LIST'], ['Commercial Invoice No: INV-99'], ...TABLE]);
  const inv = doc([['COMMERCIAL INVOICE'], ...TABLE]);
  assert.equal(C.detectDocumentType(plWithRef.rows, plWithRef.headerRow), 'packing');
  assert.equal(C.areDocumentsSwapped(inv, plWithRef), false);
  assert.equal(C.areDocumentsSwapped(plWithRef, inv), true);
}

// 6. Both EN and TR interface texts exist.
assert.ok(globalThis.TradeDocI18n.LANGS.en.ui.swapped_warning);
assert.ok(globalThis.TradeDocI18n.LANGS.en.ui.swap_docs);
assert.ok(globalThis.TradeDocI18n.LANGS.tr.ui.swapped_warning);
assert.ok(globalThis.TradeDocI18n.LANGS.tr.ui.swap_docs);

console.log('issue #4 tests passed');
