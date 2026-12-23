import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../src/core.js');
const P = require('../src/pdf.js');
const X = require('../src/xlsx.js');

// ---------- helpers ----------
const escPdf = (s) => String(s).replace(/[\\()]/g, (c) => '\\' + c).replace(/[^\x20-\x7e]/g, '?');

function makePdf(pages) {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const pagesId = objs.length + 1; objs.push(null);
  const kids = [];
  for (const page of pages) {
    const body = page.ops.join('\n');
    const content = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    const rot = page.rotate ? ` /Rotate ${page.rotate}` : '';
    const box = page.mediaBox || [0, 0, 595, 842];
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [${box.join(' ')}]${rot} /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

function tableOps() {
  const td = (x, y, text) => `BT /F1 9 Tf ${x} ${y} Td (${escPdf(text)}) Tj ET`;
  return [
    td(40, 520, 'Invoice No: INV-32'),
    td(40, 496, 'Item No'), td(130, 496, 'Description'), td(280, 496, 'Qty'), td(360, 496, 'Amount'),
    td(40, 472, 'A-100'), td(130, 472, 'Brass valve'), td(280, 472, '10'), td(360, 472, '250.00'),
    td(40, 448, 'B-200'), td(130, 448, 'Steel bolt'), td(280, 448, '20'), td(360, 448, '400.00')
  ];
}

function makeStoredZip(entries) {
  const enc = new TextEncoder(), localParts = [], centralParts = [];
  const crc32 = (bytes) => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const join = (parts) => {
    const out = new Uint8Array(parts.reduce((s, p) => s + p.byteLength, 0));
    let off = 0;
    for (const p of parts) { out.set(p, off); off += p.byteLength; }
    return out;
  };
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const nameBytes = enc.encode(name), checksum = crc32(data);
    const local = new Uint8Array(30), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint32(14, checksum, true); lv.setUint32(18, data.byteLength, true); lv.setUint32(22, data.byteLength, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    localParts.push(local, nameBytes, data);

    const central = new Uint8Array(46), cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, checksum, true); cv.setUint32(20, data.byteLength, true); cv.setUint32(24, data.byteLength, true);
    cv.setUint16(28, nameBytes.byteLength, true); cv.setUint32(42, offset, true);
    centralParts.push(central, nameBytes);
    offset += local.byteLength + nameBytes.byteLength + data.byteLength;
  }
  const central = join(centralParts), local = join(localParts);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centralParts.length / 2, true); ev.setUint16(10, centralParts.length / 2, true);
  ev.setUint32(12, central.byteLength, true); ev.setUint32(16, local.byteLength, true);
  return join([local, central, end]).buffer;
}

const WB_XML = '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>';
const RELS_XML = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) <= eps, `expected ${a} near ${b}`);

// ---------- 1 & 2. Rotated PDF pages and rotated text matrices ----------
{
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  async function readPdfBytes(bytes) {
    const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false, verbosity: 0 });
    const doc = await task.promise;
    const pages = [], views = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const { width, height, transform } = page.getViewport({ scale: 1 });
      const view = { width, height, transform };
      const words = P.wordsFromTextContent(tc.items, view);
      if (words._turned) view.turned = true;
      pages.push(words);
      views.push(view);
    }
    await task.destroy();
    return Object.assign(P.pagesToRows(pages), { views });
  }

  // Unrotated page: identical output with or without view, no extra transforms property.
  const uprightBytes = makePdf([{ rotate: 0, ops: tableOps() }]);
  const uprightSheet = await readPdfBytes(uprightBytes);
  {
    const task = pdfjs.getDocument({ data: makePdf([{ rotate: 0, ops: tableOps() }]), isEvalSupported: false, verbosity: 0 });
    const doc = await task.promise;
    const tc = await (await doc.getPage(1)).getTextContent();
    await task.destroy();
    const rawSheet = P.pagesToRows([P.wordsFromTextContent(tc.items)]);
    assert.deepEqual(uprightSheet.rows, rawSheet.rows);
    assert.deepEqual(uprightSheet.boxes, rawSheet.boxes);
    assert.equal('transforms' in uprightSheet, false);
    assert.equal(uprightSheet.views[0].turned, undefined);
  }

  // /Rotate 90, 180, 270: table reads identically and marks land on the visible page without double rotation.
  const rotatedConfigs = [
    { rotate: 90, cm: '0 1 -1 0 595 0 cm', expectW: 842, expectH: 595 },
    { rotate: 180, cm: '-1 0 0 -1 595 842 cm', expectW: 595, expectH: 842 },
    { rotate: 270, cm: '0 -1 1 0 0 842 cm', expectW: 842, expectH: 595 }
  ];
  for (const cfg of rotatedConfigs) {
    const bytes = makePdf([{ rotate: cfg.rotate, ops: ['q', cfg.cm, ...tableOps(), 'Q'] }]);
    const sheet = await readPdfBytes(bytes);
    const view = sheet.views[0];
    assert.equal(view.width, cfg.expectW, `/Rotate ${cfg.rotate} width`);
    assert.equal(view.height, cfg.expectH, `/Rotate ${cfg.rotate} height`);
    assert.equal(view.turned, undefined, `/Rotate ${cfg.rotate} upright text is not turned`);

    const t = C.detectTable(sheet.rows);
    assert.equal(t.headerRow, 1, `/Rotate ${cfg.rotate} header row`);
    const items = C.extractItems(sheet.rows, t.headerRow, t.mapping, sheet.refs);
    assert.deepEqual(items.map((it) => [it.sku, it.description, it.quantity, it.amount]), [
      ['A-100', 'Brass valve', 10, 250],
      ['B-200', 'Steel bolt', 20, 400]
    ], `/Rotate ${cfg.rotate} items`);

    // Check rowBox, cellBox, partial-text cellBox, empty cellBox, and toPage.
    const row1 = t.headerRow + 1, row2 = t.headerRow + 2;
    const skuPct = P.toPage(P.cellBox(sheet, row1, t.mapping.sku), view);
    const qtyPct = P.toPage(P.cellBox(sheet, row1, t.mapping.quantity), view);
    const amtPct = P.toPage(P.cellBox(sheet, row1, t.mapping.amount), view);
    const r1Pct = P.toPage(P.rowBox(sheet, row1), view);
    const r2Pct = P.toPage(P.rowBox(sheet, row2), view);

    near(skuPct.left, 40 / view.width * 100, 0.2);
    near(skuPct.top, (view.height - 472 - 9 * 0.85) / view.height * 100, 0.3);
    assert.ok(skuPct.left + skuPct.width < qtyPct.left, `/Rotate ${cfg.rotate}: sku left of qty`);
    assert.ok(Math.abs(skuPct.top - qtyPct.top) < 0.2, `/Rotate ${cfg.rotate}: same row top`);
    assert.ok(r1Pct.left <= skuPct.left + 0.01 && r1Pct.left + r1Pct.width >= amtPct.left + amtPct.width - 0.01,
      `/Rotate ${cfg.rotate}: rowBox encloses row`);
    assert.ok(r2Pct.top > r1Pct.top, `/Rotate ${cfg.rotate}: next row is lower`);
    assert.ok(r1Pct.width > r1Pct.height, `/Rotate ${cfg.rotate}: row band is horizontal`);

    const fullCell = P.toPage(P.cellBox(sheet, 0, 0), view);
    const partCell = P.toPage(P.cellBox(sheet, 0, 0, 'INV-32'), view);
    assert.ok(partCell.left > fullCell.left && partCell.left + partCell.width <= fullCell.left + fullCell.width + 0.05,
      `/Rotate ${cfg.rotate}: partial cellBox marks only the value`);

    const empty = { ...sheet, boxes: sheet.boxes.map((b) => ({ ...b, cells: b.cells.slice() })) };
    empty.boxes[row1].cells[t.mapping.quantity] = null;
    const underHead = P.toPage(P.cellBox(empty, row1, t.mapping.quantity), view);
    const headPct = P.toPage(P.cellBox(sheet, t.headerRow, t.mapping.quantity), view);
    near(underHead.left, headPct.left, 0.1);
    near(underHead.top, r1Pct.top, 0.1);
  }

  // Rotated text matrix (90 deg CCW and 270 deg) on /Rotate 0 page + stray horizontal footer.
  for (const cm of ['0 1 -1 0 595 0 cm', '0 -1 1 0 0 842 cm']) {
    const bytes = makePdf([{
      rotate: 0,
      ops: ['q', cm, ...tableOps(), 'Q', 'BT /F1 9 Tf 40 20 Td (STRAY-FOOTER) Tj ET']
    }]);
    const sheet = await readPdfBytes(bytes);
    const view = sheet.views[0];
    assert.equal(view.turned, true);
    const t = C.detectTable(sheet.rows);
    const items = C.extractItems(sheet.rows, t.headerRow, t.mapping, sheet.refs);
    assert.deepEqual(items.map((it) => [it.sku, it.description, it.quantity, it.amount]), [
      ['A-100', 'Brass valve', 10, 250],
      ['B-200', 'Steel bolt', 20, 400]
    ]);
    assert.equal(sheet.rows.flat().includes('STRAY-FOOTER'), false);

    // On the unrotated portrait canvas, rows are vertical bands and marks stay within page bounds.
    const row1 = t.headerRow + 1;
    const r1Pct = P.toPage(P.rowBox(sheet, row1), view);
    const skuPct = P.toPage(P.cellBox(sheet, row1, t.mapping.sku), view);
    assert.ok(r1Pct.height > r1Pct.width, 'sideways table row band is vertical on portrait page');
    assert.ok(skuPct.left >= 0 && skuPct.left + skuPct.width <= 100);
    assert.ok(skuPct.top >= 0 && skuPct.top + skuPct.height <= 100);
    assert.ok(r1Pct.top <= skuPct.top + 0.01 && r1Pct.top + r1Pct.height >= skuPct.top + skuPct.height - 0.01);
  }

  // Normal /Rotate 0 table with occasional vertical margin words: margin text does not break the table.
  {
    const bytes = makePdf([{
      rotate: 0,
      ops: [
        ...tableOps(),
        'BT /F1 9 Tf 0 1 -1 0 15 472 Tm (MARGIN-STAMP-999) Tj ET',
        'BT /F1 9 Tf 0 -1 1 0 570 496 Tm (SIDE-NOTE) Tj ET'
      ]
    }]);
    const sheet = await readPdfBytes(bytes);
    assert.equal(sheet.views[0].turned, undefined);
    const t = C.detectTable(sheet.rows);
    const items = C.extractItems(sheet.rows, t.headerRow, t.mapping, sheet.refs);
    assert.deepEqual(items.map((it) => [it.sku, it.description, it.quantity, it.amount]), [
      ['A-100', 'Brass valve', 10, 250],
      ['B-200', 'Steel bolt', 20, 400]
    ]);
    assert.equal(sheet.rows.flat().some((v) => /MARGIN|SIDE-NOTE/.test(v)), false);
  }
}

// ---------- 3. XLSX edge cases: uncached formulas, errors, rich inlineStr, percent, dates ----------
{
  const styles = `<?xml version="1.0" encoding="UTF-8"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="5">
    <numFmt numFmtId="164" formatCode="yyyy-mm-dd"/>
    <numFmt numFmtId="165" formatCode="0.0%"/>
    <numFmt numFmtId="166" formatCode="#,##0.00 &quot;USD&quot;"/>
    <numFmt numFmtId="167" formatCode="0.00 &quot;%&quot;"/>
    <numFmt numFmtId="168" formatCode="hh:mm:ss"/>
  </numFmts>
  <cellXfs count="10">
    <xf numFmtId="0"/>
    <xf numFmtId="9"/>
    <xf numFmtId="10"/>
    <xf numFmtId="14"/>
    <xf numFmtId="16"/>
    <xf numFmtId="164"/>
    <xf numFmtId="165"/>
    <xf numFmtId="166"/>
    <xf numFmtId="167"/>
    <xf numFmtId="168"/>
  </cellXfs>
</styleSheet>`;

  const sheet1 = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
  <row r="1">
    <c r="A1" t="inlineStr"><is><r><rPr><b/></rPr><t xml:space="preserve">Cotton </t></r><r><t>T-shirt</t></r><r><t> (L)</t></r></is></c>
    <c r="B1" t="inlineStr"><is><t>Plain &amp; Simple</t></is></c>
    <c r="C1"><f>SUM(A1:A2)</f></c>
    <c r="D1"><f>A1+B1</f><v/></c>
    <c r="E1"><f>10*2</f><v>20</v></c>
    <c r="F1" t="str"><f>IF(A1,"","x")</f><v></v></c>
  </row>
  <row r="2">
    <c r="A2" t="e"><v>#REF!</v></c>
    <c r="B2" t="e"><f>VLOOKUP(A1,Z1:Z9,2,0)</f><v>#N/A</v></c>
    <c r="C2" t="e"><v>#DIV/0!</v></c>
    <c r="D2" s="1"><v>0.14</v></c>
    <c r="E2" s="2"><v>0.125</v></c>
    <c r="F2" s="6"><v>0.075</v></c>
  </row>
  <row r="3">
    <c r="A3" s="3"><v>46027</v></c>
    <c r="B3" s="4"><v>46027</v></c>
    <c r="C3" s="5"><v>46344</v></c>
    <c r="D3" s="7"><v>46027</v></c>
    <c r="E3" s="8"><v>15</v></c>
    <c r="F3" s="9"><v>0.5</v></c>
  </row>
</sheetData></worksheet>`;

  const files = {
    'xl/workbook.xml': WB_XML,
    'xl/_rels/workbook.xml.rels': RELS_XML,
    'xl/styles.xml': styles,
    'xl/worksheets/sheet1.xml': sheet1
  };
  const rows = X.readXlsxFiles(files);
  assert.deepEqual(rows[0], ['Cotton T-shirt (L)', 'Plain & Simple', '', '', 20, '']);
  assert.deepEqual(rows[1], ['', '', '', '14%', '12.5%', '7.5%']);
  assert.deepEqual(rows[2], ['2026-01-05', '2026-01-05', '2026-11-18', 46027, 15, 0.5]);
  assert.equal(rows.unreadableCells, 5);

  // Full zip round-trip through async readXlsx gives the exact same result.
  const zipRows = await X.readXlsx(makeStoredZip(files));
  assert.deepEqual(zipRows, rows);
  assert.equal(zipRows.unreadableCells, 5);

  // Clean sheet without unreadable cells reports unreadableCells = 0; 1904 date system works.
  const wb1904 = '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="1"/><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const cleanSheet = '<worksheet><sheetData><row r="1"><c r="A1" s="3"><v>0</v></c><c r="B1"><v>42</v></c></row></sheetData></worksheet>';
  const rows1904 = X.readXlsxFiles({ 'xl/workbook.xml': wb1904, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/styles.xml': styles, 'xl/worksheets/sheet1.xml': cleanSheet });
  assert.deepEqual(rows1904, [['1904-01-01', 42]]);
  assert.equal(rows1904.unreadableCells, 0);

  // Date-formatted carton range ("1-5" turned into date by Excel) keeps carton_unreadable behavior in core.js.
  const cartonSheet = `<worksheet><sheetData>
    <row r="1"><c r="A1" t="inlineStr"><is><t>Item No</t></is></c><c r="B1" t="inlineStr"><is><t>Qty</t></is></c><c r="C1" t="inlineStr"><is><t>Carton No</t></is></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>P-1</t></is></c><c r="B2"><v>10</v></c><c r="C2" s="4"><v>46027</v></c></row>
    <row r="3"><c r="A3" t="inlineStr"><is><t>P-2</t></is></c><c r="B3"><v>10</v></c><c r="C3" t="inlineStr"><is><t>6-8</t></is></c></row>
    <row r="4"><c r="A4" t="inlineStr"><is><t>P-3</t></is></c><c r="B4"><v>10</v></c><c r="C4" t="inlineStr"><is><t>9-12</t></is></c></row>
  </sheetData></worksheet>`;
  const packingRows = X.readXlsxFiles({ 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/styles.xml': styles, 'xl/worksheets/sheet1.xml': cartonSheet });
  assert.equal(packingRows[1][2], '2026-01-05');
  const invoiceRows = [['Item No', 'Qty'], ['P-1', 10], ['P-2', 10], ['P-3', 10]];
  const cmp = C.compareDocuments(
    C.readDocument(invoiceRows, C.detectTable(invoiceRows)),
    C.readDocument(packingRows, C.detectTable(packingRows))
  );
  assert.deepEqual(cmp.issues, []);
  const unreadNotice = cmp.notices.find((n) => n.code === 'carton_unreadable');
  assert.ok(unreadNotice, 'date-converted carton range raises carton_unreadable');
  assert.equal(unreadNotice.params.value, '2026-01-05');
}

// ---------- 4. Broken or missing XML throws explicit errors instead of empty tables ----------
{
  const validSheet = '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>';
  const badCases = [
    ['truncated worksheet XML', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1"><v>10' }],
    ['mismatched closing tag', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row></sheetData></worksheet>' }],
    ['non-XML garbage', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/worksheets/sheet1.xml': 'not xml at all' }],
    ['missing sheetData', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/worksheets/sheet1.xml': '<worksheet/>' }],
    ['missing referenced worksheet', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML }],
    ['missing sharedStrings for t="s"', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>' }],
    ['broken workbook XML', { 'xl/workbook.xml': '<workbook><sheets>', 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/worksheets/sheet1.xml': validSheet }],
    ['broken rels XML', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': '<Relationships><Relationship', 'xl/worksheets/sheet1.xml': validSheet }],
    ['broken styles XML', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/styles.xml': '<styleSheet><cellXfs>', 'xl/worksheets/sheet1.xml': validSheet }],
    ['broken sharedStrings XML', { 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML, 'xl/sharedStrings.xml': '<sst><si>', 'xl/worksheets/sheet1.xml': validSheet }],
    ['no worksheets at all', {}]
  ];
  for (const [label, files] of badCases) {
    assert.throws(() => X.readXlsxFiles(files), Error, `expected error for ${label}`);
  }
  await assert.rejects(X.readXlsx(makeStoredZip({ 'xl/workbook.xml': WB_XML, 'xl/_rels/workbook.xml.rels': RELS_XML })), Error);
}

console.log('files 3.2 tests passed');
