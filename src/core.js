// TradeDoc Diff — comparison core. Pure functions, no DOM. Works in the browser and in Node.
(function (root) {
  'use strict';

  // Canonical fields and the header names that commonly mean them.
  const FIELDS = {
    sku: ['sku', 'item', 'item no', 'item number', 'item code', 'part', 'part no', 'part number', 'article', 'article no', 'product code', 'code', 'ref', 'reference', 'model', 'style', 'style no'],
    description: ['description', 'desc', 'description of goods', 'goods description', 'product', 'product name', 'item description', 'commodity', 'goods'],
    hs_code: ['hs', 'hs code', 'hscode', 'hts', 'hts code', 'tariff', 'tariff code', 'commodity code', 'customs code', 'gtip', 'taric'],
    quantity: ['qty', 'quantity', 'pcs', 'pieces', 'units', 'qty pcs', 'quantity pcs', 'total qty', 'amount pcs'],
    unit: ['unit', 'uom', 'unit of measure', 'units of measure'],
    cartons: ['cartons', 'ctns', 'ctn', 'packages', 'pkgs', 'no of packages', 'number of packages', 'boxes', 'cases', 'carton qty'],
    net_weight: ['net weight', 'net wt', 'nw', 'n w', 'net', 'net kg', 'net weight kg', 'total net weight'],
    gross_weight: ['gross weight', 'gross wt', 'gw', 'g w', 'gross', 'gross kg', 'gross weight kg', 'total gross weight'],
    unit_price: ['unit price', 'price', 'price unit', 'unit cost', 'rate', 'price per unit', 'unit value'],
    amount: ['amount', 'total', 'total amount', 'value', 'total value', 'line total', 'extended price', 'subtotal'],
    origin: ['origin', 'country of origin', 'coo', 'made in', 'origin country']
  };

  const FIELD_LABELS = {
    sku: 'Item / SKU', description: 'Description', hs_code: 'HS code', quantity: 'Quantity', unit: 'Unit',
    cartons: 'Cartons', net_weight: 'Net weight', gross_weight: 'Gross weight', unit_price: 'Unit price',
    amount: 'Amount', origin: 'Origin'
  };

  // Fields compared between the two documents when both have them.
  const COMPARE_TEXT = ['description', 'hs_code', 'unit', 'origin'];
  const COMPARE_NUM = ['quantity', 'cartons', 'net_weight', 'gross_weight', 'unit_price', 'amount'];
  const ADDITIVE_NUM = ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount'];
  const MAX_FILE_SIZE = 25 * 1024 * 1024;
  const MAX_PDF_PAGES = 50;

  function normHeader(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/\(.*?\)/g, ' ')          // drop "(kg)", "(pcs)"
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function headerScore(h) {
    const n = normHeader(h);
    if (!n) return null;
    let best = null;
    for (const [field, aliases] of Object.entries(FIELDS)) {
      for (const a of aliases) {
        let score = 0;
        if (n === a) score = 3;
        else if (n.startsWith(a + ' ') || n.endsWith(' ' + a)) score = 2;
        else if (a.length > 3 && n.includes(a)) score = 1;
        if (score && (!best || score > best.score)) best = { field, score };
      }
    }
    return best;
  }

  // Find the header row (documents often have a title block above the table) and map columns.
  function detectTable(rows) {
    let bestRow = -1, bestMap = null, bestHits = 0;
    const limit = Math.min(rows.length, 80);
    for (let r = 0; r < limit; r++) {
      const map = mapColumns(rows[r] || []);
      const hits = Object.keys(map).length;
      if (hits > bestHits) { bestHits = hits; bestRow = r; bestMap = map; }
    }
    if (bestHits < 2) return { headerRow: -1, mapping: {}, headers: [] };
    return { headerRow: bestRow, mapping: bestMap, headers: (rows[bestRow] || []).map(String) };
  }

  function mapColumns(headerCells) {
    const candidates = [];
    headerCells.forEach((h, col) => {
      const s = headerScore(h);
      if (s) candidates.push({ col, field: s.field, score: s.score });
    });
    candidates.sort((a, b) => b.score - a.score || a.col - b.col);
    const map = {}, usedCols = new Set();
    for (const c of candidates) {
      if (map[c.field] != null || usedCols.has(c.col)) continue;
      map[c.field] = c.col; usedCols.add(c.col);
    }
    return map;
  }

  function fillMerged(rows, merges, mapping) {
    const filled = rows.map((row) => Array.isArray(row) ? row.slice() : []);
    let hasNumericMerge = false;
    for (const merge of merges || []) {
      if (!merge || !Number.isInteger(merge.r0) || !Number.isInteger(merge.r1)
        || !Number.isInteger(merge.c0) || !Number.isInteger(merge.c1) || merge.r1 <= merge.r0) continue;
      const covers = (col) => col != null && col >= merge.c0 && col <= merge.c1;
      if (COMPARE_NUM.some((field) => covers(mapping && mapping[field]))) hasNumericMerge = true;
      for (const field of ['sku', 'description', 'hs_code', 'origin', 'unit']) {
        const col = mapping && mapping[field];
        if (!covers(col)) continue;
        const value = filled[merge.r0] && filled[merge.r0][col];
        if (value == null || String(value).trim() === '') continue;
        for (let r = merge.r0 + 1; r <= merge.r1 && r < filled.length; r++) {
          if (r < 0) continue;
          if (filled[r][col] == null || String(filled[r][col]).trim() === '') filled[r][col] = value;
        }
      }
    }
    for (const key of Reflect.ownKeys(rows)) {
      if (key === 'length' || key === 'hasNumericMerge'
        || (typeof key === 'string' && /^(0|[1-9]\d*)$/.test(key))) continue;
      Object.defineProperty(filled, key, Object.getOwnPropertyDescriptor(rows, key));
    }
    Object.defineProperty(filled, 'hasNumericMerge', { value: hasNumericMerge });
    return filled;
  }

  // "1,234.50" / "1.234,50" / "1 234" / "12.5 kg" / "$1,000" -> number
  function parseNumber(v, style) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (v == null) return null;
    let s = String(v).trim();
    if (!s) return null;
    s = s.replace(/[^\d.,\-]/g, '');
    if (!/\d/.test(s)) return null;
    const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
    if (lastDot > -1 && lastComma > -1) {
      if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (lastComma > -1) {
      const parts = s.split(',');
      // "1,234" (thousands) vs "12,5" (decimal)
      if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) s = s.replace(/,/g, '');
      else s = s.replace(',', '.');
    } else if (lastDot > -1) {
      const parts = s.split('.');
      if (parts.length > 2 || (style === 'comma' && parts.length === 2 && parts[1].length === 3)) s = s.replace(/\./g, '');
    }
    const n = parseFloat(s);
    return isFinite(n) ? n : null;
  }

  function normText(v) {
    return String(v == null ? '' : v).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function asciiText(v) {
    return String(v == null ? '' : v).replace(/[İıŞşÇçĞğÜüÖö]/g, (c) => ({
      'İ': 'i', 'ı': 'i', 'Ş': 's', 'ş': 's', 'Ç': 'c', 'ç': 'c',
      'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ö': 'o', 'ö': 'o'
    })[c]).toLowerCase();
  }
  const UNIT_GROUPS = {
    PCS: 'pc pcs piece pieces ad adet ea each unit units nos no nr stk stück u',
    SETS: 'set sets takım',
    PAIRS: 'pr prs pair pairs çift',
    DOZ: 'doz dozen düzine',
    KG: 'kg kgs kilo kilogram kilograms',
    G: 'g gr gram grams',
    LBS: 'lb lbs',
    M: 'm mt mtr mtrs meter metre meters metres',
    M2: 'm2 sqm m²',
    L: 'l lt ltr liter litre litres',
    TON: 't ton tons tonne',
    CTNS: 'ctn ctns carton cartons koli box boxes kutu pkg pkgs package packages'
  };
  const UNIT_CODES = Object.create(null);
  for (const [code, aliases] of Object.entries(UNIT_GROUPS)) {
    for (const alias of aliases.split(' ')) UNIT_CODES[asciiText(alias).replace(/²/g, '2')] = code;
  }
  function canonicalUnit(value) {
    const token = asciiText(value).trim().replace(/²/g, '2').replace(/\.$/, '');
    return UNIT_CODES[token] || UNIT_CODES[token.replace(/s$/, '')] || '';
  }
  const COUNTRY_CODES = Object.create(null);
  const COUNTRY_GROUPS = {
    TR: ['tr', 'tur', 'turkey', 'türkiye', 'turkiye', 'republic of turkey', 'republic of türkiye', 'made in turkey', 'made in türkiye'],
    CN: ['cn', 'chn', 'china', 'prc', 'p.r.c.', "people's republic of china", 'pr china', 'çin'],
    DE: ['de', 'deu', 'germany', 'almanya', 'deutschland', 'federal republic of germany'],
    US: ['us', 'usa', 'u.s.a.', 'united states', 'united states of america', 'abd', 'amerika'],
    GB: ['gb', 'gbr', 'uk', 'u.k.', 'united kingdom', 'great britain', 'england', 'ingiltere', 'birleşik krallık'],
    IT: ['it', 'ita', 'italy', 'italya'],
    FR: ['fr', 'fra', 'france', 'fransa'],
    ES: ['es', 'esp', 'spain', 'ispanya'],
    NL: ['nl', 'nld', 'netherlands', 'holland', 'hollanda'],
    IN: ['in', 'ind', 'india', 'hindistan'],
    BD: ['bd', 'bgd', 'bangladesh', 'bangladeş'],
    VN: ['vn', 'vnm', 'vietnam', 'viet nam'],
    PK: ['pk', 'pak', 'pakistan'],
    EG: ['eg', 'egy', 'egypt', 'mısır'],
    PL: ['pl', 'pol', 'poland', 'polonya'],
    RU: ['ru', 'rus', 'russia', 'rusya'],
    IR: ['ir', 'irn', 'iran'],
    IQ: ['iq', 'irq', 'iraq', 'irak'],
    AE: ['ae', 'are', 'uae', 'united arab emirates', 'bae', 'birleşik arap emirlikleri']
  };
  function countryToken(value) {
    return asciiText(value).replace(/[^a-z0-9]+/g, ' ').trim()
      .replace(/^(?:made\s+in|country\s+of\s+origin)\s+/, '').replace(/\s+/g, '');
  }
  for (const [code, aliases] of Object.entries(COUNTRY_GROUPS)) {
    for (const alias of aliases) COUNTRY_CODES[countryToken(alias)] = code;
  }
  function canonicalOrigin(value) {
    return COUNTRY_CODES[countryToken(value)] || '';
  }
  function normHs(v) {
    return String(v == null ? '' : v).replace(/[^0-9]/g, '');
  }
  function normKey(v) {
    return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  const SUBTOTAL_ROW = /^(?:(?:sub ?total|page total|ara toplam|carried forward|brought forward|nakli yekun)\b|(?:c\/f|b\/f|transfer|devreden)\s*:?\s*$)/i;
  const TOTAL_ROW = /^(grand total|total|totals|sum|toplam|genel toplam)\b/i;
  const TABLE_TOTAL_ROW = /^(sub ?total|grand total|total|totals|sum|toplam)\s*:?\s*$/i;
  const TABLE_SUBTOTAL_ROW = /^sub ?total\s*:?\s*$/i;
  const CHARGE_LINE = /^(?:ocean freight|air freight|shipping cost|handling charge|packing charge|packaging charge|bank charges|banka masrafi|fuel surcharge|documentation fee|doc fee|customs fee|gumruk masrafi|terminal handling|mould charge|mold charge|sample charge|service fee|hizmet bedeli|freight|navlun|shipping|delivery|insurance|sigorta|handling|ambalaj|bank fee|discount|iskonto|indirim|rebate|surcharge|courier|kurye|thc|tooling)(?:charge\b|$|[\s\p{P}])/iu;

  function isChargeLine(item) {
    const text = item.description && String(item.description).trim() ? item.description : item.sku;
    return CHARGE_LINE.test(asciiText(text).replace(/\s+/g, ' ').trim());
  }

  function detectNumberStyle(rows, headerRow, mapping) {
    let commas = 0, dots = 0;
    const cols = Object.keys(mapping || {}).filter((f) => COMPARE_NUM.includes(f)).map((f) => mapping[f]);
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
      if (SUBTOTAL_ROW.test(first)) continue;
      if (TOTAL_ROW.test(first)) break;
      const values = cols.length ? cols.map((c) => row[c]) : row;
      for (const value of values) {
        const s = String(value == null ? '' : value).trim();
        if (/\d[\d.,]*,\d{1,2}(?:\D|$)/.test(s)) commas++;
        if (/\d[\d.,]*\.\d{1,2}(?:\D|$)/.test(s)) dots++;
      }
    }
    return commas > dots ? 'comma' : dots > commas ? 'dot' : null;
  }

  const DECLARED_LABELS = {
    cartons: ['total packages', 'total cartons', 'total ctns', 'total ctn', 'total pkgs', 'total pkg', 'no of packages', 'number of packages'],
    net_weight: ['total net weight', 'total net wt', 'net weight total'],
    gross_weight: ['total gross weight', 'total gross wt', 'gross weight total'],
    quantity: ['total quantity', 'total qty', 'total units', 'total pcs'],
    subtotal: ['subtotal', 'sub total', 'total goods value'],
    total_amount: ['total invoice value', 'invoice total', 'total amount', 'total value'],
    freight: ['freight & insurance', 'freight and insurance', 'freight', 'shipping cost'],
    insurance: ['insurance']
  };
  const TOTAL_FIELDS = ['cartons', 'net_weight', 'gross_weight', 'quantity', 'subtotal', 'total_amount', 'freight', 'insurance'];

  function labelMatch(text, label) {
    const escaped = label.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s.]*');
    return new RegExp('(?:^|[^a-z0-9])' + escaped + '(?=$|[^a-z0-9])', 'i').exec(text);
  }

  function extractAfterLabel(text, match, style) {
    const tail = text.slice(match.index + match[0].length).replace(/^[\s:：#-]+/, '');
    const number = /[-+]?\d[\d.,]*/.exec(tail);
    return number ? parseNumber(number[0], style) : null;
  }

  function extractDeclaredTotals(rows, headerRow, mapping, styleOverride) {
    const totals = {};
    const style = styleOverride || detectNumberStyle(rows, headerRow == null ? -1 : headerRow, mapping || {});
    const tableSubtotalRows = [];
    const tableFinalRows = [];
    if (mapping) {
      for (let r = headerRow + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
        if (!TABLE_TOTAL_ROW.test(first)) continue;
        (TABLE_SUBTOTAL_ROW.test(first) ? tableSubtotalRows : tableFinalRows).push(row);
      }
    }
    const tableValues = (tableRows) => {
      const values = {};
      const fieldMap = { cartons: 'cartons', net_weight: 'net_weight', gross_weight: 'gross_weight', quantity: 'quantity', amount: 'subtotal' };
      for (const row of tableRows) {
        for (const [field, target] of Object.entries(fieldMap)) {
          if (mapping[field] != null) {
            const n = parseNumber(row[mapping[field]], style);
            if (n != null) values[target] = n;
          }
        }
      }
      return values;
    };
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = row.find((c) => String(c == null ? '' : c).trim() !== '');
      const firstText = String(first == null ? '' : first).trim();
      const repeatedSubtotal = tableSubtotalRows.length > 1 && TABLE_SUBTOTAL_ROW.test(firstText);
      const text = row.map((c) => String(c == null ? '' : c)).join(' ').trim();
      if (!text) continue;
      for (const field of TOTAL_FIELDS) {
        if (field === 'subtotal' && repeatedSubtotal) continue;
        if (totals[field] != null) continue;
        const labels = DECLARED_LABELS[field];
        for (const label of labels) {
          const match = labelMatch(text, label);
          if (!match) continue;
          const n = extractAfterLabel(text, match, style);
          if (n != null) { totals[field] = n; break; }
        }
      }
    }
    Object.assign(totals, tableValues(tableFinalRows));
    if (tableSubtotalRows.length === 1) {
      for (const [field, value] of Object.entries(tableValues(tableSubtotalRows)))
        if (totals[field] == null) totals[field] = value;
    }
    if (totals.total_amount == null && totals.subtotal != null) totals.amount = totals.subtotal;
    else if (totals.total_amount != null) totals.amount = totals.total_amount;
    return totals;
  }

  const REFERENCE_LABELS = {
    invoice_number: ['ref invoice no', 'ref invoice number', 'invoice no', 'invoice number', 'invoice #'],
    purchase_order: ['purchase order number', 'purchase order no', 'purchase order #', 'po number', 'po no', 'po #', 'purchase order'],
    transport_reference: ['air waybill', 'awb no', 'awb number', 'awb', 'bill of lading', 'b/l no', 'bl no', 'b/l number', 'bl number']
  };

  function extractReferences(rows, headerRow) {
    const refs = {};
    for (const row of rows) {
      const cells = (row || []).map((c) => String(c == null ? '' : c).trim()).filter(Boolean);
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        for (const [field, labels] of Object.entries(REFERENCE_LABELS)) {
          if (refs[field]) continue;
          for (const label of labels) {
            const match = labelMatch(cell, label);
            if (!match) continue;
            let value = cell.slice(match.index + match[0].length).replace(/^[\s:：#-]+/, '').trim();
            if (!value) value = cells[i + 1] || '';
            if (value) refs[field] = value.replace(/^[\s:：#-]+/, '').trim();
            break;
          }
        }
      }
    }
    return refs;
  }

  function unitIn(value) {
    const text = String(value == null ? '' : value).trim();
    const direct = canonicalUnit(text);
    if (direct) return direct;
    const match = /^[+-]?(?:\d+(?:[,.]\d+)*|[,.]\d+)\s*([A-Za-zİıŞşÇçĞğÜüÖö²]+\.?)$/u.exec(text);
    return match ? canonicalUnit(match[1]) : '';
  }

  // Turn raw rows into line items using the mapping. Stops at the final totals row.
  function extractItems(rows, headerRow, mapping, rowRefs, styleOverride) {
    const items = [];
    const style = styleOverride || detectNumberStyle(rows, headerRow, mapping);
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const get = (f) => (mapping[f] != null ? row[mapping[f]] : undefined);
      const first = row.find((c) => String(c == null ? '' : c).trim() !== '');
      if (first === undefined) continue;                       // blank line
      const label = String(first).trim();
      if (SUBTOTAL_ROW.test(label)) continue;
      if (TOTAL_ROW.test(label)) break;                         // totals block
      const item = { row: r + 1 };
      for (const f of Object.keys(mapping)) {
        const raw = get(f);
        if (f === 'hs_code' && typeof raw === 'number') item[f] = hsFromNumber(raw);
        else item[f] = COMPARE_NUM.includes(f) ? parseNumber(raw, style) : (raw == null ? '' : String(raw).trim());
      }
      item._units = {
        quantity: unitIn(get('quantity')) || unitIn(item.unit),
        cartons: unitIn(get('cartons')),
        net_weight: unitIn(get('net_weight')),
        gross_weight: unitIn(get('gross_weight'))
      };
      // A line item needs an identifier or a quantity, and at least one number.
      // Notes under a table ("Country of origin: Turkey", "Marks: ...") have no numbers and are skipped.
      const hasId = (item.sku && item.sku !== '') || (item.description && item.description !== '');
      if (!hasId && item.quantity == null) continue;
      if (!COMPARE_NUM.some((f) => item[f] != null)) continue;
      if (rowRefs && rowRefs[r]) item.row = rowRefs[r]; // PDFs: { page, line }
      items.push(item);
    }
    return items;
  }

  function hasAmbiguousNumbers(rows, headerRow, mapping) {
    if (detectNumberStyle(rows, headerRow, mapping)) return false;
    const cols = Object.keys(mapping || {}).filter((f) => COMPARE_NUM.includes(f)).map((f) => mapping[f]);
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
      if (SUBTOTAL_ROW.test(first)) continue;
      if (TOTAL_ROW.test(first)) break;
      const values = cols.length ? cols.map((c) => row[c]) : row;
      if (values.some((v) => /^\s*\d{1,3}(?:\.\d{3})+\s*$/.test(String(v == null ? '' : v)))) return true;
    }
    return false;
  }

  function clearDocument(state, which) {
    state[which] = null;
    return state;
  }

  const isFileSizeAllowed = (size) => Number.isFinite(size) && size <= MAX_FILE_SIZE;
  const isPdfPageCountAllowed = (count) => Number.isInteger(count) && count > 0 && count <= MAX_PDF_PAGES;
  function summaryState(result) {
    const issues = (result.issues || []).filter((issue) => issue.severity === 'error' || issue.severity === 'warning').length;
    const notices = (result.notices || []).filter((notice) => notice.code !== 'charge_line').length;
    return {
      state: issues ? 'issues' : notices ? 'incomplete' : 'clean',
      issues, notices, noticeSummary: issues ? 'count' : notices ? 'no_diff' : 'none'
    };
  }

  // Excel stores "6109.10" as the number 6109.1 and "0101.21" as 101.21. Restore the digits.
  function hsFromNumber(n) {
    const [int, dec = ''] = String(n).split('.');
    if (!dec) return int.length % 2 ? '0' + int : int;
    const heading = int.padStart(4, '0');
    const sub = dec.length % 2 ? dec + '0' : dec;
    return heading + '.' + sub;
  }

  function closeEnough(a, b, tolPct) {
    if (a == null || b == null) return true;
    const diff = Math.abs(a - b);
    if (diff < 1e-9) return true;
    const base = Math.max(Math.abs(a), Math.abs(b));
    return diff <= base * (tolPct / 100) + 1e-9;
  }

  function sum(items, f) {
    let s = 0, any = false;
    for (const it of items) if (it[f] != null && typeof it[f] === 'number') { s += it[f]; any = true; }
    return any ? Math.round(s * 1000) / 1000 : null;
  }

  // Choose how to pair lines: by SKU, else by description, else by line order.
  function chooseKey(a, b) {
    const lineNumberSkus = (items) => {
      const goods = items.filter((it) => !isChargeLine(it));
      return goods.length && goods.every((it, i) =>
        /^\d+$/.test(String(it.sku || '').trim()) && Number(it.sku) === i + 1);
    };
    if (lineNumberSkus(a) && lineNumberSkus(b) && a.every((it) => it.description) && b.every((it) => it.description)) return 'description';
    const ok = (items, f) => items.length && items.every((it) => normKey(it[f]) !== '');
    if (ok(a, 'sku') && ok(b, 'sku')) return 'sku';
    if (ok(a, 'description') && ok(b, 'description')) return 'description';
    return 'order';
  }

  function keyOf(it, key, idx) {
    if (key === 'order') return '#' + idx;
    return normKey(it[key]);
  }

  /**
   * Compare an invoice and a packing list.
   * @returns {{key, pairs, issues, totals}}
   */
  function compare(invoice, packing, opts) {
    const tolPct = (opts && opts.weightTolerancePct != null) ? opts.weightTolerancePct : 0.5;
    const key = chooseKey(invoice, packing);
    const issues = [];
    const notices = [];
    const add = (severity, code, params, ref) => issues.push({ severity, type: code, code, params, message: MESSAGES.en(code, params), ref: ref || null });
    const note = (code, params) => notices.push({ severity: 'info', type: code, code, params, message: MESSAGES.en(code, params), ref: null });
    const freeOfCharge = /(?:^|[^a-z0-9])(?:foc|f\.o\.c\.|free of charge|no commercial value|ncv|bedelsiz|ücretsiz|sample|numune)(?:$|[^a-z0-9])/i;
    for (const [doc, lines] of [['invoice', invoice], ['packing', packing]]) {
      for (const line of lines) {
        if (isChargeLine(line)) continue;
        const freeText = `${line.description || ''} ${line.sku || ''}`;
        for (const field of ['quantity', 'net_weight', 'gross_weight', 'unit_price', 'amount']) {
          const value = line[field];
          if (typeof value !== 'number' || !Number.isFinite(value) || value > 0) continue;
          if ((field === 'unit_price' || field === 'amount') && freeOfCharge.test(freeText)) continue;
          add('warning', 'nonpositive_value', { doc, row: line.row, field, value });
        }
      }
    }
    for (const doc of new Set((opts && opts.mergedNumericDocs) || []))
      note('merged_numeric_cells', { doc });

    // Group by key (the same SKU can appear on several lines).
    const group = (items) => {
      const m = new Map();
      items.forEach((it, i) => {
        const k = keyOf(it, key, i);
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(it);
      });
      return m;
    };
    const ga = group(invoice), gb = group(packing);
    const keys = [...new Set([...ga.keys(), ...gb.keys()])];
    const pairs = [];

    for (const k of keys) {
      const la = ga.get(k) || [], lb = gb.get(k) || [];
      const merge = (lines) => {
        if (!lines.length) return null;
        const out = Object.assign({}, lines[0]);
        for (const f of ADDITIVE_NUM) out[f] = lines.some((l) => l[f] != null) ? sum(lines, f) : null;
        out._units = Object.assign({}, lines[0]._units || {});
        out.rows = lines.map((l) => l.row);
        return out;
      };
      const a = merge(la), b = merge(lb);
      const any = a || b;
      let label = any[key === 'order' ? 'description' : key] || any.sku || any.description || k;
      if (key === 'sku' && any.description) label += ' · ' + any.description;
      const pair = { key: k, label: String(label), invoice: a, packing: b, diffs: {} };
      pairs.push(pair);

      for (const [doc, lines] of [['invoice', la], ['packing', lb]]) {
        const prices = new Set(lines.map((line) => line.unit_price).filter((price) => price != null));
        if (prices.size > 1) add('warning', 'mixed_unit_price', { label: String(label), doc }, k);
        const hsCodes = new Map();
        const origins = new Map();
        for (const line of lines) {
          const hs = line.hs_code;
          const hsDigits = normHs(hs);
          if (hsDigits && !hsCodes.has(hsDigits)) hsCodes.set(hsDigits, String(hs));
          const origin = line.origin;
          const originText = normText(origin);
          const originKey = canonicalOrigin(origin) || originText;
          if (originText && !origins.has(originKey)) origins.set(originKey, String(origin));
        }
        const hsValues = [...hsCodes.values()];
        if (hsValues.some((value, i) => hsValues.slice(i + 1).some((other) => !hsSame(value, other))))
          add('error', 'mixed_hs_code', { label: String(label), doc, values: hsValues }, k);
        const originValues = [...origins.values()];
        if (originValues.length > 1)
          add('warning', 'mixed_origin', { label: String(label), doc, values: originValues }, k);
      }

      if (!a) { add('error', 'missing_on_invoice', { label: String(label), rows: b.rows }, k); continue; }
      if (!b) {
        const chargeLines = la.filter(isChargeLine);
        const goodsLines = la.filter((line) => !isChargeLine(line));
        for (const line of chargeLines)
          note('charge_line', { label: String(line.description || line.sku || label) });
        if (goodsLines.length)
          add('error', 'missing_on_packing', { label: String(label), rows: goodsLines.map((line) => line.row) }, k);
        continue;
      }

      for (const f of COMPARE_NUM) {
        if (a[f] == null || b[f] == null) continue;
        const ua = a._units && a._units[f], ub = b._units && b._units[f];
        if (ua && ub && ua !== ub && ['quantity', 'net_weight', 'gross_weight'].includes(f)) {
          pair.diffs[f] = true;
          add('warning', 'units_differ', { label: String(label), aUnit: ua, bUnit: ub }, k);
          continue;
        }
        const isWeight = f === 'net_weight' || f === 'gross_weight';
        const same = isWeight ? closeEnough(a[f], b[f], tolPct) : closeEnough(a[f], b[f], 0);
        if (!same) {
          pair.diffs[f] = true;
          add(f === 'quantity' || f === 'cartons' ? 'error' : 'warning', 'num_mismatch', { label: String(label), field: f, a: a[f], b: b[f] }, k);
        }
      }
      for (const f of COMPARE_TEXT) {
        if (key === f) continue;
        if (f === 'unit' && a._units && b._units && a._units.quantity && b._units.quantity && a._units.quantity !== b._units.quantity) continue;
        const va = a[f], vb = b[f];
        if (va == null || vb == null || va === '' || vb === '') continue;
        const unitA = f === 'unit' ? unitIn(va) : '';
        const unitB = f === 'unit' ? unitIn(vb) : '';
        const originA = f === 'origin' ? canonicalOrigin(va) : '';
        const originB = f === 'origin' ? canonicalOrigin(vb) : '';
        const same = f === 'hs_code' ? hsSame(va, vb)
          : f === 'unit' && unitA && unitB ? unitA === unitB
            : f === 'origin' && originA && originB ? originA === originB
              : normText(va) === normText(vb);
        if (!same) {
          pair.diffs[f] = true;
          add(f === 'hs_code' ? 'error' : 'warning', 'text_mismatch', { label: String(label), field: f, a: va, b: vb }, k);
        }
      }
    }

    // Checks inside each document.
    invoice.forEach((it) => {
      if (it.quantity != null && it.unit_price != null && it.amount != null) {
        const expect = Math.round(it.quantity * it.unit_price * 100) / 100;
        if (Math.abs(expect - it.amount) > 0.011 + Math.abs(expect) * 0.0001)
          add('warning', 'math', { row: it.row, qty: it.quantity, price: it.unit_price, expect, amount: it.amount });
      }
      if (it.hs_code != null && it.hs_code !== '') checkHs(it.hs_code, 'invoice', it.row, add);
    });
    packing.forEach((it) => {
      if (it.net_weight != null && it.gross_weight != null && it.net_weight > it.gross_weight)
        add('error', 'net_gt_gross', { row: it.row, net: it.net_weight, gross: it.gross_weight });
      if (it.hs_code != null && it.hs_code !== '') checkHs(it.hs_code, 'packing', it.row, add);
    });

    const totals = {};
    const declared = (opts && opts.declaredTotals) || {};
    const lineTotals = {};
    for (const f of ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount']) {
      const invoiceLines = f === 'amount' ? invoice : invoice.filter((line) => !isChargeLine(line));
      const packingLines = f === 'amount' ? packing : packing.filter((line) => !isChargeLine(line));
      lineTotals[f] = { invoice: sum(invoiceLines, f), packing: sum(packingLines, f) };
      const declaredField = f === 'amount' ? 'amount' : f;
      totals[f] = {
        invoice: lineTotals[f].invoice != null ? lineTotals[f].invoice : declared.invoice && declared.invoice[declaredField] != null ? declared.invoice[declaredField] : null,
        packing: lineTotals[f].packing != null ? lineTotals[f].packing : declared.packing && declared.packing[declaredField] != null ? declared.packing[declaredField] : null
      };
    }

    for (const f of ['cartons', 'net_weight', 'gross_weight', 'quantity']) {
      const invDeclared = declared.invoice && declared.invoice[f];
      const packDeclared = declared.packing && declared.packing[f];
      const invLine = lineTotals[f].invoice, packLine = lineTotals[f].packing;
      if (invDeclared != null && (packDeclared != null || packLine != null) && (invLine == null || packLine == null)) {
        const compareValue = packDeclared != null ? packDeclared : packLine;
        const same = f.endsWith('weight') ? closeEnough(invDeclared, compareValue, tolPct) : closeEnough(invDeclared, compareValue, 0);
        if (!same) add('error', 'declared_total_mismatch', { field: f, a: invDeclared, b: compareValue });
      }
      for (const [doc, declaredValue, lineValue] of [['invoice', invDeclared, invLine], ['packing', packDeclared, packLine]]) {
        if (declaredValue == null || lineValue == null) continue;
        const same = f.endsWith('weight') ? closeEnough(declaredValue, lineValue, tolPct) : closeEnough(declaredValue, lineValue, 0);
        if (!same) add('warning', 'declared_vs_lines', { doc, field: f, declared: declaredValue, lines: lineValue });
      }
      if (['cartons', 'net_weight', 'gross_weight'].includes(f) && ((invDeclared == null && invLine == null) || (packDeclared == null && packLine == null))) {
        const invoiceMissing = invDeclared == null && invLine == null;
        const packingMissing = packDeclared == null && packLine == null;
        const missing = invoiceMissing && packingMissing ? 'either' : invoiceMissing ? 'invoice' : 'packing';
        note('total_not_found', { field: f, doc: missing });
      }
    }

    const refsA = (opts && opts.references && opts.references.invoice) || {};
    const refsB = (opts && opts.references && opts.references.packing) || {};
    for (const field of ['invoice_number', 'purchase_order', 'transport_reference']) {
      const a = refsA[field], b = refsB[field];
      if (a && b && normKey(a) !== normKey(b)) add('error', 'reference_mismatch', { field, a, b });
    }

    for (const doc of (opts && opts.ambiguousNumberDocs) || [])
      add('warning', 'ambiguous_number', { doc });

    for (const [doc, docTotals, lineAmount] of [
      ['invoice', declared.invoice || {}, lineTotals.amount.invoice],
      ['packing', declared.packing || {}, lineTotals.amount.packing]
    ]) {
      if (docTotals.subtotal != null && lineAmount != null && !closeEnough(docTotals.subtotal, lineAmount, 0))
        add('warning', 'amount_arithmetic', { doc, check: 'lines', a: lineAmount, b: docTotals.subtotal });
      if (docTotals.total_amount != null && docTotals.subtotal != null) {
        const expected = docTotals.subtotal + (docTotals.freight || 0) + (docTotals.insurance || 0);
        if (!closeEnough(expected, docTotals.total_amount, 0)) add('warning', 'amount_arithmetic', { doc, check: 'invoice', a: expected, b: docTotals.total_amount });
      }
    }

    const order = { error: 0, warning: 1, info: 2 };
    issues.sort((x, y) => order[x.severity] - order[y.severity]);
    return { key, pairs, issues, notices, totals, declaredTotals: declared };
  }

  function hsSame(a, b) {
    const x = normHs(a), y = normHs(b);
    if (!x || !y) return true;
    // Codes may be written at different lengths (6 vs 8/10 digits). Compare the shared prefix, at least 6 digits.
    const n = Math.min(x.length, y.length);
    if (n < 6) return x === y;
    return x.slice(0, n) === y.slice(0, n);
  }

  function checkHs(v, doc, row, add) {
    const d = normHs(v);
    if (d.length < 6) add('warning', 'hs_short', { doc, row, value: String(v) });
    else if (d.length > 10 && d.length !== 12) add('warning', 'hs_length', { doc, row, value: String(v), digits: d.length });
  }

  function fmt(n, locale) {
    if (n == null) return '—';
    return Number(n).toLocaleString(locale || 'en-US', { maximumFractionDigits: 3 });
  }

  // Where an item sits: "row 12" for spreadsheets, "page 2, line 7" for PDFs.
  function rowRef(r, w) { return r && typeof r === 'object' ? `${w.page} ${r.page}, ${w.line} ${r.line}` : `${w.row} ${r}`; }
  function rowsRef(rs, w) { return rs.some((r) => r && typeof r === 'object') ? rs.map((r) => rowRef(r, w)).join('; ') : `${w.row} ${rs.join(', ')}`; }
  const WORDS_EN = { row: 'row', page: 'page', line: 'line' };
  const rowEN = (r) => rowRef(r, WORDS_EN), rowsEN = (rs) => rowsRef(rs, WORDS_EN);

  // Issue texts. Other languages live in src/i18n.js and use the same codes and params.
  const EN = {
    missing_on_invoice: (p) => `"${p.label}" is on the packing list (${rowsEN(p.rows)}) but not on the invoice.`,
    missing_on_packing: (p) => `"${p.label}" is on the invoice (${rowsEN(p.rows)}) but not on the packing list.`,
    num_mismatch: (p, f) => `"${p.label}": ${FIELD_LABELS[p.field].toLowerCase()} is ${f(p.a)} on the invoice but ${f(p.b)} on the packing list.`,
    text_mismatch: (p) => `"${p.label}": ${FIELD_LABELS[p.field]} is "${p.a}" on the invoice but "${p.b}" on the packing list.`,
    nonpositive_value: (p, f) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: ${FIELD_LABELS[p.field].toLowerCase()} is ${f(p.value)}.`,
    math: (p, f) => `Invoice ${rowEN(p.row)}: ${f(p.qty)} × ${f(p.price)} = ${f(p.expect)}, but the amount says ${f(p.amount)}.`,
    net_gt_gross: (p, f) => `Packing list ${rowEN(p.row)}: net weight (${f(p.net)}) is higher than gross weight (${f(p.gross)}).`,
    hs_short: (p) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: HS code "${p.value}" has fewer than 6 digits.`,
    hs_length: (p) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: HS code "${p.value}" has an unusual length (${p.digits} digits).`,
    declared_total_mismatch: (p, f) => `Total ${FIELD_LABELS[p.field].toLowerCase()}: ${f(p.a)} on the invoice, ${f(p.b)} on the packing list.`,
    declared_vs_lines: (p, f) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} declared ${FIELD_LABELS[p.field].toLowerCase()} (${f(p.declared)}) does not match the line sum (${f(p.lines)}).`,
    total_not_found: (p) => p.doc === 'either'
      ? `${FIELD_LABELS[p.field]}: not found in either document, not checked.`
      : `${FIELD_LABELS[p.field]}: not found on the ${p.doc === 'invoice' ? 'invoice' : 'packing list'}, not checked.`,
    charge_line: (p) => `"${p.label}" looks like a charge or service line; it was not looked for on the packing list.`,
    mixed_unit_price: (p) => `"${p.label}" has different unit prices on several lines in the ${p.doc}; the first price is used.`,
    mixed_hs_code: (p) => `"${p.label}" has different HS codes on several lines of the ${p.doc === 'invoice' ? 'invoice' : 'packing list'}: ${p.values.join(', ')}.`,
    mixed_origin: (p) => `"${p.label}" has different origins on several lines of the ${p.doc === 'invoice' ? 'invoice' : 'packing list'}: ${p.values.join(', ')}.`,
    ambiguous_number: (p) => `Numbers like 1.234 are ambiguous in the ${p.doc}; checked as 1.234. Fix the decimal style if this is wrong.`,
    merged_numeric_cells: () => 'Merged cells in number columns: check those totals by hand.',
    units_differ: (p) => `"${p.label}": units differ (${p.aUnit} vs ${p.bUnit}), check by hand.`,
    reference_mismatch: (p) => `${p.field === 'invoice_number' ? 'Invoice number' : p.field === 'purchase_order' ? 'Purchase order' : 'AWB / B/L number'} is "${p.a}" on the invoice but "${p.b}" on the packing list.`,
    amount_arithmetic: (p, f) => p.check === 'lines'
      ? `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} line amounts total ${f(p.a)}, but the subtotal says ${f(p.b)}.`
      : `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} subtotal, freight and insurance total ${f(p.a)}, but the document total says ${f(p.b)}.`
  };
  const MESSAGES = { en: (code, params) => EN[code](params, (n) => fmt(n, 'en-US')) };

  // Minimal RFC 4180 CSV parser; auto-detects , ; or tab.
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    const counts = { ',': 0, ';': 0, '\t': 0 };
    for (const ch of firstLine) if (ch in counts) counts[ch]++;
    const delim = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0
      ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ',';
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function pickDefaultSheet(sheetNames, visibility, which, sameFile) {
    const visible = sheetNames.map((name, index) => ({ name, index }))
      .filter((sheet) => !visibility || visibility[sheet.index] !== false);
    if (!visible.length) return -1;
    if (which !== 'packing' || !sameFile) return visible[0].index;
    const packing = visible.find((sheet) => /pack|çeki|ceki/i.test(sheet.name));
    return packing ? packing.index : (visible[1] || visible[0]).index;
  }

  root.TradeDocCore = {
    FIELDS, FIELD_LABELS, MESSAGES_EN: EN, MAX_FILE_SIZE, MAX_PDF_PAGES,
    detectTable, mapColumns, headerScore, extractItems, extractDeclaredTotals, extractReferences, detectNumberStyle, fillMerged,
    hasAmbiguousNumbers, clearDocument, isFileSizeAllowed, isPdfPageCountAllowed, summaryState,
    rowRef, rowsRef, compare, parseNumber, parseCSV, pickDefaultSheet, fmt
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocCore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
