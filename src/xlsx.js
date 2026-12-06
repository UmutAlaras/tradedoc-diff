// Minimal, dependency-free .xlsx reader for the browser.
// Reads the first worksheet into an array of rows. Uses the built-in DecompressionStream, so nothing is downloaded.
(function (root) {
  'use strict';
  const MAX_ENTRY_SIZE = 100 * 1024 * 1024;
  const isEntrySizeAllowed = (size) => Number.isSafeInteger(size) && size >= 0 && size <= MAX_ENTRY_SIZE;
  const isHiddenRow = (value) => value === '1' || String(value).toLowerCase() === 'true';

  function tooLarge() {
    const error = new Error('An .xlsx entry is larger than the 100 MB safety limit.');
    error.code = 'xlsx_entry_too_large';
    return error;
  }

  async function inflateRaw(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    const reader = stream.getReader(), chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (!isEntrySizeAllowed(size)) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
    const out = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength; }
    return out;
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
      const usize = dv.getUint32(p + 24, true);
      const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
      p += 46 + nameLen + extraLen + commLen;
      if (!wanted(name)) continue;
      if (!isEntrySizeAllowed(usize)) throw tooLarge();
      const lNameLen = dv.getUint16(local + 26, true), lExtraLen = dv.getUint16(local + 28, true);
      const start = local + 30 + lNameLen + lExtraLen;
      const data = u8.subarray(start, start + csize);
      out[name] = method === 0 ? data : await inflateRaw(data);
      if (!isEntrySizeAllowed(out[name].byteLength)) throw tooLarge();
    }
    return out;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function joinBytes(parts) {
    const out = new Uint8Array(parts.reduce((size, part) => size + part.byteLength, 0));
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.byteLength; }
    return out;
  }

  function zipStored(entries) {
    const enc = new TextEncoder(), localParts = [], centralParts = [];
    let offset = 0;
    for (const [name, data] of Object.entries(entries)) {
      const nameBytes = enc.encode(name), checksum = crc32(data);
      const local = new Uint8Array(30), localView = new DataView(local.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 0x0800, true);
      localView.setUint32(14, checksum, true);
      localView.setUint32(18, data.byteLength, true);
      localView.setUint32(22, data.byteLength, true);
      localView.setUint16(26, nameBytes.byteLength, true);
      localParts.push(local, nameBytes, data);

      const central = new Uint8Array(46), centralView = new DataView(central.buffer);
      centralView.setUint32(0, 0x02014b50, true);
      centralView.setUint16(4, 20, true);
      centralView.setUint16(6, 20, true);
      centralView.setUint16(8, 0x0800, true);
      centralView.setUint32(16, checksum, true);
      centralView.setUint32(20, data.byteLength, true);
      centralView.setUint32(24, data.byteLength, true);
      centralView.setUint16(28, nameBytes.byteLength, true);
      centralView.setUint32(42, offset, true);
      centralParts.push(central, nameBytes);
      offset += local.byteLength + nameBytes.byteLength + data.byteLength;
    }

    const central = joinBytes(centralParts), local = joinBytes(localParts);
    const end = new Uint8Array(22), view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(8, centralParts.length / 2, true);
    view.setUint16(10, centralParts.length / 2, true);
    view.setUint32(12, central.byteLength, true);
    view.setUint32(16, local.byteLength, true);
    return joinBytes([local, central, end]);
  }

  async function formatReportXlsx(arrayBuffer) {
    const files = await unzip(arrayBuffer, () => true);
    const dec = new TextDecoder(), enc = new TextEncoder();
    const styles = files['xl/styles.xml'];
    if (!styles) throw new Error('The Excel report has no styles table.');
    let xml = dec.decode(styles);
    const fonts = /<fonts count="(\d+)">/.exec(xml);
    const cellXfs = /<cellXfs count="(\d+)">/.exec(xml);
    if (!fonts || !cellXfs || !xml.includes('</fonts>') || !xml.includes('</cellXfs>'))
      throw new Error('The Excel report styles could not be prepared.');
    const headerStyle = Number(cellXfs[1]);
    xml = xml.replace(fonts[0], `<fonts count="${Number(fonts[1]) + 1}">`)
      .replace('</fonts>', '<font><b/></font></fonts>')
      .replace(cellXfs[0], `<cellXfs count="${headerStyle + 1}">`)
      .replace('</cellXfs>', `<xf numFmtId="0" fontId="${Number(fonts[1])}" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>`);
    files['xl/styles.xml'] = enc.encode(xml);

    for (const [name, bytes] of Object.entries(files)) {
      if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) continue;
      let sheet = dec.decode(bytes);
      if (!/<sheetViews>[\s\S]*?<\/sheetViews>/.test(sheet) || !/<row r="1"[^>]*>[\s\S]*?<\/row>/.test(sheet))
        throw new Error('The Excel report header could not be formatted.');
      sheet = sheet.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/,
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>');
      sheet = sheet.replace(/<row r="1"[^>]*>[\s\S]*?<\/row>/, (row) =>
        row.replace(/<c\b([^>]*)>/g, (cell, attrs) => `<c${/\bs=/.test(attrs) ? attrs.replace(/\bs="[^"]*"/, `s="${headerStyle}"`) : `${attrs} s="${headerStyle}"`}>`));
      files[name] = enc.encode(sheet);
    }
    return zipStored(files);
  }

  function colIndex(ref) {
    const letters = ref.replace(/[0-9]/g, '');
    let n = 0;
    for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  function mergeRange(ref) {
    const cells = ref.split(':');
    const start = /^([A-Z]+)(\d+)$/i.exec(cells[0]);
    const end = /^([A-Z]+)(\d+)$/i.exec(cells[cells.length - 1]);
    if (!start || !end) return null;
    return {
      r0: Number(start[2]) - 1, c0: colIndex(start[1]),
      r1: Number(end[2]) - 1, c1: colIndex(end[1])
    };
  }

  async function readXlsx(arrayBuffer, selection) {
    const files = await unzip(arrayBuffer, (n) =>
      n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const dec = new TextDecoder();
    const parse = (name) => files[name] ? new DOMParser().parseFromString(dec.decode(files[name]), 'application/xml') : null;

    const sheets = [];
    const wb = parse('xl/workbook.xml'), rels = parse('xl/_rels/workbook.xml.rels');
    if (wb && rels) {
      const relationships = Array.from(rels.getElementsByTagName('Relationship'));
      for (const sheet of wb.getElementsByTagName('sheet')) {
        const rid = sheet.getAttribute('r:id') || sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        const relationship = relationships.find((r) => r.getAttribute('Id') === rid);
        const target = relationship && relationship.getAttribute('Target');
        let path = null;
        if (target) {
          const parts = [];
          for (const part of (target.startsWith('/') ? target.slice(1) : 'xl/' + target).split('/')) {
            if (part === '..') parts.pop();
            else if (part && part !== '.') parts.push(part);
          }
          path = parts.join('/');
        }
        sheets.push({
          name: sheet.getAttribute('name'),
          visible: !['hidden', 'veryHidden'].includes(sheet.getAttribute('state')),
          path
        });
      }
    }
    if (!sheets.length) {
      for (const path of Object.keys(files).filter((n) => n.startsWith('xl/worksheets/')).sort())
        sheets.push({ name: path.split('/').pop(), visible: true, path });
    }
    let sheetIndex = typeof selection === 'number' ? selection
      : typeof selection === 'string' ? sheets.findIndex((sheet) => sheet.name === selection)
        : sheets.findIndex((sheet) => sheet.visible);
    if (sheetIndex < 0 || !sheets[sheetIndex] || !sheets[sheetIndex].visible)
      sheetIndex = sheets.findIndex((sheet) => sheet.visible);
    const sheetPath = sheets[sheetIndex] && sheets[sheetIndex].path;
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
    let hiddenRows = 0;
    for (const r of sheet.getElementsByTagName('row')) {
      const idx = parseInt(r.getAttribute('r'), 10) - 1;
      if (isHiddenRow(r.getAttribute('hidden'))) {
        rows[isNaN(idx) ? rows.length : idx] = [];
        hiddenRows++;
        continue;
      }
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
    const merges = Array.from(sheet.getElementsByTagName('mergeCell'))
      .map((cell) => mergeRange(cell.getAttribute('ref') || ''))
      .filter(Boolean);
    Object.defineProperty(rows, 'hiddenRows', { value: hiddenRows });
    Object.defineProperties(rows, {
      merges: { value: merges },
      sheetNames: { value: sheets.map((sheet) => sheet.name) },
      sheetVisibility: { value: sheets.map((sheet) => sheet.visible) },
      sheetIndex: { value: sheetIndex }
    });
    return rows;
  }

  root.TradeDocXlsx = { readXlsx, formatReportXlsx, MAX_ENTRY_SIZE, isEntrySizeAllowed, isHiddenRow };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocXlsx;
})(globalThis);
