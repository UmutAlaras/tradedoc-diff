import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../src/core.js');
require('../src/i18n.js');
const M = require('../src/letter.js');

const { LANGS } = globalThis.TradeDocI18n;
const EN = LANGS.en;
const TR = LANGS.tr;

// UI key parity across languages and message coverage.
{
  const enKeys = Object.keys(EN.ui).sort();
  const trKeys = Object.keys(TR.ui).sort();
  assert.deepEqual(trKeys, enKeys);
  for (const key of [
    'same_doc_warning', 'same_doc_title', 'same_doc_hint',
    'confirm_again', 'confirm_again_yes', 'confirm_again_no',
    'mail_conflict', 'mail_use_new', 'mail_keep_mine',
    'show_on_invoice', 'show_on_packing', 'back_to_list',
    'decision_cleared', 'err_pdf_file_protocol'
  ]) {
    assert.equal(typeof EN.ui[key], 'string', `en.ui.${key}`);
    assert.equal(typeof TR.ui[key], 'string', `tr.ui.${key}`);
    assert.ok(EN.ui[key].length > 0);
    assert.ok(TR.ui[key].length > 0);
  }
  assert.match(EN.ui.err_pdf_file_protocol, /file:\/\//);
  assert.match(TR.ui.err_pdf_file_protocol, /file:\/\//);
  for (const code of Object.keys(C.MESSAGES_EN)) {
    assert.equal(typeof TR.messages[code], 'function', `tr.messages.${code}`);
  }
}

// Mixed currency in letter asks about whichever document has mixed currencies.
{
  const packingMixed = C.compare(
    [{ sku: 'A-1', description: 'Valve', quantity: 10 }],
    [{ sku: 'A-1', description: 'Valve', quantity: 10 }],
    { details: { invoice: { currency: 'USD' }, packing: { currency: 'USD', currencies: ['USD', 'EUR'] } } }
  );
  const enPacking = M.write(packingMixed, new Map(), 'en', 'INV-1');
  const trPacking = M.write(packingMixed, new Map(), 'tr', 'INV-1');
  assert.match(enPacking, /currency of the packing list/i);
  assert.doesNotMatch(enPacking, /currency of the invoice/i);
  assert.match(trPacking, /Çeki listesinin para birimini/);
  assert.doesNotMatch(trPacking, /Faturanın para birimini/);

  const invoiceMixed = C.compare(
    [{ sku: 'A-1', description: 'Valve', quantity: 10 }],
    [{ sku: 'A-1', description: 'Valve', quantity: 10 }],
    { details: { invoice: { currency: 'USD', currencies: ['USD', 'EUR'] }, packing: { currency: 'USD' } } }
  );
  assert.match(M.write(invoiceMixed, new Map(), 'en', 'INV-1'), /currency of the invoice/i);
  assert.match(M.write(invoiceMixed, new Map(), 'tr', 'INV-1'), /Faturanın para birimini/);
}

// Supplier e-mail avoids app-internal phrasing such as "first price is used" or "check by hand".
{
  const mixedPrice = C.compare(
    [
      { sku: 'A-1', description: 'Valve', quantity: 5, unit_price: 10, row: 2 },
      { sku: 'A-1', description: 'Valve', quantity: 5, unit_price: 12, row: 3 }
    ],
    [{ sku: 'A-1', description: 'Valve', quantity: 10, row: 2 }]
  );
  const enMail = M.write(mixedPrice, new Map(), 'en', 'INV-1');
  const trMail = M.write(mixedPrice, new Map(), 'tr', 'INV-1');
  assert.doesNotMatch(enMail, /first price is used/i);
  assert.doesNotMatch(trMail, /ilk satırdaki fiyat kullanıldı/i);
  assert.match(enMail, /different unit prices/i);
  assert.match(trMail, /farklı birim fiyatlar/);

  const unitDiff = C.compare(
    [{ sku: 'A-1', description: 'Valve', quantity: 12, _units: { quantity: 'PCS' }, row: 2 }],
    [{ sku: 'A-1', description: 'Valve', quantity: 1, _units: { quantity: 'DOZ' }, row: 2 }]
  );
  assert.doesNotMatch(M.write(unitDiff, new Map(), 'en', 'INV-1'), /check by hand/i);
  assert.doesNotMatch(M.write(unitDiff, new Map(), 'tr', 'INV-1'), /elle kontrol edin/i);
}

// Turkish messages use grammatical locative phrasing.
{
  const msgInv = TR.messages.declared_vs_lines({ doc: 'invoice', field: 'quantity', declared: 100, lines: 90 }, String, TR.fields);
  const msgPack = TR.messages.declared_vs_lines({ doc: 'packing', field: 'cartons', declared: 10, lines: 8 }, String, TR.fields);
  assert.match(msgInv, /^Faturada beyan edilen/);
  assert.match(msgPack, /^Çeki listesinde beyan edilen/);

  const arithLines = TR.messages.amount_arithmetic({ doc: 'invoice', check: 'lines', a: 100, b: 110 }, String);
  const arithTotal = TR.messages.amount_arithmetic({ doc: 'invoice', check: 'invoice', a: 112, b: 114 }, String);
  assert.match(arithLines, /^Faturadaki satır tutarlarının toplamı 100, ancak ara toplam 110 yazıyor\.$/);
  assert.match(arithTotal, /^Faturada ara toplam, navlun ve sigorta toplamı 112, ancak belge toplamı 114 yazıyor\.$/);
}

console.log('ui 3.2 tests passed');
