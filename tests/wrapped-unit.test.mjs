// A unit that wraps under its number must not cut the item's description in two.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../src/core.js');
const P = require('../src/pdf.js');
require('../src/i18n.js');

const word = (str, x, y) => ({ str, x, y, w: str.length * 5, h: 11 });
const read = (words) => {
  const sheet = P.pagesToRows([words]);
  return C.readDocument(sheet.rows, C.detectTable(sheet.rows), { refs: sheet.refs });
};
const head = [word('No.', 70, 400), word('Description of Goods', 100, 400), word('Quantity', 400, 400), word('Net Weight (kg)', 480, 400)];
const invoice = read([...head,
  word('1', 70, 380), word('Woven cotton fabric, unbleached, 3-thread twill, 200 g', 100, 380), word('10,000 meters', 400, 380), word('7,200.00', 500, 380),
  word('2', 70, 360), word('Plain cotton fabric, bleached, width 165 cm', 100, 360), word('8,000 meters', 400, 360), word('5,700.00', 500, 360)]);
const packing = (firstQty, secondLine) => read([...head,
  word('1', 70, 380), word('Woven cotton fabric, unbleached,', 100, 380), word(firstQty, 400, 380), word('7,200.00', 500, 380),
  word('3-thread twill, 200 g', 100, 367), word('meters', 400, 367),
  word('2', 70, 340), word('Plain cotton fabric, bleached,', 100, 340), word('8,000', 400, 340), word('5,700.00', 500, 340),
  ...secondLine]);
const wrapped = [word('width 165 cm', 100, 327), word('meters', 400, 327)];

{
  const doc = packing('12,000', wrapped);
  assert.deepEqual(doc.items.map((i) => [i.description, i.quantity, i._units.quantity]), [
    ['Woven cotton fabric, unbleached, 3-thread twill, 200 g', 12000, 'M'],
    ['Plain cotton fabric, bleached, width 165 cm', 8000, 'M']
  ]);
  const issues = C.compareDocuments(invoice, doc).issues;
  assert.deepEqual(issues.map((i) => [i.severity, i.code, i.params.field, i.params.a, i.params.b]), [['error', 'num_mismatch', 'quantity', 10000, 12000]]);
}
// Same quantities: no alarm.
assert.deepEqual(C.compareDocuments(invoice, packing('10,000', wrapped)).issues, []);
// The unit alone on the wrapped line, and a real item right below: still two and three items.
assert.equal(packing('10,000', [word('meters', 400, 327)]).items[1]._units.quantity, 'M');
assert.equal(packing('10,000', [word('3', 70, 327), word('Thread', 100, 327), word('500 meters', 400, 327), word('10.00', 500, 327)]).items.length, 3);

// An open "same product?" question says that the quantities differ, and only then.
{
  const T = (name, qty) => { const rows = [['Description', 'Qty'], [name, qty]]; return C.readDocument(rows, C.detectTable(rows)); };
  const ask = (qty) => C.compareDocuments(T('Leather belt brown', 200), T('Belt, genuine leather, brown', qty)).issues[0];
  assert.equal(ask(180).code, 'possible_match');
  assert.deepEqual(ask(180).params.quantity, [200, 180]);
  assert.ok(ask(180).at.some((a) => a.field === 'quantity'));
  assert.equal(ask(200).params.quantity, undefined);
}
console.log('wrapped unit tests passed');
