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
    const letters = ref.replace(/[0-9]/g, '').toUpperCase();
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

  const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function decodeXml(text) {
    if (!text.includes('&')) return text;
    return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, ent) => {
      if (ent[0] !== '#') return XML_ENTITIES[ent];
      const code = ent[1] === 'x' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    });
  }
  const localName = (name) => {
    const colon = name.indexOf(':');
    return colon >= 0 ? name.slice(colon + 1) : name;
  };

  // Minimal strict XML parser so .xlsx reading works identically in browsers and Node.
  function parseXml(xml, label) {
    const fail = (reason) => new Error(`Invalid XML in ${label || 'workbook'}: ${reason}`);
    if (typeof xml !== 'string') throw fail('empty content.');
    const s = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
    const len = s.length, stack = [];
    let root = null, i = 0;
    while (i < len) {
      const lt = s.indexOf('<', i);
      if (lt < 0) {
        if (s.slice(i).trim()) throw fail('unexpected text outside root element.');
        break;
      }
      if (lt > i) {
        const text = s.slice(i, lt);
        if (stack.length) stack[stack.length - 1].children.push(decodeXml(text));
        else if (text.trim()) throw fail('unexpected text outside root element.');
      }
      if (s.startsWith('<!--', lt)) {
        const end = s.indexOf('-->', lt + 4);
        if (end < 0) throw fail('unclosed comment.');
        i = end + 3;
        continue;
      }
      if (s.startsWith('<![CDATA[', lt)) {
        const end = s.indexOf(']]>', lt + 9);
        if (end < 0 || !stack.length) throw fail('invalid CDATA section.');
        stack[stack.length - 1].children.push(s.slice(lt + 9, end));
        i = end + 3;
        continue;
      }
      if (s.startsWith('<?', lt)) {
        const end = s.indexOf('?>', lt + 2);
        if (end < 0) throw fail('unclosed processing instruction.');
        i = end + 2;
        continue;
      }
      if (s.startsWith('<!', lt)) throw fail('unsupported XML declaration.');
      if (s[lt + 1] === '/') {
        const gt = s.indexOf('>', lt + 2);
        if (gt < 0) throw fail('unclosed closing tag.');
        const closeName = s.slice(lt + 2, gt).replace(/\s+$/, '');
        const top = stack.pop();
        if (!top || top.rawName !== closeName) throw fail(`mismatched closing tag </${closeName}>.`);
        i = gt + 1;
        continue;
      }
      let p = lt + 1;
      while (p < len && !/[\s/>]/.test(s[p])) p++;
      const rawName = s.slice(lt + 1, p);
      if (!rawName || !/^[A-Za-z_][\w:.-]*$/.test(rawName)) throw fail('invalid tag name.');
      const attrs = Object.create(null);
      let selfClosing = false;
      while (true) {
        while (p < len && /\s/.test(s[p])) p++;
        if (p >= len) throw fail(`unclosed tag <${rawName}>.`);
        if (s[p] === '>') { p++; break; }
        if (s[p] === '/' && s[p + 1] === '>') { selfClosing = true; p += 2; break; }
        const aStart = p;
        while (p < len && !/[\s=/>]/.test(s[p])) p++;
        const aName = s.slice(aStart, p);
        if (!aName) throw fail(`invalid attribute in <${rawName}>.`);
        while (p < len && /\s/.test(s[p])) p++;
        if (s[p] !== '=') throw fail(`missing "=" for attribute ${aName}.`);
        p++;
        while (p < len && /\s/.test(s[p])) p++;
        const quote = s[p];
        if (quote !== '"' && quote !== "'") throw fail(`unquoted attribute ${aName}.`);
        p++;
        const vEnd = s.indexOf(quote, p);
        if (vEnd < 0) throw fail(`unclosed attribute ${aName}.`);
        const rawVal = s.slice(p, vEnd);
        if (rawVal.includes('<')) throw fail(`invalid attribute value for ${aName}.`);
        const aVal = decodeXml(rawVal);
        attrs[aName] = aVal;
        const local = localName(aName);
        if (local !== aName && !(local in attrs)) attrs[local] = aVal;
        p = vEnd + 1;
      }
      const node = { rawName, tag: localName(rawName), attrs, children: [] };
      if (stack.length) stack[stack.length - 1].children.push(node);
      else {
        if (root) throw fail('multiple root elements.');
        root = node;
      }
      if (!selfClosing) stack.push(node);
      i = p;
    }
    if (stack.length) throw fail(`unclosed tag <${stack[stack.length - 1].rawName}>.`);
    if (!root) throw fail('missing root element.');
    return root;
  }

  const child = (node, tag) => node.children.find((c) => typeof c !== 'string' && c.tag === tag) || null;
  const children = (node, tag) => node.children.filter((c) => typeof c !== 'string' && (!tag || c.tag === tag));
  function textOf(node) {
    let out = '';
    for (const c of node.children) out += typeof c === 'string' ? c : textOf(c);
    return out;
  }
  function richTextOf(node) {
    let out = '';
    for (const c of node.children) {
      if (typeof c === 'string' || c.tag === 'rPh') continue; // skip phonetic ruby text
      out += c.tag === 't' ? textOf(c) : richTextOf(c);
    }
    return out;
  }

  const BUILTIN_PERCENT = new Set([9, 10]);
  const BUILTIN_DATE = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
  function formatCodeKind(code) {
    if (typeof code !== 'string') return null;
    const clean = code.split(';')[0]
      .replace(/\\./g, '')
      .replace(/"[^"]*"/g, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/[_*]./g, '');
    if (clean.includes('%')) return 'percent';
    if (/[yd]|mmm/i.test(clean)) return 'date';
    return null;
  }
  function formatKind(numFmtId, customFormats) {
    const code = customFormats.get(numFmtId);
    if (code != null) return formatCodeKind(code);
    if (BUILTIN_PERCENT.has(numFmtId)) return 'percent';
    if (BUILTIN_DATE.has(numFmtId)) return 'date';
    return null;
  }
  function parseStyleKinds(styles) {
    if (!styles) return [];
    if (styles.tag !== 'styleSheet') throw new Error('Invalid styles XML in this .xlsx file.');
    const customFormats = new Map();
    const numFmts = child(styles, 'numFmts');
    if (numFmts) {
      for (const nf of children(numFmts, 'numFmt')) {
        const id = parseInt(nf.attrs.numFmtId, 10);
        if (!isNaN(id) && nf.attrs.formatCode != null) customFormats.set(id, nf.attrs.formatCode);
      }
    }
    const cellXfs = child(styles, 'cellXfs');
    if (!cellXfs) return [];
    return children(cellXfs, 'xf').map((xf) => {
      const id = parseInt(xf.attrs.numFmtId, 10);
      return isNaN(id) ? null : formatKind(id, customFormats);
    });
  }
  function excelDateToIso(serial, date1904) {
    if (!Number.isFinite(serial) || serial < (date1904 ? 0 : 1) || serial >= 2958466) return null;
    const days = Math.floor(serial + 1e-9);
    const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, days < 60 ? 31 : 30);
    const d = new Date(base + days * 86400000);
    return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }

  // Pure XML-entries reader (strings or Uint8Arrays), testable directly in Node.
  function readXlsxFiles(files, selection) {
    const dec = new TextDecoder();
    const parse = (name) => {
      const raw = files[name];
      if (raw == null) return null;
      return parseXml(typeof raw === 'string' ? raw : dec.decode(raw), name);
    };

    const sheets = [];
    const wb = parse('xl/workbook.xml'), rels = parse('xl/_rels/workbook.xml.rels');
    let date1904 = false;
    if (wb) {
      if (wb.tag !== 'workbook') throw new Error('Invalid workbook XML in this .xlsx file.');
      const wbPr = child(wb, 'workbookPr');
      date1904 = !!(wbPr && isHiddenRow(wbPr.attrs.date1904));
    }
    if (rels && rels.tag !== 'Relationships') throw new Error('Invalid workbook relationships XML in this .xlsx file.');
    if (wb && rels) {
      const relationships = children(rels, 'Relationship');
      const sheetsNode = child(wb, 'sheets');
      if (!sheetsNode) throw new Error('Workbook XML is missing sheets.');
      for (const sheet of children(sheetsNode, 'sheet')) {
        const rid = sheet.attrs['r:id'] || sheet.attrs.id;
        const relationship = relationships.find((r) => r.attrs.Id === rid);
        const target = relationship && relationship.attrs.Target;
        let path = null;
        if (target) {
          const norm = target.replace(/\\/g, '/');
          const parts = [];
          for (const part of (norm.startsWith('/') ? norm.slice(1) : 'xl/' + norm).split('/')) {
            if (part === '..') parts.pop();
            else if (part && part !== '.') parts.push(part);
          }
          path = parts.join('/');
        }
        sheets.push({
          name: sheet.attrs.name || '',
          visible: !['hidden', 'veryHidden'].includes(sheet.attrs.state),
          path
        });
      }
    }
    if (!sheets.length) {
      for (const path of Object.keys(files).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/i.test(n)).sort())
        sheets.push({ name: path.split('/').pop(), visible: true, path });
    }
    let sheetIndex = typeof selection === 'number' ? selection
      : typeof selection === 'string' ? sheets.findIndex((sheet) => sheet.name === selection)
        : sheets.findIndex((sheet) => sheet.visible);
    if (sheetIndex < 0 || !sheets[sheetIndex] || !sheets[sheetIndex].visible)
      sheetIndex = sheets.findIndex((sheet) => sheet.visible);
    const sheetPath = sheets[sheetIndex] && sheets[sheetIndex].path;
    if (!sheetPath) throw new Error('No worksheet found in this file.');

    const styleKinds = parseStyleKinds(parse('xl/styles.xml'));
    const strings = [];
    const ss = parse('xl/sharedStrings.xml');
    if (ss) {
      if (ss.tag !== 'sst') throw new Error('Invalid shared strings XML in this .xlsx file.');
      for (const si of children(ss, 'si')) strings.push(richTextOf(si));
    }

    const sheet = parse(sheetPath);
    if (!sheet) throw new Error(`Worksheet XML is missing: ${sheetPath}`);
    const sheetData = child(sheet, 'sheetData');
    if (sheet.tag !== 'worksheet' || !sheetData) throw new Error('Worksheet XML is missing sheetData.');

    const rows = [];
    let hiddenRows = 0, unreadableCells = 0;
    for (const r of children(sheetData, 'row')) {
      const idx = parseInt(r.attrs.r, 10) - 1;
      const rowPos = idx >= 0 ? idx : rows.length;
      if (isHiddenRow(r.attrs.hidden)) {
        rows[rowPos] = [];
        hiddenRows++;
        continue;
      }
      const row = [];
      for (const c of children(r, 'c')) {
        const ref = c.attrs.r;
        const col = ref ? colIndex(ref) : row.length;
        const type = c.attrs.t;
        const f = child(c, 'f'), v = child(c, 'v');
        const raw = v ? textOf(v) : '';
        let val = '';
        if (type === 'e') {
          unreadableCells++;
        } else if (f && (!v || (type !== 'str' && raw.trim() === ''))) {
          unreadableCells++;
        } else if (type === 's') {
          if (!ss) throw new Error('Shared strings XML is missing from this .xlsx file.');
          const sIdx = v ? parseInt(raw, 10) : NaN;
          val = Number.isInteger(sIdx) && sIdx >= 0 && sIdx < strings.length ? strings[sIdx] : '';
        } else if (type === 'inlineStr') {
          const is = child(c, 'is');
          val = is ? richTextOf(is) : richTextOf(c);
        } else if (type === 'b') {
          val = v ? (raw.trim() === '1' || raw.trim().toLowerCase() === 'true') : '';
        } else if (type === 'str' || type === 'd') {
          val = v ? raw : '';
        } else if (v && raw.trim() !== '') {
          const n = Number(raw);
          if (isNaN(n)) {
            val = raw;
          } else {
            const styleIdx = c.attrs.s != null ? parseInt(c.attrs.s, 10) : -1;
            const kind = styleIdx >= 0 ? styleKinds[styleIdx] : null;
            if (kind === 'date') val = excelDateToIso(n, date1904) ?? n;
            else if (kind === 'percent') val = `${Number((n * 100).toPrecision(12))}%`;
            else val = n;
          }
        }
        row[col] = val;
      }
      for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = '';
      rows[rowPos] = row;
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    const mergeCells = child(sheet, 'mergeCells');
    const merges = mergeCells
      ? children(mergeCells, 'mergeCell').map((cell) => mergeRange(cell.attrs.ref || '')).filter(Boolean)
      : [];
    Object.defineProperty(rows, 'hiddenRows', { value: hiddenRows });
    Object.defineProperties(rows, {
      unreadableCells: { value: unreadableCells },
      merges: { value: merges },
      sheetNames: { value: sheets.map((sheet) => sheet.name) },
      sheetVisibility: { value: sheets.map((sheet) => sheet.visible) },
      sheetIndex: { value: sheetIndex }
    });
    return rows;
  }

  async function readXlsx(arrayBuffer, selection) {
    const files = await unzip(arrayBuffer, (n) =>
      n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || n === 'xl/sharedStrings.xml' || n === 'xl/styles.xml' || /^xl\/worksheets\/[^/]+\.xml$/i.test(n));
    return readXlsxFiles(files, selection);
  }

  function readXlsWorkbook(wb, X, selection) {
    const sheetVisibility = wb.SheetNames.map((name, i) => !(wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[i] && wb.Workbook.Sheets[i].Hidden));
    let sheetIndex = typeof selection === 'number' ? selection
      : typeof selection === 'string' ? wb.SheetNames.indexOf(selection)
        : sheetVisibility.findIndex(Boolean);
    if (sheetIndex < 0 || !wb.SheetNames[sheetIndex] || !sheetVisibility[sheetIndex])
      sheetIndex = sheetVisibility.findIndex(Boolean);
    const ws = wb.Sheets[wb.SheetNames[sheetIndex]];
    if (!ws) throw new Error('No worksheet found in this file.');
    const date1904 = !!(wb.Workbook && wb.Workbook.WBProps && wb.Workbook.WBProps.date1904);
    const range = ws['!ref'] ? X.utils.decode_range(ws['!ref']) : null;
    const firstRow = range ? range.s.r : 0;
    const firstCol = range ? range.s.c : 0;
    const rows = [];
    let hiddenRows = 0, unreadableCells = 0;
    if (range) {
      for (let r = range.s.r; r <= range.e.r; r++) {
        const info = ws['!rows'] && ws['!rows'][r];
        if (info && info.hidden) {
          rows.push([]);
          hiddenRows++;
          continue;
        }
        const row = [];
        for (let c = range.s.c; c <= range.e.c; c++) {
          const cell = ws[X.utils.encode_cell({ r, c })];
          let val = '';
          if (!cell) {
            val = '';
          } else if (cell.t === 'e') {
            unreadableCells++;
          } else if (cell.f != null && (cell.v === undefined || cell.v === null || (cell.t !== 's' && String(cell.v).trim() === ''))) {
            unreadableCells++;
          } else if (cell.t === 'd' && cell.v instanceof Date && !isNaN(cell.v)) {
            val = `${String(cell.v.getUTCFullYear()).padStart(4, '0')}-${String(cell.v.getUTCMonth() + 1).padStart(2, '0')}-${String(cell.v.getUTCDate()).padStart(2, '0')}`;
          } else if (cell.t === 'n' && typeof cell.v === 'number') {
            const kind = typeof cell.z === 'number' ? formatKind(cell.z, new Map()) : formatCodeKind(cell.z);
            if (kind === 'date') val = excelDateToIso(cell.v, date1904) ?? cell.v;
            else if (kind === 'percent') val = `${Number((cell.v * 100).toPrecision(12))}%`;
            else val = cell.v;
          } else if (cell.t === 'b') {
            val = Boolean(cell.v);
          } else if (cell.v != null) {
            val = String(cell.v);
          }
          row.push(val);
        }
        rows.push(row);
      }
    }
    const merges = (ws['!merges'] || []).map((merge) => ({
      r0: merge.s.r - firstRow, c0: merge.s.c - firstCol,
      r1: merge.e.r - firstRow, c1: merge.e.c - firstCol
    }));
    Object.defineProperty(rows, 'hiddenRows', { value: hiddenRows });
    Object.defineProperties(rows, {
      unreadableCells: { value: unreadableCells },
      merges: { value: merges },
      sheetNames: { value: wb.SheetNames.slice() },
      sheetVisibility: { value: sheetVisibility },
      sheetIndex: { value: sheetIndex }
    });
    return rows;
  }

  root.TradeDocXlsx = { readXlsx, readXlsxFiles, readXlsWorkbook, formatReportXlsx, MAX_ENTRY_SIZE, isEntrySizeAllowed, isHiddenRow };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocXlsx;
})(globalThis);
