import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../src/core.js');
require('../src/i18n.js');
const EN = globalThis.TradeDocI18n.LANGS.en;
const TR = globalThis.TradeDocI18n.LANGS.tr;

const read = (rows, options) => C.readDocument(rows, C.detectTable(rows), options);
const check = (invoice, packing, opts) => C.compareDocuments(read(invoice), read(packing), opts);

const META = [
  ['Invoice No:', 'INV-200'],
  ['Buyer:', 'Holmvik Trading B.V.'],
  ['Incoterms:', 'FOB Mersin'],
  ['Currency:', 'USD']
];

// 1. Symmetric total comparison when only one document has line values and the other has declared totals.
{
  const invLineOnly = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22]
  ];
  const plDeclaredDiff = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty'],
    ['A-1', 'Valve', '8481.30', 10],
    ['Total Packages: 5'],
    ['Total Net Weight: 25 kg'],
    ['Total Gross Weight: 28 kg']
  ];
  const diff = check(invLineOnly, plDeclaredDiff);
  assert.deepEqual(
    diff.issues.filter((i) => i.code === 'declared_total_mismatch').map((i) => [i.params.field, i.params.a, i.params.b]),
    [['cartons', 2, 5], ['net_weight', 20, 25], ['gross_weight', 22, 28]]
  );
  assert.equal(C.summaryState(diff).state, 'issues');

  // Matching symmetric totals stay clean.
  const plDeclaredSame = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty'],
    ['A-1', 'Valve', '8481.30', 10],
    ['Total Packages: 2'],
    ['Total Net Weight: 20 kg'],
    ['Total Gross Weight: 22 kg']
  ];
  const same = check(invLineOnly, plDeclaredSame);
  assert.deepEqual(same.issues, []);
  assert.equal(C.summaryState(same).state, 'clean');

  // When both sides have line values, no duplicate declared_total_mismatch is added.
  const plLineDiff = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 5, 20, 22]
  ];
  const bothLines = check(invLineOnly, plLineDiff);
  assert.deepEqual(bothLines.issues.map((i) => i.code), ['num_mismatch']);
}

// 2. Column header units populate _units when cells and unit column omit them.
{
  const invHeaderUnits = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty (DOZ)', 'Cartons', 'Net Weight (kg)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22]
  ];
  const plHeaderUnits = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty (PCS)', 'Cartons', 'Net Weight (lbs)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22]
  ];
  const diff = check(invHeaderUnits, plHeaderUnits);
  assert.deepEqual(
    diff.issues.map((i) => [i.code, i.params.aUnit, i.params.bUnit]),
    [['units_differ', 'DOZ', 'PCS'], ['units_differ', 'KG', 'LBS']]
  );

  // KGS and kg match, and non-unit parentheses like (USD) are ignored.
  const invKgs = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty (PCS)', 'Cartons', 'Net Weight (KGS)', 'Gross Weight (KGS)', 'Amount (USD)'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22, 100]
  ];
  const plKg = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty (PCS)', 'Cartons', 'Net Weight (kg)', 'Gross Weight (kg)'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22]
  ];
  assert.deepEqual(check(invKgs, plKg).issues, []);

  const nonUnit = read([['Item No', 'Qty (USD)', 'Unit Price (USD)'], ['A-1', 10, 5]]);
  assert.equal(nonUnit.items[0]._units.quantity, '');

  // Cell unit and unit column take precedence over the header unit.
  const override = read([['Item No', 'Qty (PCS)', 'Unit'], ['A-1', 10, 'DOZ'], ['A-2', '5 SETS', '']]);
  assert.equal(override.items[0]._units.quantity, 'DOZ');
  assert.equal(override.items[1]._units.quantity, 'SETS');
}

// 3. Comma decimal parsing and ambiguous comma-thousands warning only on weight and unit price.
{
  assert.equal(C.parseNumber('0,850', 'comma'), 0.85);
  assert.equal(C.parseNumber('0,850'), 0.85);
  assert.equal(C.parseNumber('0,850', 'dot'), 0.85);
  assert.equal(C.parseNumber('1,250', 'comma'), 1.25);
  assert.equal(C.parseNumber('1,234,567', 'comma'), 1234567);
  assert.equal(C.parseNumber('1,250'), 1250);
  assert.equal(C.parseNumber('1,250', 'dot'), 1250);

  // Ambiguous single comma with 3 digits in weight or unit price triggers ambiguous_number.
  const ambWeight = [['Item No', 'Description', 'Qty', 'Net Weight'], ['A-1', 'Valve', '10', '1,250']];
  const ambPrice = [['Item No', 'Description', 'Qty', 'Unit Price'], ['A-1', 'Valve', '10', '1,250']];
  assert.equal(read(ambWeight).ambiguous, true);
  assert.equal(read(ambWeight).items[0].net_weight, 1250);
  assert.equal(read(ambPrice).ambiguous, true);
  assert.ok(check(ambWeight, ambWeight).issues.some((i) => i.code === 'ambiguous_number'));

  // No false alarm in quantity or amount columns, or when another number sets the decimal style.
  const qtyAmount = [['Item No', 'Description', 'Qty', 'Amount'], ['A-1', 'Valve', '1,250', '2,500']];
  assert.equal(read(qtyAmount).ambiguous, false);
  assert.equal(check(qtyAmount, qtyAmount).issues.some((i) => i.code === 'ambiguous_number'), false);

  const dotClue = [['Item No', 'Description', 'Qty', 'Net Weight', 'Amount'], ['A-1', 'Valve', '10', '1,250', '12.50']];
  assert.equal(read(dotClue).ambiguous, false);
  assert.equal(read(dotClue).items[0].net_weight, 1250);

  const zeroCommaClue = [['Item No', 'Description', 'Net Weight'], ['A-1', 'Valve', '0,850'], ['A-2', 'Bolt', '1,250']];
  assert.equal(read(zeroCommaClue).ambiguous, false);
  assert.deepEqual(read(zeroCommaClue).items.map((i) => i.net_weight), [0.85, 1.25]);
}

// 4. Digits inside units and parenthesized negative numbers.
{
  assert.equal(C.parseNumber('50 m2'), 50);
  assert.equal(C.parseNumber('12.5 m3'), 12.5);
  assert.equal(C.parseNumber('(150.00)'), -150);
  assert.equal(C.parseNumber('($1,250.50)'), -1250.5);

  // Non-false-alarm: normal numbers, Swiss/French separators, trailing notes and zero stay valid.
  assert.equal(C.parseNumber('1 234'), 1234);
  assert.equal(C.parseNumber("1'234.50"), 1234.5);
  assert.equal(C.parseNumber('1\u2019234.50'), 1234.5);
  assert.equal(C.parseNumber('1\u202f234,50'), 1234.5);
  assert.equal(C.parseNumber('1\u2009234,50'), 1234.5);
  assert.equal(C.parseNumber("1'234 m2"), 1234);
  assert.equal(C.parseNumber("10' 5"), 10);
  assert.equal(C.parseNumber('150.00 (est)'), 150);
  assert.equal(Object.is(C.parseNumber('(0.00)'), 0), true);
}

// 5. Repeated item lines with different units must not be summed or produce wrong quantity explanations.
{
  const invMixed = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Unit', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Fastener', '7318.15', 10, 'PCS', 1, 5, 6],
    ['A-1', 'Fastener', '7318.15', 1, 'DOZ', 1, 5, 6]
  ];
  const plSingle = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Unit', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Fastener', '7318.15', 22, 'PCS', 2, 10, 12]
  ];
  const r = check(invMixed, plSingle);
  assert.deepEqual(r.issues.map((i) => i.code), ['units_differ']);
  assert.equal(r.pairs[0].invoice.quantity, null);
  assert.equal(r.explanation, null);

  // Same item on multiple lines with the same canonical unit still sums and compares cleanly.
  const invSameUnit = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Unit', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Fastener', '7318.15', 10, 'PCS', 1, '5 KGS', 6],
    ['A-1', 'Fastener', '7318.15', 12, 'pcs', 1, '5 kg', 6]
  ];
  const clean = check(invSameUnit, plSingle);
  assert.deepEqual(clean.issues, []);
  assert.equal(clean.pairs[0].invoice.quantity, 22);
  // Direct C.compare without _units still reports unit text_mismatch (v23 compatibility).
  const rawDiff = C.compare([{ sku: 'A-100', unit: 'PCS' }], [{ sku: 'A-100', unit: 'KG' }]);
  assert.equal(rawDiff.issues.some((i) => i.code === 'text_mismatch' && i.params.field === 'unit'), true);
  assert.deepEqual(C.compare([{ sku: 'A-100', unit: 'PCS' }], [{ sku: 'A-100', unit: 'pcs' }]).issues, []);
}

// 6. Dotted and hyphenated HS / GTIP column headers.
{
  for (const heading of ['H.S.', 'H.S. Code', 'HS-Code', 'H.S.-Code', 'G.T.İ.P.', 'G.T.İ.P. No', 'G.T.I.P. Kodu']) {
    assert.equal(C.headerScore(heading)?.field, 'hs_code', heading);
  }
  const rows = [['Item No', 'H.S. Code', 'Qty'], ['A-1', '8481.30', 10]];
  assert.equal(read(rows).items[0].hs_code, '8481.30');

  const trRows = [['Ürün Kodu', 'G.T.İ.P. No', 'Miktar'], ['A-1', '8481.30', 10]];
  assert.equal(read(trRows).items[0].hs_code, '8481.30');

  // Unrelated dotted or slash headings must not match any field, while C/No. still matches carton_no.
  for (const heading of ['A.B.C.', 'K.D.V.', 'T.C. No', 'L/C No', 'Doc No']) {
    assert.equal(C.headerScore(heading), null, heading);
  }
  assert.equal(C.headerScore('C/No.')?.field, 'carton_no');
}

// 7. Product names starting with Total / Sum / Toplam are items; real total rows still end the table.
{
  const rows = [
    ['Description', 'Qty'],
    ['Total Care Cream', 10],
    ['Sum pump', 5],
    ['Toplam Bakım Kremi', 8],
    ['Total 24K gold ring', 3],
    ['Sum 41 pump', 4],
    ['Valve', 2],
    ['TOTAL', 32],
    ['Ignored note', 99]
  ];
  assert.deepEqual(
    read(rows).items.map((i) => i.description),
    ['Total Care Cream', 'Sum pump', 'Toplam Bakım Kremi', 'Total 24K gold ring', 'Sum 41 pump', 'Valve']
  );

  // Real total rows, including Incoterms and words totals, terminate item extraction.
  for (const totalLabel of [
    'Total', 'TOTAL:', 'Total USD', 'Grand Total 500', 'TOTAL 15 CTNS', 'Total Packages: 30',
    'Toplam 500 adet', 'TOTAL FOB IZMIR', 'Total EXW', 'Total CIF Hamburg',
    'Total Amount in Words', 'Say Total USD Five Hundred Only'
  ]) {
    const tRows = [['Description', 'Qty'], ['Valve', 10], [totalLabel, ''], ['After Total', 50]];
    assert.deepEqual(read(tRows).items.map((i) => i.description), ['Valve'], totalLabel);
  }

  // Structural fallback: uncertain total label with blank SKU/HS/unit price ends the table, while filled item rows stay items.
  const structured = [
    ['Item No', 'Description', 'HS Code', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Total 24K gold ring', '7113.19', 10, 25, 250],
    ['A-2', 'Sum 41 pump', '8413.70', 5, 40, 200],
    ['', 'Total Goods Shipped', '', 15, '', 450],
    ['A-3', 'After total', '8481.30', 1, 10, 10]
  ];
  assert.deepEqual(read(structured).items.map((i) => i.sku), ['A-1', 'A-2']);
}

// 8. Subtotal + Freight + Insurance = Total and combined "Freight & Insurance" arithmetic.
{
  const validTable = [
    ['Item No', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Valve', 10, 10, 100],
    ['', 'Subtotal', '', '', 100],
    ['', 'Freight', '', '', 15],
    ['', 'Insurance', '', '', 5],
    ['', 'Total', '', '', 120]
  ];
  const validLabel = [
    ['Item No', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Valve', 10, 10, 100],
    ['Subtotal: 100'],
    ['Freight: 15'],
    ['Insurance: 5'],
    ['Total: 120']
  ];
  const validCombined = [
    ['Item No', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Valve', 10, 10, 100],
    ['', 'Subtotal', '', '', 100],
    ['', 'Freight & Insurance:', '', '', 20],
    ['', 'Total', '', '', 120]
  ];
  const pl = [['Item No', 'Description', 'Qty'], ['A-1', 'Valve', 10]];

  assert.deepEqual(check(validTable, pl).issues.filter((i) => i.code === 'amount_arithmetic'), []);
  assert.deepEqual(check(validLabel, pl).issues.filter((i) => i.code === 'amount_arithmetic'), []);
  const combinedDoc = read(validCombined);
  assert.equal(combinedDoc.declared.freight, 20);
  assert.equal(combinedDoc.declared.insurance, undefined);
  assert.deepEqual(check(validCombined, pl).issues.filter((i) => i.code === 'amount_arithmetic'), []);

  // Broken totals still raise amount_arithmetic.
  const badTotal = [
    ['Item No', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Valve', 10, 10, 100],
    ['', 'Subtotal', '', '', 100],
    ['', 'Freight', '', '', 15],
    ['', 'Insurance', '', '', 5],
    ['', 'Total', '', '', 125]
  ];
  assert.deepEqual(
    check(badTotal, pl).issues.filter((i) => i.code === 'amount_arithmetic').map((i) => [i.params.check, i.params.a, i.params.b]),
    [['invoice', 120, 125]]
  );

  const badCombined = [
    ['Item No', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Valve', 10, 10, 100],
    ['Subtotal: 100'],
    ['Freight & Insurance: 20'],
    ['Total: 130']
  ];
  assert.deepEqual(
    check(badCombined, pl).issues.filter((i) => i.code === 'amount_arithmetic').map((i) => [i.params.check, i.params.a, i.params.b]),
    [['invoice', 120, 130]]
  );

  // Table TOTAL row with both Qty and Amount reads Amount only, never Qty, with or without charges.
  const plainTableTotal = [
    ['Item No', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Valve', 1550, 4, 6200],
    ['TOTAL', '', 1550, '', 6200]
  ];
  assert.equal(read(plainTableTotal).declared.total_amount, undefined);
  assert.equal(read(plainTableTotal).declared.amount, 6200);
  assert.deepEqual(check(plainTableTotal, [['Item No', 'Description', 'Qty'], ['A-1', 'Valve', 1550]]).issues.filter((i) => i.code === 'amount_arithmetic'), []);

  const tableTotalWithCharge = [
    ['Item No', 'Description', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 'Valve', 10, 10, 100],
    ['Subtotal', '', 10, '', 100],
    ['Freight', '', '', '', 15],
    ['TOTAL', '', 10, '', 115]
  ];
  assert.equal(read(tableTotalWithCharge).declared.total_amount, 115);
  assert.deepEqual(check(tableTotalWithCharge, pl).issues.filter((i) => i.code === 'amount_arithmetic'), []);
}

// 9. parseCSV detects delimiter across the first 50 non-empty lines, supports pipe, and ignores decimal commas.
{
  const semi = [
    'Commercial Invoice',
    'Acme Ltd, Izmir',
    'Item;Qty;Net Weight;Price',
    'A1;10;12,5;3,50',
    'A2;20;8,25;4,75'
  ].join('\n');
  const semiRows = C.parseCSV(semi);
  assert.deepEqual(semiRows[2], ['Item', 'Qty', 'Net Weight', 'Price']);
  assert.deepEqual(read(semiRows).items.map((i) => i.net_weight), [12.5, 8.25]);

  // Decimal commas must not beat a real semicolon delimiter even with comma address lines above.
  const semiTwoCol = [
    'Acme Ltd, Izmir',
    'Buyer Inc, Hamburg',
    'Item;Price',
    'A1;12,50',
    'A2;3,75'
  ].join('\n');
  assert.deepEqual(C.parseCSV(semiTwoCol)[3], ['A1', '12,50']);

  // Pipe-delimited CSV works too.
  const pipe = [
    'Commercial Invoice',
    'Acme Ltd, Izmir',
    'Item|Qty|Net Weight',
    'A1|10|12,5',
    'A2|20|8,25'
  ].join('\n');
  assert.deepEqual(C.parseCSV(pipe)[2], ['Item', 'Qty', 'Net Weight']);
  assert.deepEqual(read(C.parseCSV(pipe)).items.map((i) => i.net_weight), [12.5, 8.25]);

  // Normal comma CSV with semicolons inside text stays comma-delimited.
  const comma = [
    'Commercial Invoice',
    'Item,Description,Qty,Net Weight',
    'A1,Valve; red,10,20',
    'A2,Bolt; blue,20,30'
  ].join('\n');
  assert.deepEqual(C.parseCSV(comma)[2], ['A1', 'Valve; red', '10', '20']);
}

// 10. parseCSV treats quotes as opening only at cell start so mid-cell inch marks do not swallow lines.
{
  const inch = 'Item,Description,Qty\nA1,Pipe 2" steel,10\nA2,Valve 1" brass,20\n';
  const rows = C.parseCSV(inch);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], ['A1', 'Pipe 2" steel', '10']);
  assert.deepEqual(rows[2], ['A2', 'Valve 1" brass', '20']);

  // Standard RFC 4180 quoted cells still handle escaped quotes, commas and newlines.
  const quoted = 'Item,Description,Qty\nA1,"Pipe, 2"" steel",10\nA2,"Line 1\nLine 2",20\n';
  const qRows = C.parseCSV(quoted);
  assert.deepEqual(qRows[1], ['A1', 'Pipe, 2" steel', '10']);
  assert.deepEqual(qRows[2], ['A2', 'Line 1\nLine 2', '20']);
}

// 11. net > gross checked on invoice rows and both documents' totals without duplicating line errors.
{
  const invBadRow = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 2, 30, 28],
    ['TOTAL', '', '', 10, 2, 30, 28]
  ];
  const plGood = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 2, 26, 28]
  ];
  const rowErr = check(invBadRow, plGood).issues.filter((i) => i.code === 'net_gt_gross');
  assert.equal(rowErr.length, 1);
  assert.deepEqual(rowErr[0].params, { doc: 'invoice', row: 6, net: 30, gross: 28 });
  assert.match(rowErr[0].message, /^Invoice row 6: net weight \(30\) is higher than gross weight \(28\)\.$/);

  // Totals-only net > gross is caught on both invoice and packing list.
  const invBadTotal = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty'],
    ['A-1', 'Valve', '8481.30', 10],
    ['Total Packages: 2'],
    ['Total Net Weight: 520 kg'],
    ['Total Gross Weight: 500 kg']
  ];
  const plBadTotal = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty'],
    ['A-1', 'Valve', '8481.30', 10],
    ['Total Packages: 2'],
    ['Total Net Weight: 510 kg'],
    ['Total Gross Weight: 500 kg']
  ];
  const totErrs = check(invBadTotal, plBadTotal).issues.filter((i) => i.code === 'net_gt_gross');
  assert.deepEqual(totErrs.map((i) => [i.params.doc, i.params.row, i.params.net, i.params.gross]), [
    ['invoice', undefined, 520, 500],
    ['packing', undefined, 510, 500]
  ]);
  assert.equal(totErrs[0].message, 'Invoice total: net weight (520) is higher than gross weight (500).');
  assert.equal(totErrs[1].message, 'Packing list total: net weight (510) is higher than gross weight (500).');

  // Localized EN/TR messages and short texts distinguish invoice vs packing list and row vs total.
  assert.equal(TR.messages.net_gt_gross(rowErr[0].params, String), 'Fatura satır 6: net ağırlık (30) brüt ağırlıktan (28) büyük.');
  assert.equal(TR.messages.net_gt_gross(totErrs[0].params, String), 'Fatura toplam: net ağırlık (520) brüt ağırlıktan (500) büyük.');
  assert.equal(TR.messages.net_gt_gross(totErrs[1].params, String), 'Çeki listesi toplam: net ağırlık (510) brüt ağırlıktan (500) büyük.');
  assert.deepEqual(EN.short.net_gt_gross(rowErr[0].params, String, C.FIELD_LABELS, 'A-1'), ['A-1: net is heavier than gross', 'Invoice: net 30, gross 28']);
  assert.deepEqual(EN.short.net_gt_gross(totErrs[0].params, String, C.FIELD_LABELS, ''), ['Net weight is heavier than gross', 'Invoice total: net 520, gross 500']);
  assert.deepEqual(TR.short.net_gt_gross(totErrs[0].params, String, TR.fields, ''), ['Net ağırlık brütten ağır', 'Fatura toplamı: net 520, brüt 500']);

  // Non-false-alarm: net <= gross stays clean.
  const exactWeight = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 2, 28, 28]
  ];
  assert.deepEqual(check(exactWeight, exactWeight).issues, []);
}

// 12. Explicit currency code overrides an earlier ambiguous "$" or "¥" sign in the same document.
{
  const invDollarUsd = [
    ['Invoice No:', 'INV-1'], ['Buyer:', 'Holmvik'], ['Incoterms:', 'FOB Mersin'],
    ['Item No', 'Qty', 'Unit Price', 'Amount (USD)'],
    ['A-1', 10, '$5.00', '$50.00']
  ];
  const plCad = [
    ['Invoice No:', 'INV-1'], ['Buyer:', 'Holmvik'], ['Incoterms:', 'FOB Mersin'], ['Currency:', 'CAD'],
    ['Item No', 'Qty'], ['A-1', 10]
  ];
  assert.equal(read(invDollarUsd).details.currency, 'USD');
  assert.deepEqual(
    check(invDollarUsd, plCad).issues.filter((i) => i.code === 'detail_mismatch' && i.params.field === 'currency').map((i) => [i.params.a, i.params.b]),
    [['USD', 'CAD']]
  );

  const invYenCny = [
    ['Invoice No:', 'INV-1'], ['Buyer:', 'Holmvik'], ['Incoterms:', 'FOB Shanghai'],
    ['Item No', 'Qty', 'Unit Price', 'Amount'],
    ['A-1', 10, '¥50', 'CNY 500']
  ];
  const plJpy = [
    ['Invoice No:', 'INV-1'], ['Buyer:', 'Holmvik'], ['Incoterms:', 'FOB Shanghai'], ['Currency:', 'JPY'],
    ['Item No', 'Qty'], ['A-1', 10]
  ];
  assert.equal(read(invYenCny).details.currency, 'CNY');
  assert.deepEqual(
    check(invYenCny, plJpy).issues.filter((i) => i.code === 'detail_mismatch' && i.params.field === 'currency').map((i) => [i.params.a, i.params.b]),
    [['CNY', 'JPY']]
  );

  // Non-false-alarm: "$" + "USD" matches "USD", and bare "$" still matches "USD" without mixed_currency.
  const plUsd = [
    ['Invoice No:', 'INV-1'], ['Buyer:', 'Holmvik'], ['Incoterms:', 'FOB Mersin'], ['Currency:', 'USD'],
    ['Item No', 'Qty'], ['A-1', 10]
  ];
  assert.deepEqual(check(invDollarUsd, plUsd).issues, []);

  const invBareDollar = [
    ['Invoice No:', 'INV-1'], ['Buyer:', 'Holmvik'], ['Incoterms:', 'FOB Mersin'],
    ['Item No', 'Qty', 'Amount'], ['A-1', 10, '$50.00']
  ];
  assert.deepEqual(check(invBareDollar, plUsd).issues, []);
}

// 13. Two-row headers combine only when the continuation row has no digits and adds fields.
{
  const twoRow = [
    ['Item', 'Description', 'Qty', 'Weight', 'Weight'],
    ['No', '', '(PCS)', 'Net (kg)', 'Gross (kg)'],
    ['A-1', 'Valve', 10, 20, 22]
  ];
  const t = C.detectTable(twoRow);
  assert.equal(t.headerRow, 1);
  assert.deepEqual(t.mapping, { sku: 0, description: 1, quantity: 2, net_weight: 3, gross_weight: 4 });
  const doc = C.readDocument(twoRow, t);
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].net_weight, 20);
  assert.equal(doc.items[0].gross_weight, 22);
  assert.equal(doc.items[0]._units.quantity, 'PCS');
  assert.equal(doc.items[0]._units.net_weight, 'KG');

  // Horizontal merge on the top header row carries the unit to both weight columns.
  const mergedTwoRow = [
    ['Item', 'Description', 'Qty', 'Weight (kg)', ''],
    ['No', '', '', 'Net', 'Gross'],
    ['A-1', 'Valve', 10, 20, 22]
  ];
  Object.defineProperty(mergedTwoRow, 'merges', { value: [{ r0: 0, c0: 3, r1: 0, c1: 4 }] });
  const mDoc = read(mergedTwoRow);
  assert.equal(mDoc.items[0]._units.net_weight, 'KG');
  assert.equal(mDoc.items[0]._units.gross_weight, 'KG');

  // Non-false-alarm: single-row headers (even under text metadata) stay single-row.
  const singleRow = [
    ['Buyer: Holmvik Trading B.V.'],
    ['Item No', 'Description', 'Qty', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', 10, 20, 22]
  ];
  assert.equal(C.detectTable(singleRow).headerRow, 1);
  assert.deepEqual(C.detectTable(singleRow).headers, ['Item No', 'Description', 'Qty', 'Net Weight', 'Gross Weight']);
}

// 14. Ports, L/C and contract numbers, and same-label seller/shipper/exporter checks (quiet when one-sided).
{
  const invDetails = [
    ...META,
    ['Seller:', 'Acme Textiles Ltd.'],
    ['Port of Loading:', 'Izmir, Turkey'],
    ['Port of Discharge:', 'Hamburg'],
    ['L/C No:', 'LC-2026-01'],
    ['Contract No:', 'SC-100'],
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22]
  ];
  const plDiff = [
    ...META,
    ['Seller:', 'Beta Trading GmbH'],
    ['Port of Loading:', 'Mersin'],
    ['Port of Discharge:', 'Rotterdam'],
    ['L/C No:', 'LC-2026-02'],
    ['Contract No:', 'SC-200'],
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22]
  ];
  const diff = check(invDetails, plDiff);
  assert.deepEqual(
    diff.issues.map((i) => [i.severity, i.code, i.params.field, i.params.a, i.params.b]),
    [
      ['error', 'reference_mismatch', 'lc_number', 'LC-2026-01', 'LC-2026-02'],
      ['error', 'reference_mismatch', 'contract_number', 'SC-100', 'SC-200'],
      ['warning', 'detail_mismatch', 'seller', 'Acme Textiles Ltd.', 'Beta Trading GmbH'],
      ['warning', 'detail_mismatch', 'port_of_loading', 'Izmir, Turkey', 'Mersin'],
      ['warning', 'detail_mismatch', 'port_of_discharge', 'Hamburg', 'Rotterdam']
    ]
  );
  assert.equal(TR.messages.reference_mismatch(diff.issues[0].params), 'Akreditif numarası faturada "LC-2026-01", çeki listesinde "LC-2026-02".');
  assert.equal(TR.messages.reference_mismatch(diff.issues[1].params), 'Sözleşme numarası faturada "SC-100", çeki listesinde "SC-200".');
  assert.equal(TR.messages.detail_mismatch(diff.issues[2].params), 'Satıcı faturada "Acme Textiles Ltd.", çeki listesinde "Beta Trading GmbH".');
  assert.equal(TR.messages.detail_mismatch(diff.issues[3].params), 'Yükleme limanı faturada "Izmir, Turkey", çeki listesinde "Mersin".');
  assert.equal(TR.messages.detail_mismatch(diff.issues[4].params), 'Tahliye limanı faturada "Hamburg", çeki listesinde "Rotterdam".');

  // Non-false-alarm: equivalent names/places match ("Izmir, Turkey" = "Izmir"), different sender labels are not compared, and one-sided values produce no notices.
  const plSame = [
    ...META,
    ['Seller:', 'ACME TEXTILES LIMITED'],
    ['Port of Loading:', 'Izmir'],
    ['Port of Discharge:', 'Port of Hamburg, Germany'],
    ['Akreditif No:', 'LC 2026 01'],
    ['Sözleşme No:', 'SC 100'],
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22]
  ];
  assert.deepEqual(check(invDetails, plSame).issues, []);
  assert.deepEqual(check(invDetails, plSame).notices, []);

  const plDifferentRoleAndOmitted = [
    ...META,
    ['Shipper:', 'Other Factory Co.'],
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 2, 20, 22]
  ];
  const quiet = check(invDetails, plDifferentRoleAndOmitted);
  assert.deepEqual(quiet.issues, []);
  assert.deepEqual(quiet.notices, []);
}

// 15. field_not_checked reports blank unit, origin, unit_price, amount only when both documents have the column.
{
  const invCols = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Unit', 'Origin', 'Unit Price', 'Amount', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 'PCS', 'Turkey', 5, 50, 1, 10, 11],
    ['B-2', 'Bolt', '7318.15', 20, 'PCS', 'Turkey', 2, 40, 2, 12, 13]
  ];
  const plBlankOne = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Unit', 'Origin', 'Unit Price', 'Amount', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 'PCS', 'Turkey', 5, 50, 1, 10, 11],
    ['B-2', 'Bolt', '7318.15', 20, '', '', '', '', 2, 12, 13]
  ];
  const r = check(invCols, plBlankOne);
  assert.deepEqual(r.issues, []);
  assert.deepEqual(
    r.notices.filter((n) => n.code === 'field_not_checked').map((n) => n.params),
    [
      { field: 'unit', doc: 'packing', items: ['B-2 · Bolt'] },
      { field: 'origin', doc: 'packing', items: ['B-2 · Bolt'] },
      { field: 'unit_price', doc: 'packing', items: ['B-2 · Bolt'] },
      { field: 'amount', doc: 'packing', items: ['B-2 · Bolt'] }
    ]
  );
  assert.deepEqual(r.pairs[1].unchecked, ['unit', 'origin', 'unit_price', 'amount']);
  assert.equal(C.summaryState(r).state, 'incomplete');

  // Non-false-alarm: columns present only on the invoice (typical packing list without prices/origin/unit) raise no notices.
  const plNoOptionalCols = [
    ...META,
    ['Item No', 'Description', 'HS Code', 'Qty', 'Cartons', 'Net Weight', 'Gross Weight'],
    ['A-1', 'Valve', '8481.30', 10, 1, 10, 11],
    ['B-2', 'Bolt', '7318.15', 20, 2, 12, 13]
  ];
  const oneSided = check(invCols, plNoOptionalCols);
  assert.deepEqual(oneSided.issues, []);
  assert.deepEqual(oneSided.notices, []);
  assert.equal(C.summaryState(oneSided).state, 'clean');

  // Complete matching optional columns stay clean.
  assert.deepEqual(check(invCols, invCols).notices, []);
}

console.log('v3.2 tests passed');
