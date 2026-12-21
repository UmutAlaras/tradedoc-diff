import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../src/core.js');
require('../src/i18n.js');
const R = require('../src/report.js');
const TR = globalThis.TradeDocI18n.LANGS.tr;
const EN = globalThis.TradeDocI18n.LANGS.en;

const read = (rows, options) => C.readDocument(rows, C.detectTable(rows), options);
const csv = (text) => C.parseCSV(text.trim());
const check = (invoice, packing, opts) => C.compareDocuments(read(invoice), read(packing), opts);
const codes = (r) => r.issues.map((i) => i.code);
const notes = (r) => r.notices.map((n) => [n.code, n.params.field, n.params.doc].filter(Boolean).join(':'));

// ---------- 1. similar descriptions without item numbers ----------
const T = (...lines) => [['Description', 'Qty'], ...lines];
{
  // Word order, plural and punctuation: certain, so matched without a question and without a warning.
  const r = check(T(['Cotton T-shirt white', 100], ['Denim jacket blue', 50], ["Men's wool socks", 20]),
    T(['T-shirt cotton white', 100], ['Denim jacket (blue)', 50], ['Socks, wool, men', 20]));
  assert.equal(r.key, 'description');
  assert.deepEqual(codes(r), []);
  assert.equal(r.pairs.length, 3);

  // A matched pair is still compared.
  assert.deepEqual(codes(check(T(['Cotton T-shirt white', 100]), T(['T-shirt cotton white', 90]))), ['num_mismatch']);
}
{
  // Word order that carries meaning, and swapped measures, are not the same product.
  assert.notEqual(C.descriptionKey('Adapter USB to HDMI'), C.descriptionKey('Adapter HDMI to USB'));
  assert.notEqual(C.descriptionKey('Mat 2 x 3 m, set of 5'), C.descriptionKey('Mat 5 x 3 m, set of 2'));
  assert.notEqual(C.descriptionKey('Lens +2.00'), C.descriptionKey('Lens -2.00'));
  assert.notEqual(C.descriptionKey('Bolt 1.5 mm'), C.descriptionKey('Bolt 15 mm'));
  assert.equal(C.descriptionKey('Bath towel 70x140 cm'), C.descriptionKey('Towel, bath, 70 x 140cm'));
  assert.equal(C.descriptionKey('Çorap, yün'), C.descriptionKey('Yün çorap'));
  // Chinese and Cyrillic names are names too (they used to be dropped, so lines were paired by order).
  assert.equal(check([['品名', '数量'], ['棉T恤', 5], ['皮带', 3]], [['品名', '数量'], ['皮带', 3], ['棉T恤', 5]]).key, 'description');
  assert.deepEqual(codes(check([['品名', '数量'], ['棉T恤', 5], ['皮带', 3]], [['品名', '数量'], ['皮带', 3], ['棉T恤', 5]])), []);
}
{
  // Not certain: ask. Nothing is matched and nothing is called missing until the user answers.
  const invoice = T(['Leather belt brown', 200], ['Canvas bag', 10]), packing = T(['Belt, genuine leather, brown', 180], ['Canvas bag', 10]);
  const asked = check(invoice, packing);
  assert.deepEqual(codes(asked), ['possible_match']);
  assert.equal(asked.issues[0].message, '"Leather belt brown" on the invoice (row 2) and "Belt, genuine leather, brown" on the packing list (row 2) may be the same product.');
  assert.equal(C.summaryState(asked).state, 'issues');
  const id = asked.pairs.find((p) => p.suggested).suggested;

  const yes = check(invoice, packing, { sameItems: { [id]: true } });
  assert.deepEqual(codes(yes), ['num_mismatch']);
  assert.deepEqual([yes.issues[0].params.a, yes.issues[0].params.b], [200, 180]);
  assert.deepEqual(yes.answered.map((a) => [a.id, a.same]), [[id, true]]);

  const no = check(invoice, packing, { sameItems: { [id]: false } });
  assert.deepEqual(codes(no).sort(), ['missing_on_invoice', 'missing_on_packing']);
  assert.deepEqual(no.answered.map((a) => a.same), [false]);

  // The report does not call an open question a match or a missing item.
  const lines = R.buildReportSheets(asked, 'en')[1].rows.filter((row) => row[0].includes(' / '));
  assert.ok(lines.length && lines.every((row) => row[4] === 'Not checked'));
}
{
  // Different colour, size or gender is a different product: no question, both are missing.
  for (const [a, b] of [['Cotton T-shirt white', 'Cotton T-shirt blue'], ['Bath towel 70x140 cm', 'Bath towel 50x90 cm'], ['Shoes men', 'Shoes women'], ['Bolt M8', 'Bolt M10']])
    assert.deepEqual(codes(check(T([a, 5]), T([b, 5]))).sort(), ['missing_on_invoice', 'missing_on_packing'], `${a} / ${b}`);
  // A typing mistake is a question.
  assert.deepEqual(codes(check(T(['Stainless valve', 5]), T(['Stainles valve', 5]))), ['possible_match']);
}
{
  // Same item number, same words in another order: no warning. Different words: warning.
  const S = (sku, d) => [['Item No', 'Description', 'Qty'], [sku, d, 5]];
  assert.deepEqual(codes(check(S('A-1', 'Cotton T-shirt, men'), S('A-1', "Men's cotton T-shirt"))), []);
  assert.deepEqual(codes(check(S('A-1', 'Cotton T-shirt, men'), S('A-1', 'Wool scarf'))), ['text_mismatch']);
}

// ---------- 2. headings in other languages ----------
{
  const fields = (header) => Object.keys(C.mapColumns(header)).sort().join(',');
  const goods = 'amount,description,quantity,sku,unit_price';
  assert.equal(fields(['Artikelnummer', 'Bezeichnung', 'Menge', 'Einzelpreis', 'Gesamtpreis']), goods);
  assert.equal(fields(['Código', 'Descripción', 'Cantidad', 'Precio unitario', 'Importe']), goods);
  assert.equal(fields(['Référence', 'Désignation', 'Quantité', 'Prix unitaire', 'Montant HT']), goods);
  assert.equal(fields(['货号', '品名', '数量', '单价', '金额']), goods);
  assert.equal(fields(['品名', '数量', '单价', '金额']), 'amount,description,quantity,unit_price');
  assert.equal(fields(['Ürün Kodu', 'Açıklama', 'Miktar', 'Birim Fiyat', 'Tutar']), goods);
  const packing = 'carton_no,cartons,description,gross_weight,net_weight,quantity';
  assert.equal(fields(['Karton-Nr.', 'Warenbezeichnung', 'Anzahl Kartons', 'Menge (Stk)', 'Nettogewicht (kg)', 'Bruttogewicht (kg)']), packing);
  assert.equal(fields(['Nº de caja', 'Mercancía', 'Bultos', 'Cantidad', 'Peso neto (kg)', 'Peso bruto (kg)']), packing);
  assert.equal(fields(['N° colis', 'Marchandise', 'Nombre de colis', 'Quantité', 'Poids net', 'Poids brut']), packing);
  assert.equal(fields(['箱号', '商品名称', '箱数', '数量（件）', '净重(KG)', '毛重(KG)']), packing);
  for (const [heading, field] of [['Zolltarifnummer', 'hs_code'], ['Partida arancelaria', 'hs_code'], ['Code SH', 'hs_code'], ['HS编码', 'hs_code'], ['商品编码', 'hs_code'],
    ['Ursprungsland', 'origin'], ['País de origen', 'origin'], ["Pays d'origine", 'origin'], ['原产国', 'origin'], ['Einheit', 'unit'], ['单位', 'unit'], ['No. of cartons', 'cartons'], ['Carton No.', 'carton_no'], ['总净重', 'net_weight']])
    assert.equal(C.headerScore(heading) && C.headerScore(heading).field, field, heading);
  assert.equal(C.headerScore('Importer'), null); // not "importe"
}
{
  // A German invoice against a Chinese packing list: totals, units, countries and references are read too.
  const german = [
    ['RECHNUNG'], ['Rechnungsnummer:', 'RE-77'], ['Käufer:', 'Nordhaus Handels GmbH, Hamburg'], ['Lieferbedingung:', 'FOB Shanghai'], ['Währung:', 'EUR'],
    ['Artikelnummer', 'Bezeichnung', 'Menge', 'Einheit', 'Einzelpreis', 'Gesamtpreis', 'Ursprungsland'],
    ['A-1', 'Hemd', '1.000', 'Stück', '2,50', '2.500,00', 'China'], ['A-2', 'Hose', '500', 'Stück', '4,00', '2.000,00', 'China'],
    ['Fracht', '', '', '', '', '100,00', ''], ['Gesamt', '', '1.500', '', '', '4.600,00', '']];
  const chinese = [
    ['装箱单'], ['发票号：RE-77'], ['收货人：', 'NORDHAUS HANDELS GMBH'],
    ['货号', '数量', '单位', '箱数', '净重', '毛重', '原产国'],
    ['A-1', 1000, '件', 10, 200, 220, '中国'], ['A-2', 500, '件', 5, 150, 160, '中国'], ['合计', 1500, '', 15, 350, 380, '']];
  const a = read(german), b = read(chinese);
  assert.deepEqual(a.items.map((i) => [i.sku, i.quantity, i.amount]), [['A-1', 1000, 2500], ['A-2', 500, 2000], ['Fracht', null, 100]]);
  assert.equal(b.items.length, 2);
  assert.equal(a.declared.quantity, 1500);
  assert.equal(b.declared.gross_weight, 380);
  assert.equal(b.references.invoice_number, 'RE-77');
  const r = C.compareDocuments(a, b);
  assert.deepEqual(r.issues.map((i) => i.message), []);
  assert.ok(r.notices.some((n) => n.code === 'charge_line'));
}
{
  // CSV files that are not UTF-8 (as Excel saves them).
  assert.equal(C.decodeText(Uint8Array.from([0x53, 0x74, 0xfc, 0x63, 0x6b])), 'Stück');
  assert.equal(C.decodeText(Uint8Array.from([0xca, 0xfd, 0xc1, 0xbf])), '数量'); // GB18030
  assert.equal(C.decodeText(new TextEncoder().encode('Menge für 品名')), 'Menge für 品名');
}

// ---------- 3. carton numbers ----------
const cartons = (header, ...lines) => [['Item No', 'Qty', header], ...lines.map((c, i) => ['P-' + (i + 1), 10, c])];
const packed = (rows) => check([['Item No', 'Qty'], ...rows.slice(1).map((r) => [r[0], r[1]])], rows);
{
  const overlap = packed(cartons('Carton No', '1-5', '5-8'));
  assert.deepEqual(codes(overlap), ['carton_overlap']);
  assert.equal(overlap.issues[0].message, 'Carton 5 is listed twice on the packing list: for "P-1" (1-5) and for "P-2" (5-8).');
  assert.deepEqual(overlap.issues[0].at, [{ doc: 'packing', line: 0, field: 'carton_no' }, { doc: 'packing', line: 1, field: 'carton_no' }]);

  const gap = packed(cartons('Carton No', '1-5', '8-10'));
  assert.deepEqual(codes(gap), ['carton_gap']);
  assert.equal(gap.issues[0].params.cartons, '6-7');
  assert.match(TR.messages.carton_gap(gap.issues[0].params), /6-7 numaralı koli yok/);

  assert.deepEqual(codes(packed(cartons('Carton No', '1-5', '6-8', '9'))), []);
  assert.deepEqual(codes(packed(cartons('Carton No', '6-8', '9', '1–5'))), [], 'order on the page does not matter');
  assert.deepEqual(codes(packed(cartons('C/No.', 'C/NO. 1 - 5', 'C/NO. 6-8, 9'))), []);
  assert.deepEqual(codes(packed(cartons('Carton No', '1-10', '3'))), ['carton_overlap']);
}
{
  // Ranges in the count column are carton numbers, and give the count.
  const r = packed(cartons('Cartons', '1-5', '5-8', '9'));
  assert.deepEqual(codes(r), ['carton_overlap']);
  assert.equal(r.totals.cartons.packing, 9);
  // Plain counts are never read as carton numbers.
  assert.deepEqual(codes(packed(cartons('Cartons', '5', '5', '9'))), []);
  assert.equal(packed(cartons('Cartons', '5', '5', '9')).totals.cartons.packing, 19);
}
{
  // The same cartons on two lines are mixed cartons, not a mistake. They are counted once.
  const mixed = packed(cartons('Carton No', '1-4', '5', '5', '6'));
  assert.deepEqual(codes(mixed), []);
  assert.ok(notes(mixed).includes('carton_shared:packing'));
  assert.equal(mixed.totals.cartons.packing, 6);

  // Excel turned "1-5" into a date; numbers that cannot be read are said, not guessed.
  const date = packed(cartons('Carton No', 46027, '6-8', '9-12'));
  assert.deepEqual(codes(date), []);
  assert.ok(notes(date).includes('carton_unreadable:packing'));
  assert.ok(notes(packed(cartons('Carton No', '1-5', 'see mark', '9'))).includes('carton_not_sequential:packing'));
  assert.equal(C.parseCartonNumbers('8-5'), null);
}

// ---------- 4. buyer, delivery term, currency ----------
const invoiceTop = (...top) => [...top, ['Item No', 'Qty', 'Unit Price', 'Amount'], ['A', 1, 2, 2]];
const packingTop = (...top) => [...top, ['Item No', 'Qty', 'Net Weight', 'Gross Weight', 'Cartons'], ['A', 1, 2, 3, 1]];
{
  const r = check(
    invoiceTop(['Invoice No: X-1'], ['Buyer:', 'Holmvik Trading B.V., Rotterdam'], ['Incoterms:', 'FOB Mersin (Incoterms 2020)'], ['Currency:', 'USD']),
    packingTop(['Invoice No: X-1'], ['Buyer:', 'Nordhaus Handels GmbH'], ['Delivery terms', 'CIF Hamburg'], ['Currency', 'EUR']));
  assert.deepEqual(r.issues.map((i) => [i.code, i.params.field, i.params.a, i.params.b]), [
    ['detail_mismatch', 'delivery_term', 'FOB Mersin', 'CIF Hamburg'],
    ['detail_mismatch', 'currency', 'USD', 'EUR'],
    ['detail_mismatch', 'buyer', 'Holmvik Trading B.V., Rotterdam', 'Nordhaus Handels GmbH']
  ]);
  assert.equal(notes(r).some((n) => n.startsWith('detail_not_found')), false);
}
{
  // Written differently, still the same.
  const same = check(
    invoiceTop(['Invoice No: X-1'], ['Sold to: HOLMVIK TRADING B.V., Rotterdam, Netherlands'], ['FOB Port of Mersin, Turkey'], ['Currency: US$']),
    packingTop(['Invoice No: X-1'], ['Buyer', 'Holmvik Trading BV'], ['Terms of delivery: FOB Mersin'], ['Currency: USD']));
  assert.deepEqual(same.issues.map((i) => i.message), []);
}
{
  // Not in the document: said as "not checked", never as an error.
  const r = check(invoiceTop(['Invoice No: X-1'], ['Buyer: Holmvik Trading B.V.']), packingTop(['Invoice No: X-1']));
  assert.deepEqual(codes(r), []);
  assert.deepEqual(notes(r).filter((n) => n.startsWith('detail')), ['detail_not_found:buyer:packing', 'detail_not_found:delivery_term:either', 'detail_not_found:currency:either']);
  assert.equal(C.summaryState(r).state, 'incomplete');
  // The invoice number is announced the same way.
  assert.ok(notes(check(invoiceTop(), packingTop(['Invoice No.', 'X-1']))).includes('detail_not_found:invoice_number:invoice'));
}
{
  // Buyer on one side and consignee on the other may be two companies.
  const r = check(invoiceTop(['Buyer: Holmvik Trading B.V.']), packingTop(['Consignee: Rotterdam Warehouse BV']));
  assert.deepEqual(codes(r), []);
  assert.ok(notes(r).includes('party_roles_differ'));
  assert.equal(C.sameParty('Shenzhen Foo Co., Ltd., China', 'SHENZHEN FOO CO LTD'), true);
  assert.equal(C.sameParty('Nordhaus Handels GmbH Hamburg', 'Nordhaus Handels GmbH'), true);
  assert.equal(C.sameParty('ABC Trading GmbH', 'ABC Textiles GmbH'), false);
}
{
  // Currency from headings and cells; several "label: value" pairs in one PDF cell; two terms leave it open.
  assert.equal(read([['Item No', 'Qty', 'Unit Price (EUR)'], ['A', 1, 2]]).details.currency, 'EUR');
  assert.equal(read([['Item No', 'Qty', 'Amount'], ['A', 1, '$2.00']]).details.currency, '$');
  const pdf = read([['Invoice No: LV-1 Date: 2026-11-18'], ['Terms of delivery: FOB Izmir (Incoterms 2020) Currency: EUR'], ['Item No', 'Qty'], ['A', 1]]);
  assert.equal(pdf.references.invoice_number, 'LV-1');
  assert.equal(pdf.details.delivery_term.text, 'FOB Izmir');
  assert.equal(pdf.details.currency, 'EUR');
  assert.equal(read([['Item No', 'Qty'], ['A', 1], ['TOTAL', 1], ['FOB value 10'], ['CIF value 12']]).details.delivery_term, undefined);
  const two = check([['Currency: EUR'], ['Item No', 'Qty', 'Amount (USD)'], ['A', 1, 2]], packingTop());
  assert.deepEqual(codes(two), ['mixed_currency']);
}

// ---------- 5. the total quantity explained ----------
{
  const inv = [['Item No', 'Qty'], ['A-100', 500], ['A-101', 400], ['D-400', 200]];
  const pl = [['Item No', 'Qty'], ['A-100', 500], ['A-101', 380]];
  const { explanation } = check(inv, pl);
  assert.equal(explanation.diff, 220);
  assert.deepEqual(explanation.parts, [{ label: 'D-400', diff: 200, missing: 'packing' }, { label: 'A-101', diff: 20, missing: null }]);
  const num = (n) => C.fmt(n, 'en-US');
  assert.equal(EN.ui.explain(explanation, num), 'Total quantity differs by 220 (invoice 1,100, packing list 880): D-400:\u00a0200 (not on the packing list), A-101:\u00a020.');
  assert.equal(TR.ui.explain(explanation, num), 'Toplam miktar farkı 220 (fatura 1,100, çeki listesi 880): D-400:\u00a0200 (çeki listesinde yok), A-101:\u00a020.');

  // Items pulling both ways get signs; the parts add up to the difference.
  const both = check(inv, [...pl, ['E-500', 100]]).explanation;
  assert.equal(both.parts.reduce((s, p) => s + p.diff, 0), both.diff);
  assert.match(EN.ui.explain(both, num), /D-400:\s\+200 .*E-500:\s−100 .*A-101:\s\+20/);
  assert.equal(check(inv, inv).explanation, null);
  assert.ok(R.buildReportSheets(check(inv, pl), 'tr')[2].rows.some((row) => row[0] === 'Miktar farkı'));
  // Pieces and sets cannot be added up.
  assert.equal(check([['Item No', 'Qty', 'Unit'], ['A', 5, 'PCS'], ['B', 5, 'SET']], [['Item No', 'Qty', 'Unit'], ['A', 4, 'PCS'], ['B', 5, 'SET']]).explanation, null);
}

// ---------- shared rules ----------
{
  // Every issue says where it is, so the page can mark it.
  const load = (path) => csv(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const r = check(load('../samples/commercial-invoice.csv'), load('../samples/packing-list.csv'));
  assert.equal(r.issues.length, 6);
  for (const issue of r.issues) assert.ok(issue.at.length, issue.code);
  // One version number.
  assert.equal(C.VERSION, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
}

console.log('v3 tests passed');
