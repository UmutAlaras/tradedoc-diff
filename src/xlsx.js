// Minimal, dependency-free .xlsx reader for the browser.
// Reads the first worksheet into an array of rows. Uses the built-in DecompressionStream, so nothing is downloaded.
(function (root) {
  'use strict';

  async function inflateRaw(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  // Read the zip central directory and return { name: Uint8Array } for the entries we need.
  async function unzip(buf, wanted) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('This does not look like an .xlsx file.');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = {};
    const dec = new TextDecoder();
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commLen;
      if (!wanted(name)) continue;
      const lNameLen = dv.getUint16(local + 26, true), lExtraLen = dv.getUint16(local + 28, true);
      const start = local + 30 + lNameLen + lExtraLen;
      const data = u8.subarray(start, start + csize);
      out[name] = method === 0 ? data : await inflateRaw(data);
    }
    return out;
  }

  function colIndex(ref) {
    const letters = ref.replace(/[0-9]/g, '');
    let n = 0;
    for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  async function readXlsx(arrayBuffer) {
    const files = await unzip(arrayBuffer, (n) =>
      n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const dec = new TextDecoder();
    const parse = (name) => files[name] ? new DOMParser().parseFromString(dec.decode(files[name]), 'application/xml') : null;

    // Find the first sheet's file through the workbook relationships.
    let sheetPath = null;
    const wb = parse('xl/workbook.xml'), rels = parse('xl/_rels/workbook.xml.rels');
    if (wb && rels) {
      const first = wb.getElementsByTagName('sheet')[0];
      const rid = first && (first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      for (const r of rels.getElementsByTagName('Relationship')) {
        if (r.getAttribute('Id') === rid) {
          const t = r.getAttribute('Target').replace(/^\/?xl\//, '').replace(/^\//, '');
          sheetPath = 'xl/' + t;
        }
      }
    }
    if (!sheetPath || !files[sheetPath]) sheetPath = Object.keys(files).filter((n) => n.startsWith('xl/worksheets/')).sort()[0];
    if (!sheetPath) throw new Error('No worksheet found in this file.');

    const strings = [];
    const ss = parse('xl/sharedStrings.xml');
    if (ss) for (const si of ss.getElementsByTagName('si')) {
      let t = '';
      for (const node of si.getElementsByTagName('t')) t += node.textContent;
      strings.push(t);
    }

    const sheet = parse(sheetPath);
    const rows = [];
    for (const r of sheet.getElementsByTagName('row')) {
      const idx = parseInt(r.getAttribute('r'), 10) - 1;
      const row = [];
      for (const c of r.getElementsByTagName('c')) {
        const ref = c.getAttribute('r');
        const col = ref ? colIndex(ref) : row.length;
        const type = c.getAttribute('t');
        const v = c.getElementsByTagName('v')[0];
        let val = '';
        if (type === 's') val = v ? strings[parseInt(v.textContent, 10)] : '';
        else if (type === 'inlineStr') { const t = c.getElementsByTagName('t')[0]; val = t ? t.textContent : ''; }
        else if (type === 'b') val = v ? (v.textContent === '1') : '';
        else if (v) { const n = Number(v.textContent); val = (type === 'str' || isNaN(n)) ? v.textContent : n; }
        row[col] = val;
      }
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = '';
      rows[isNaN(idx) ? rows.length : idx] = row;
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    return rows;
  }

  root.TradeDocXlsx = { readXlsx };
})(globalThis);
