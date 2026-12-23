// TradeDoc Diff — comparison core. Pure functions, no DOM. Works in the browser and in Node.
(function (root) {
  'use strict';
  const W = root.TradeDocWords || (typeof require !== 'undefined' ? require('./words.js') : null);
  const VERSION = '3.1.0'; // shown in the page footer; keep it equal to package.json

  // Canonical fields and the header names that commonly mean them.
  const FIELDS = {
    sku: ['sku', 'item', 'item no', 'item number', 'item code', 'part', 'part no', 'part number', 'article', 'article no', 'product code', 'code', 'ref', 'reference', 'model', 'style', 'style no'],
    description: ['description', 'desc', 'description of goods', 'goods description', 'product', 'product name', 'item description', 'commodity', 'goods'],
    hs_code: ['hs', 'hs code', 'hscode', 'hts', 'hts code', 'tariff', 'tariff code', 'commodity code', 'customs code', 'gtip', 'taric'],
    quantity: ['qty', 'quantity', 'pcs', 'pieces', 'units', 'qty pcs', 'quantity pcs', 'total qty', 'amount pcs'],
    unit: ['unit', 'uom', 'unit of measure', 'units of measure'],
    cartons: ['cartons', 'ctns', 'ctn', 'packages', 'pkgs', 'no of packages', 'number of packages', 'boxes', 'cases', 'carton qty'],
    carton_no: ['carton no', 'carton nos', 'carton number', 'carton numbers', 'ctn no', 'ctn nos', 'ctns no', 'c no', 'case no', 'case number', 'package no', 'package number', 'box no', 'box number'],
    pcs_per_carton: ['pcs ctn', 'pcs per ctn', 'pcs per carton', 'pieces per carton', 'qty ctn', 'qty per ctn', 'qty per carton', 'quantity per carton', 'units per carton', 'pcs box', 'pcs per box', 'qty box', 'qty per box', 'pcs pkg', 'pcs per pkg', 'pcs per package', 'units per box', 'per ctn', 'per carton', 'pack size'],
    net_weight: ['net weight', 'net wt', 'nw', 'n w', 'net', 'net kg', 'net weight kg', 'total net weight'],
    gross_weight: ['gross weight', 'gross wt', 'gw', 'g w', 'gross', 'gross kg', 'gross weight kg', 'total gross weight'],
    unit_price: ['unit price', 'price', 'price unit', 'unit cost', 'rate', 'price per unit', 'unit value'],
    amount: ['amount', 'total', 'total amount', 'value', 'total value', 'line total', 'extended price', 'subtotal'],
    origin: ['origin', 'country of origin', 'coo', 'made in', 'origin country']
  };

  const FIELD_LABELS = {
    sku: 'Item / SKU', description: 'Description', hs_code: 'HS code', quantity: 'Quantity', unit: 'Unit',
    cartons: 'Cartons', carton_no: 'Carton numbers', pcs_per_carton: 'Qty / carton', net_weight: 'Net weight', gross_weight: 'Gross weight', unit_price: 'Unit price',
    amount: 'Amount', origin: 'Origin'
  };

  // Fields compared between the two documents when both have them.
  const COMPARE_TEXT = ['description', 'hs_code', 'unit', 'origin'];
  const COMPARE_NUM = ['quantity', 'cartons', 'net_weight', 'gross_weight', 'unit_price', 'amount'];
  const ADDITIVE_NUM = ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount'];
  const MAX_FILE_SIZE = 25 * 1024 * 1024;
  const MAX_PDF_PAGES = 50;

  function asciiText(v) {
    return String(v == null ? '' : v).replace(/[İıŞşÇçĞğÜüÖö]/g, (c) => ({
      'İ': 'i', 'ı': 'i', 'Ş': 's', 'ş': 's', 'Ç': 'c', 'ç': 'c',
      'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ö': 'o', 'ö': 'o'
    })[c]).toLowerCase();
  }
  // Lower case, no accents, full-width forms made normal: "Stück" -> "stuck", "Código" -> "codigo", "（件）" -> "(件)".
  function fold(v) {
    return asciiText(String(v == null ? '' : v).normalize('NFKC')).replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '');
  }
  const HAN = /\p{Script=Han}/u;

  function normHeader(s) {
    return fold(s)
      .replace(/\(.*?\)/g, ' ')          // drop "(kg)", "(pcs)"
      // Collapse dotted single-letter acronyms ("H.S.", "G.T.İ.P.", "N.W.") into one token.
      .replace(/(?:^|(?<=[^\p{L}\p{N}]))(?:(?:\p{L}\.\s*){2,}|(?:\p{L}\.\s*)+\p{L}(?=$|[^\p{L}\p{N}]))/gu, (m) => m.replace(/[.\s]+/g, '') + ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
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
        else if (n.startsWith(a + ' ') || (a !== 'c no' && n.endsWith(' ' + a))) score = 2;
        else if (a.length > 3 && a !== 'c no' && (' ' + n + ' ').includes(' ' + a + ' ')) score = 1;
        if (score && (!best || score > best.score)) best = { field, score };
      }
    }
    // Other languages: whole words only, because short words hide inside longer ones ("importe" in "importer").
    // Chinese has no spaces, so there a known word inside the heading counts.
    let length = 0;
    for (const [field, aliases] of Object.entries(W.HEADERS)) {
      for (const a of aliases) {
        let score = 0;
        if (n === a) score = 3;
        else if (HAN.test(a) ? a.length > 1 && n.includes(a) : a.length > 3 && (n.startsWith(a + ' ') || n.endsWith(' ' + a))) score = 2;
        if (score && (!best || score > best.score || (length && score === best.score && a.length > length))) { best = { field, score }; length = a.length; }
      }
    }
    return best;
  }

  // Find the header row (documents often have a title block above the table) and map columns.
  function detectTable(rows) {
    let bestRow = -1, bestMap = null, bestHits = 0, bestHeaders = [];
    const limit = Math.min(rows.length, 80);
    const hasDigit = (row) => (row || []).some((c) => typeof c === 'number' || /\d/.test(String(c == null ? '' : c)));
    const hasText = (row) => (row || []).some((c) => String(c == null ? '' : c).trim() !== '');
    const expandRow = (r) => {
      const row = (rows[r] || []).slice();
      for (const m of rows.merges || []) {
        if (!m || m.r0 > r || m.r1 < r || m.c1 <= m.c0) continue;
        const v = row[m.c0];
        if (v == null || String(v).trim() === '') continue;
        for (let c = m.c0 + 1; c <= m.c1; c++) if (row[c] == null || String(row[c]).trim() === '') row[c] = v;
      }
      return row;
    };
    for (let r = 0; r < limit; r++) {
      const row = rows[r] || [];
      const map = mapColumns(row);
      const hits = Object.keys(map).length;
      if (hits > bestHits) { bestHits = hits; bestRow = r; bestMap = map; bestHeaders = row.map(String); }
      // Combine a two-row header only when the continuation row has no digits and adds new fields.
      if (r + 1 < rows.length && hits > 0 && hasText(rows[r + 1]) && !hasDigit(rows[r + 1])) {
        const top = expandRow(r), sub = rows[r + 1] || [];
        const len = Math.max(top.length, sub.length);
        const combined = Array.from({ length: len }, (_, c) => [top[c], sub[c]].map((v) => String(v == null ? '' : v).trim()).filter(Boolean).join(' '));
        const cMap = mapColumns(combined), cHits = Object.keys(cMap).length;
        const nextHits = Object.keys(mapColumns(sub)).length;
        if (cHits > hits && cHits > nextHits && cHits > bestHits) {
          bestHits = cHits; bestRow = r + 1; bestMap = cMap; bestHeaders = combined;
        }
      }
    }
    if (bestHits < 2) return { headerRow: -1, mapping: {}, headers: [] };
    return { headerRow: bestRow, mapping: bestMap, headers: bestHeaders };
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
      for (const field of ['sku', 'description', 'hs_code', 'origin', 'unit', 'carton_no']) {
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

  // "1,234.50" / "1.234,50" / "1 234" / "12.5 kg" / "$1,000" / "(150.00)" -> number
  function parseNumber(v, style) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (v == null) return null;
    let s = String(v).trim();
    if (!s) return null;
    const parenNeg = /^(?:[$€£₺¥￥]\s*)?\(\s*[^()]+\s*\)$/.test(s);
    // Match only the first number so digits in trailing units ("50 m2") are ignored.
    const match = /([+-]?)\s*(?:[$€£₺¥￥]\s*)?(\d{1,3}(?:[ \u00a0\u202f\u2009'\u2019]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)*|[.,]\d+)/.exec(s);
    if (!match) return null;
    const neg = match[1] === '-' || (parenNeg && match[1] !== '+');
    s = match[2].replace(/[ \u00a0\u202f\u2009'\u2019]/g, '');
    const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
    if (lastDot > -1 && lastComma > -1) {
      if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else if (lastComma > -1) {
      const parts = s.split(',');
      // Leading "0," is always decimal; in comma style a single comma is decimal while multiple groups are thousands.
      if (parts.length === 2 && (parts[0] === '0' || style === 'comma')) s = s.replace(',', '.');
      else if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) s = s.replace(/,/g, '');
      else s = s.replace(',', '.');
    } else if (lastDot > -1) {
      const parts = s.split('.');
      if (parts.length > 2 || (style === 'comma' && parts.length === 2 && parts[0] !== '0' && parts[1].length === 3)) s = s.replace(/\./g, '');
    }
    const n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg && n > 0 ? -n : n;
  }

  function normText(v) {
    return String(v == null ? '' : v).toLowerCase().replace(/\s+/g, ' ').trim();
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
    for (const alias of (aliases + ' ' + (W.UNITS[code] || '')).trim().split(/\s+/)) UNIT_CODES[fold(alias)] = code;
  }
  const WEIGHT_TO_KG = { KG: 1, G: 0.001, TON: 1000, LBS: 0.45359237 };
  const WEIGHT_UNIT_LABEL = { KG: 'kg', G: 'g', TON: 't', LBS: 'lb' };
  const toKg = (val, unit) => (val != null && WEIGHT_TO_KG[unit] ? val * WEIGHT_TO_KG[unit] : null);
  function canonicalUnit(value) {
    const token = fold(value).trim().replace(/\.$/, '');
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
    return fold(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
      .replace(/^(?:made\s+in|country\s+of\s+origin|hergestellt\s+in|hecho\s+en|fabrique\s+en)\s+/, '').replace(/\s+/g, '');
  }
  for (const [code, aliases] of Object.entries(COUNTRY_GROUPS)) {
    for (const alias of aliases.concat(W.COUNTRIES[code] || [])) COUNTRY_CODES[countryToken(alias)] = code;
  }
  function canonicalOrigin(value) {
    return COUNTRY_CODES[countryToken(value)] || '';
  }
  function normHs(v) {
    return String(v == null ? '' : v).replace(/[^0-9]/g, '');
  }
  function normKey(v) {
    return fold(v).replace(/[^\p{L}\p{N}]/gu, '');
  }

  // Total/subtotal rows in all languages: "Total", "TOTAL:", "Total USD", "Total FOB Izmir", "Grand Total 500"
  // end a table; product names like "Total Care Cream", "Total 24K gold ring" or "Sum 41 pump" do not.
  const CURRENCY_ALT = W.CURRENCY_CODES.map((c) => c.toLowerCase()).join('|');
  const CURRENCY_SET = new Set(W.CURRENCY_CODES.map((c) => c.toLowerCase()));
  const INCOTERM_ALT = 'exw|fca|fas|fob|cfr|cif|cpt|cip|dap|dpu|ddp|dat|daf|des|deq|ddu|cnf|c&f|c\\+f';
  const TOTAL_AFTER_CUR = new RegExp('^\\s+(?:in\\s+)?(?:' + CURRENCY_ALT + ')(?:$|[\\s:：(€$£₺¥￥\\d])', 'u');
  const TOTAL_AFTER_TERM = new RegExp('^\\s+(?:' + INCOTERM_ALT + ')(?:$|[\\s:：(])', 'u');
  const EN_TOTAL_WORDS = ['grand total', 'totals', 'total', 'sum'];
  const TOTAL_PHRASES = [
    'total packages', 'total package', 'total cartons', 'total carton', 'total ctns', 'total ctn',
    'total pkgs', 'total pkg', 'total boxes', 'total cases', 'total pallets',
    'total quantity', 'total qty', 'total units', 'total pieces', 'total pcs',
    'total net weight', 'total net wt', 'total gross weight', 'total gross wt', 'total weight',
    'total invoice value', 'total goods value', 'total amount in words', 'total value in words',
    'total in words', 'total amount', 'total value', 'total price',
    'toplam koli', 'toplam kap', 'toplam kutu', 'toplam miktar', 'toplam adet',
    'toplam net agirlik', 'toplam brut agirlik', 'toplam agirlik', 'toplam net', 'toplam brut',
    'toplam tutar', 'toplam bedel', 'toplam deger'
  ];
  const SUBTOTAL_WORDS_EN_TR = ['sub total', 'subtotal', 'page total', 'ara toplam', 'carried forward', 'brought forward', 'nakli yekun'];
  const wordPrefix = (words) => new RegExp('^(' + words.join('|') + ')(.*)$', 'u');
  const TOTAL_EN_PRE = wordPrefix(EN_TOTAL_WORDS);
  const TOTAL_INTL_PRE = wordPrefix(W.TOTAL_WORDS);
  const TOTAL_PHRASE_PRE = wordPrefix(TOTAL_PHRASES);
  const SUBTOTAL_EN_PRE = wordPrefix(SUBTOTAL_WORDS_EN_TR);
  const SUBTOTAL_INTL_PRE = wordPrefix(W.SUBTOTAL_WORDS);
  const SAY_TOTAL_ROW = /^(?:say\s+(?:grand\s+)?total|total\s+(?:amount\s+|value\s+)?in\s+words)(?:$|[\s:：(])/u;
  const TOTAL_LABEL_COLON = /^(?:grand total|totals?|sum|genel toplam|toplam)\s+[\p{L}\s./]{1,30}[:：]\s*(?:$|[\d€$£₺¥￥])/u;
  const SUBTOTAL_BARE = /^(?:c\/f|b\/f|transfer|devreden)\s*[:：]?\s*$/u;
  const TABLE_TOTAL_ROW = new RegExp('^(?:sub ?total|ara toplam|grand total|totals?|sum|toplam|genel toplam)(?:\\s*[:：]?|\\s*\\([^)]*\\)|\\s+(?:in\\s+)?(?:' + CURRENCY_ALT + ')|\\s+(?:' + INCOTERM_ALT + ')(?:\\s+[^\\d:：]+)?)\\s*[:：]?\\s*$', 'u');
  const TABLE_SUBTOTAL_ROW = /^(?:sub ?total|ara toplam)\s*[:：]?\s*$/u;
  const CANDIDATE_TOTAL_PRE = new RegExp('^(?:' + EN_TOTAL_WORDS.concat(W.TOTAL_WORDS).join('|') + ')(?:\\s|$)', 'u');
  const STRUCT_FIELDS = ['sku', 'hs_code', 'unit_price'];

  function matchesTotalRest(prefix, rest) {
    if (/^\s*$/.test(rest) || /^\s*[:：(€$£₺¥￥]/.test(rest)) return true;
    if (TOTAL_AFTER_CUR.test(rest) || TOTAL_AFTER_TERM.test(rest)) return true;
    const hanEnd = /\p{Script=Han}$/u.test(prefix);
    const num = (hanEnd ? /^\s*(\d[\d.,]*)(.*)$/ : /^\s+(\d[\d.,]*)(.*)$/).exec(rest);
    if (!num) return false;
    const after = num[2].trim();
    if (!after || /^[€$£₺¥￥]/.test(after)) return true;
    // Digits followed by a product word ("Total 24K gold ring", "Sum 41 pump") keep the row as an item.
    const tok = /^\s*([^\s,;/()]+)(.*)$/.exec(num[2]);
    if (!tok) return false;
    const word = tok[1].replace(/\.$/, '');
    if (!canonicalUnit(word) && !CURRENCY_SET.has(word)) return false;
    const more = tok[2].trim();
    return !more || /^[/,+&(\d]|^(?:only|net|gross|total)\b/.test(more);
  }
  const matchWordRow = (re, f) => { const m = re.exec(f); return !!(m && matchesTotalRest(m[1], m[2])); };
  const isSubtotalRow = (label) => {
    const f = fold(label);
    return SUBTOTAL_BARE.test(f) || matchWordRow(SUBTOTAL_EN_PRE, f) || matchWordRow(SUBTOTAL_INTL_PRE, f);
  };
  const isTotalRow = (label) => {
    const f = fold(label);
    return SAY_TOTAL_ROW.test(f) || matchWordRow(TOTAL_EN_PRE, f) || matchWordRow(TOTAL_INTL_PRE, f)
      || matchWordRow(TOTAL_PHRASE_PRE, f) || TOTAL_LABEL_COLON.test(f);
  };
  const isTableSubtotal = (label) => {
    const f = fold(label);
    return TABLE_SUBTOTAL_ROW.test(f) || matchWordRow(SUBTOTAL_INTL_PRE, f);
  };
  const isTableTotal = (label) => {
    const f = fold(label);
    return TABLE_TOTAL_ROW.test(f) || matchWordRow(TOTAL_INTL_PRE, f) || matchWordRow(SUBTOTAL_INTL_PRE, f);
  };
  // Use SKU, HS code and unit price presence in other rows to resolve uncertain total-like labels.
  function structuralFieldsInTable(rows, headerRow, mapping) {
    const present = STRUCT_FIELDS.filter((f) => mapping && mapping[f] != null);
    if (!present.length) return [];
    const filled = new Set();
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
      if (!first || isSubtotalRow(first) || isTotalRow(first)) continue;
      for (const f of present) {
        const v = row[mapping[f]];
        if (v != null && String(v).trim() !== '') filled.add(f);
      }
    }
    return [...filled];
  }
  function isStructuralTotal(row, label, mapping, structFields) {
    if (!structFields.length || !CANDIDATE_TOTAL_PRE.test(fold(label))) return false;
    const empty = (f) => row[mapping[f]] == null || String(row[mapping[f]]).trim() === '';
    if (structFields.every(empty)) return true;
    const others = structFields.filter((f) => f !== 'sku');
    return others.length > 0 && others.every(empty) && mapping.sku != null
      && String(row[mapping.sku] || '').trim() === label
      && (mapping.description == null || empty('description'));
  }
  const CHARGE_INTL = new RegExp('^(?:' + W.CHARGES.join('|') + ')(?:$|[\\s\\p{P}])', 'u');
  const CHARGE_LINE = /^(?:ocean freight|air freight|shipping cost|handling charge|packing charge|packaging charge|bank charges|banka masrafi|fuel surcharge|documentation fee|doc fee|customs fee|gumruk masrafi|terminal handling|mould charge|mold charge|sample charge|service fee|hizmet bedeli|freight|navlun|shipping|delivery|insurance|sigorta|handling|ambalaj|bank fee|discount|iskonto|indirim|rebate|surcharge|courier|kurye|thc|tooling)(?:charge\b|$|[\s\p{P}])/iu;

  function isChargeLine(item) {
    const text = item.description && String(item.description).trim() ? item.description : item.sku;
    return CHARGE_LINE.test(asciiText(text).replace(/\s+/g, ' ').trim())
      || CHARGE_INTL.test(fold(text).replace(/[\s']+/g, ' ').trim());
  }

  function detectNumberStyle(rows, headerRow, mapping) {
    let commas = 0, dots = 0;
    const cols = Object.keys(mapping || {}).filter((f) => COMPARE_NUM.includes(f)).map((f) => mapping[f]);
    const structFields = structuralFieldsInTable(rows, headerRow, mapping);
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
      if (isSubtotalRow(first)) continue;
      if (isTotalRow(first) || isStructuralTotal(row, first, mapping, structFields)) break;
      const values = cols.length ? cols.map((c) => row[c]) : row;
      for (const value of values) {
        const s = String(value == null ? '' : value).trim();
        if (/\d[\d.,]*,\d{1,2}(?:\D|$)|(?:^|[^\d.,])0,\d{3,}(?:\D|$)|\d\.\d{3},\d+(?:\D|$)/.test(s)) commas++;
        if (/\d[\d.,]*\.\d{1,2}(?:\D|$)|(?:^|[^\d.,])0\.\d{3,}(?:\D|$)|\d,\d{3}\.\d+(?:\D|$)/.test(s)) dots++;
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
    freight: ['freight & insurance', 'freight and insurance', 'freight / insurance', 'freight', 'shipping cost'],
    insurance: ['insurance']
  };
  const TOTAL_FIELDS = ['cartons', 'net_weight', 'gross_weight', 'quantity', 'subtotal', 'total_amount', 'freight', 'insurance'];

  const labelPatterns = new Map(); // built once: long documents ask for the same labels on every row
  function labelMatch(text, label) {
    if (!labelPatterns.has(label)) labelPatterns.set(label, labelPattern(label));
    return labelPatterns.get(label).exec(text);
  }
  function labelPattern(label) {
    const escaped = label.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s.]*');
    return new RegExp('(?:^|[^a-z0-9])' + escaped + '(?=$|[^a-z0-9])', 'i');
  }

  function extractAfterLabel(text, match, style) {
    const tail = text.slice(match.index + match[0].length).replace(/^[\s:：#-]+/, '');
    const number = /[-+]?\d[\d.,]*/.exec(tail);
    return number ? parseNumber(number[0], style) : null;
  }

  // "places", when given, is filled with where each value was read: { field: { row, col, text } }.
  // PDFs use it to mark the value on the page.
  function extractDeclaredTotals(rows, headerRow, mapping, styleOverride, places) {
    const totals = {}, seen = {};
    // The cell that holds the number written after a label.
    const cellAfter = (r, end) => {
      let at = 0;
      const cells = (rows[r] || []).map((c, col) => { const text = String(c == null ? '' : c), start = at; at += text.length + 1; return { text, col, start }; });
      const lead = /^\s*/.exec(cells.map((c) => c.text).join(' '))[0].length;
      const hit = cells.find((c) => /\d/.test(c.text.slice(Math.max(0, end + lead - c.start))));
      if (!hit) return null;
      const number = /[-+]?\d[\d.,]*/.exec(hit.text.slice(Math.max(0, end + lead - hit.start)));
      return { row: r, col: hit.col, text: number[0] };
    };
    const style = styleOverride || detectNumberStyle(rows, headerRow == null ? -1 : headerRow, mapping || {});
    const tableSubtotalRows = [];
    const tableFinalRows = [];
    const rowNumber = new Map();
    if (mapping) {
      for (let r = headerRow + 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
        if (!isTableTotal(first)) continue;
        (isTableSubtotal(first) ? tableSubtotalRows : tableFinalRows).push(row);
        rowNumber.set(row, r);
      }
    }
    const tableValues = (tableRows) => {
      const values = {}, where = {};
      const fieldMap = { cartons: 'cartons', net_weight: 'net_weight', gross_weight: 'gross_weight', quantity: 'quantity', amount: 'subtotal' };
      for (const row of tableRows) {
        for (const [field, target] of Object.entries(fieldMap)) {
          if (mapping[field] != null) {
            const n = parseNumber(row[mapping[field]], style);
            if (n != null) { values[target] = n; where[target] = { row: rowNumber.get(row), col: mapping[field], text: String(row[mapping[field]]).trim() }; }
          }
        }
      }
      return { values, where };
    };
    const tableRowSet = new Set(tableSubtotalRows.concat(tableFinalRows));
    let hasExplicitSubtotal = false;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = row.find((c) => String(c == null ? '' : c).trim() !== '');
      const firstText = String(first == null ? '' : first).trim();
      const repeatedSubtotal = tableSubtotalRows.length > 1 && isTableSubtotal(firstText);
      const text = row.map((c) => String(c == null ? '' : c)).join(' ').trim();
      if (!text) continue;
      // Track matched label spans so "Freight & Insurance: 20" is not also counted as "Insurance: 20".
      const usedSpans = [];
      const overlaps = (m) => usedSpans.some(([s, e]) => m.index < e && m.index + m[0].length > s);
      const claim = (m) => usedSpans.push([m.index, m.index + m[0].length]);
      for (const field of TOTAL_FIELDS) {
        if (field === 'subtotal' && repeatedSubtotal) continue;
        if (totals[field] != null) continue;
        const labels = DECLARED_LABELS[field];
        for (const label of labels) {
          const match = labelMatch(text, label);
          if (!match || overlaps(match)) continue;
          const n = extractAfterLabel(text, match, style);
          if (n != null) { totals[field] = n; seen[field] = cellAfter(r, match.index + match[0].length); claim(match); if (field === 'subtotal') hasExplicitSubtotal = true; break; }
        }
        // Other languages, never inside an item row: "Seguro" may also be part of a product name.
        const isItem = mapping && mapping.quantity != null && r > headerRow && parseNumber(row[mapping.quantity], style) != null;
        if (totals[field] != null || isItem) continue;
        const folded = fold(text);
        for (const label of W.DECLARED[field] || []) {
          const match = labelMatch(folded, label);
          if (!match || overlaps(match)) continue;
          const n = extractAfterLabel(folded, match, style);
          if (n != null) { totals[field] = n; seen[field] = cellAfter(r, match.index + match[0].length); claim(match); if (field === 'subtotal') hasExplicitSubtotal = true; break; }
        }
      }
    }
    if (tableSubtotalRows.length === 1) {
      const sub = tableValues(tableSubtotalRows);
      for (const [field, value] of Object.entries(sub.values)) {
        if (field === 'subtotal' || totals[field] == null) { totals[field] = value; seen[field] = sub.where[field]; }
        if (field === 'subtotal') hasExplicitSubtotal = true;
      }
    }
    const final = tableValues(tableFinalRows);
    for (const [field, value] of Object.entries(final.values)) {
      if (field === 'subtotal' && (hasExplicitSubtotal || totals.freight != null || totals.insurance != null)) {
        if (totals.total_amount == null) { totals.total_amount = value; seen.total_amount = final.where[field]; }
      } else {
        totals[field] = value; seen[field] = final.where[field];
      }
    }
    // Only scan non-table total rows for a bare "Total: 120" when subtotal or charges exist; table rows read only mapping.amount.
    if (totals.total_amount == null && (hasExplicitSubtotal || totals.freight != null || totals.insurance != null)) {
      const bareTotal = new RegExp('^(?:grand\\s+total|total|genel\\s+toplam|toplam)(?:\\s+(?:in\\s+)?(?:' + CURRENCY_ALT + '))?\\s*[:：]?\\s*(?:(?:' + CURRENCY_ALT + ')\\s+)?[$€£₺¥￥]?\\s*([-+]?\\d[\\d.,]*)(?:\\s*([\\p{L}²]+\\.?))?', 'u');
      for (let r = Math.max(0, (headerRow == null ? -1 : headerRow) + 1); r < rows.length && totals.total_amount == null; r++) {
        const row = rows[r] || [];
        if (tableRowSet.has(row)) continue;
        const text = row.map((c) => String(c == null ? '' : c)).join(' ').trim();
        const parts = [text].concat(row.map((c) => String(c == null ? '' : c).trim()).filter(Boolean));
        for (const part of parts) {
          const match = bareTotal.exec(fold(part));
          if (!match || (match[2] && canonicalUnit(match[2]))) continue;
          const n = parseNumber(match[1], style);
          if (n != null) {
            totals.total_amount = n;
            const at = Math.max(0, text.indexOf(part) + match[0].indexOf(match[1]));
            seen.total_amount = cellAfter(r, at);
            break;
          }
        }
      }
    }
    if (totals.total_amount == null && totals.subtotal != null) totals.amount = totals.subtotal;
    else if (totals.total_amount != null) totals.amount = totals.total_amount;
    seen.amount = totals.total_amount == null ? seen.subtotal : seen.total_amount;
    if (places) for (const [field, place] of Object.entries(seen)) if (place && totals[field] != null) places[field] = place;
    return totals;
  }

  const REFERENCE_LABELS = {
    invoice_number: ['ref invoice no', 'ref invoice number', 'invoice no', 'invoice number', 'invoice #'],
    purchase_order: ['purchase order number', 'purchase order no', 'purchase order #', 'po number', 'po no', 'po #', 'purchase order'],
    transport_reference: ['air waybill', 'awb no', 'awb number', 'awb', 'bill of lading', 'b/l no', 'bl no', 'b/l number', 'bl number'],
    lc_number: ['l/c number', 'l/c no', 'l/c #', 'lc number', 'lc no', 'letter of credit number', 'letter of credit no', 'letter of credit', 'documentary credit no'],
    contract_number: ['sales contract number', 'sales contract no', 'sales contract', 'contract number', 'contract no', 'contract #', 's/c no', 'sc no']
  };

  for (const [field, labels] of Object.entries(W.REFERENCES)) REFERENCE_LABELS[field].push(...labels);

  function extractReferences(rows, headerRow, places) {
    const refs = {};
    for (let r = 0; r < rows.length; r++) {
      const filled = (rows[r] || []).map((c, col) => ({ text: String(c == null ? '' : c).trim(), col })).filter((c) => c.text);
      const cells = filled.map((c) => c.text);
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        for (const [field, labels] of Object.entries(REFERENCE_LABELS)) {
          if (refs[field]) continue;
          for (const label of labels) {
            const match = labelMatch(cell, label);
            if (!match) continue;
            const tidy = (text) => splitLabels(text.replace(/^[\s.:：#-]+/, ''))[0]; // "Invoice No." and "INV-1  Date: ..." too
            const own = tidy(cell.slice(match.index + match[0].length)), value = own || tidy(cells[i + 1] || '');
            if (value) refs[field] = value;
            if (value && places) places[field] = { row: r, col: filled[own ? i : i + 1].col, text: value };
            break;
          }
        }
      }
    }
    return refs;
  }

  // ---------- buyer, delivery term, currency ----------
  const KNOWN_LABELS = new Set(Object.values(W.DETAILS).flat().concat('seller', 'shipper', 'exporter', 'notify party', 'notify', 'date', 'invoice date', 'invoice no', 'invoice number',
    'po no', 'po number', 'purchase order', 'order no', 'contract no', 'sales contract no', 'sozlesme no', 'packing list no', 'l/c no', 'lc no', 'akreditif no', 'payment terms', 'terms of payment', 'payment', 'due date', 'country of origin', 'port of loading', 'port of discharge', 'final destination', 'mode of transport'));
  // PDF cells can hold several "label: value" pairs: "LV-2026-0412 Date: 2026-11-18".
  const LABEL_INSIDE = new RegExp('\\s(?=(?:' + [...KNOWN_LABELS].sort((a, b) => b.length - a.length).join('|') + '|\\p{L}+)\\s*[:：])', 'giu');
  function splitLabels(cell) {
    const parts = [];
    let start = 0;
    for (const { index } of cell.matchAll(LABEL_INSIDE)) {
      // Do not cut a label in two ("Invoice No:"): there must be a value, so a colon or a digit, before the cut.
      const before = cell.slice(start, index);
      if (!/[:：]\s*\S|\d/.test(before)) continue;
      parts.push(before.trim());
      start = index;
    }
    return parts.concat(cell.slice(start).trim());
  }
  const labelText = (text) => fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // Labels clear enough to be read without a colon ("Sold to Holmvik Trading B.V."), above the table only.
  const BARE_LABELS = new Set(['sold to', 'bill to', 'ship to', 'consigned to', 'consignee', 'buyer', 'importer', 'messrs', 'seller', 'shipper', 'exporter', 'incoterms', 'incoterm', 'terms of delivery', 'delivery terms', 'port of loading', 'port of discharge', 'currency',
    'kaufer', 'empfanger', 'lieferbedingung', 'wahrung', 'comprador', 'consignatario', 'moneda', 'acheteur', 'destinataire', 'devise', 'alici', 'satici', 'gonderici', 'ihracatci', 'teslim sekli', 'yukleme limani', 'tahliye limani', 'varis limani', 'para birimi']);

  // Read "Label: value" pairs: the value sits in the same cell, in the next cell or in the cell below.
  function labelValue(rows, labels, topRows) {
    const wanted = new Set(labels);
    const clean = (c) => String(c == null ? '' : c).normalize('NFKC').trim();
    const isWanted = (text) => wanted.has(labelText(text)) || (text.includes('/') && text.split('/').some((p) => wanted.has(labelText(p)))); // "Consignee / Importer"
    const isLabel = (cell) => /[:：]\s*$/.test(cell) || KNOWN_LABELS.has(labelText(cell)) || cell.split('/').some((p) => KNOWN_LABELS.has(labelText(p)));
    for (let r = 0; r < rows.length; r++) {
      const cells = (rows[r] || []).flatMap((c, col) => splitLabels(clean(c)).map((text) => ({ text, col })));
      for (let i = 0; i < cells.length; i++) {
        const { text, col } = cells[i];
        const colon = text.search(/[:：]/);
        if (!text || !isWanted(colon < 0 ? text : text.slice(0, colon))) continue;
        const rest = colon < 0 ? '' : text.slice(colon + 1).trim();
        if (rest) return rest;
        const next = cells.slice(i + 1).find((c) => c.text);
        if (next && !isLabel(next.text)) return next.text;
        const below = clean((rows[r + 1] || [])[col]);
        if (below && !/[:：]/.test(below) && !isLabel(below)) return below;
      }
    }
    for (const row of rows.slice(0, topRows || 0)) for (const cell of row || []) {
      const text = clean(cell), plain = fold(text);
      if (plain.length !== text.length) continue;
      for (const label of labels) {
        if (!BARE_LABELS.has(label) || !plain.startsWith(label + ' ')) continue;
        const rest = text.slice(label.length).trim();
        if (/^[\p{Lu}\p{N}]/u.test(rest) && !/^(?:ref|no|code|id|tax|vat|order|po)\b/i.test(rest)) return splitLabels(rest)[0];
      }
    }
    return '';
  }

  const TERM_ANY = /(?:^|[^A-Za-z&])(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP|DAT|DAF|DES|DEQ|DDU|CNF|C&F|C\+F)(?![A-Za-z])/;
  const TERM_SURE = /(?:^|[^A-Za-z&])(EXW|FCA|FOB|CFR|CIF|CPT|DAP|DPU|DDP)(?![A-Za-z])/;
  const TERM_TOTAL = /(?:^|[^A-Za-z&])(EXW|FCA|FAS|FOB|CFR|CIF|CPT|CIP|DAP|DPU|DDP|CNF|C&F|C\+F)(?![A-Za-z])/;
  function parseTerm(text, strict) {
    const value = String(text || '').normalize('NFKC');
    // Outside a labelled field only unmistakable capital codes count ("DES" is also a French word).
    const match = strict ? TERM_SURE.exec(value) : TERM_ANY.exec(value) || TERM_SURE.exec(value.replace(/^\s*[a-z]{3}\b/i, (code) => code.toUpperCase()));
    if (!match) return null;
    const code = match[1].toUpperCase().replace(/^(?:CNF|C&F|C\+F)$/, 'CFR');
    const place = value.slice(match.index + match[0].length)
      .replace(/\(?\bincoterms?\b[^)]*\)?/i, ' ').replace(/[()]/g, ' ')
      .replace(/^[\s,:.\-–]+|[\s,:.\-–]+$/g, '').replace(/\s+/g, ' ');
    return { code, place, text: (code + ' ' + (strict ? '' : place)).trim() };
  }

  const CURRENCY_CODE = new RegExp('(?:^|[^A-Za-z])(' + W.CURRENCY_CODES.join('|') + ')(?![A-Za-z])');
  function currencyIn(value, labelled) {
    const text = String(value == null ? '' : value).normalize('NFKC');
    const code = CURRENCY_CODE.exec(labelled ? text.toUpperCase() : text);
    if (code) return code[1];
    for (const [pattern, name] of W.CURRENCY_NAMES) if (pattern.test(text)) return name;
    return /\$/.test(text) ? '$' : /[¥￥]/.test(text) ? '¥' : '';
  }
  const SIGN_FAMILY = { $: ['USD', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD', 'MXN'], '¥': ['CNY', 'JPY'] };
  function sameCurrency(a, b) {
    return a === b || (SIGN_FAMILY[a] || []).includes(b) || (SIGN_FAMILY[b] || []).includes(a);
  }

  /** Buyer, consignee, sender, ports, delivery term and currency. A detail that is not written in the document is left out. */
  function extractDetails(rows, headerRow, mapping, headers) {
    const details = {};
    const map = mapping || {};
    const isItem = (r) => r > headerRow && COMPARE_NUM.some((f) => map[f] != null && parseNumber((rows[r] || [])[map[f]]) != null);
    const around = rows.filter((row, r) => r !== headerRow && !isItem(r));
    for (const field of ['buyer', 'consignee', 'seller', 'shipper', 'exporter', 'port_of_loading', 'port_of_discharge']) {
      const value = labelValue(around, W.DETAILS[field], headerRow);
      if (/\p{L}/u.test(value)) details[field] = value.split(/\r?\n/)[0].trim();
    }
    const rawOrigin = labelValue(around, W.DETAILS.origin, headerRow);
    if (/\p{L}/u.test(rawOrigin)) {
      const firstLine = rawOrigin.split(/\r?\n/)[0].trim();
      const foldedOrigin = fold(firstLine);
      const isGeneric = /^(?:various|mixed|multiple|see below|as below|as above|as per invoice|cesitli|karisik)$/.test(foldedOrigin);
      const hasMultiSep = !canonicalOrigin(firstLine) && (/(?:[,;/&+|]|\b(?:and|ve|und|et|y)\b)/i.test(firstLine) && firstLine.split(/[,;/&+|]|\b(?:and|ve|und|et|y)\b/i).map((s) => s.trim()).filter(Boolean).length > 1);
      if (!isGeneric && !hasMultiSep) details.origin = firstLine;
    }

    const term = parseTerm(labelValue(around, W.DETAILS.delivery_term, headerRow), false);
    if (term) {
      details.delivery_term = term;
      details.delivery_term_labelled = true;
    } else {
      const seen = new Map();
      for (const row of around.concat(headerRow >= 0 ? [headers || rows[headerRow]] : [])) for (const cell of row || []) {
        const found = parseTerm(cell, true);
        if (found) seen.set(found.code, found);
      }
      if (seen.size === 1) details.delivery_term = [...seen.values()][0]; // two different codes: we cannot tell which one applies
    }
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
      if (!first || !isTotalRow(first)) continue;
      for (let col = 0; col < row.length; col++) {
        const raw = String(row[col] == null ? '' : row[col]).normalize('NFKC');
        const m = TERM_TOTAL.exec(raw);
        if (m) {
          const code = m[1].toUpperCase().replace(/^(?:CNF|C&F|C\+F)$/, 'CFR');
          details.total_delivery_term = { code, text: code, raw: m[1], row: r, col };
          break;
        }
      }
      if (details.total_delivery_term) break;
    }

    const currencies = [];
    // An explicit currency code replaces an ambiguous sign ("$" -> "USD", "¥" -> "CNY").
    const addCurrency = (value) => {
      if (!value) return;
      const signIdx = value in SIGN_FAMILY ? -1 : currencies.findIndex((c) => c in SIGN_FAMILY && sameCurrency(c, value));
      if (signIdx >= 0) { currencies[signIdx] = value; return; }
      if (!currencies.some((c) => sameCurrency(c, value))) currencies.push(value);
    };
    addCurrency(currencyIn(labelValue(around, W.DETAILS.currency, headerRow), true));
    const headerCells = headers || (headerRow >= 0 ? rows[headerRow] : []) || [];
    for (const f of ['unit_price', 'amount']) {
      if (map[f] == null) continue;
      addCurrency(currencyIn(headerCells[map[f]]));
      for (let r = headerRow + 1; r < rows.length; r++) if (isItem(r)) addCurrency(currencyIn((rows[r] || [])[map[f]]));
    }
    for (let r = headerRow + 1; r < rows.length; r++) {
      const first = String((rows[r] || []).find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
      if (isTotalRow(first)) addCurrency(currencyIn(first));
    }
    if (currencies.length) { details.currency = currencies[0]; details.currencies = currencies; }
    return details;
  }

  // Where the details were read. Their values are copied from one cell, so the first cell outside the items that holds the value is the place.
  function placeDetails(rows, headerRow, mapping, details, places) {
    const isItem = (r) => r > headerRow && COMPARE_NUM.some((f) => mapping[f] != null && parseNumber((rows[r] || [])[mapping[f]]) != null);
    const find = (test) => {
      for (let r = 0; r < rows.length; r++) {
        if (isItem(r)) continue;
        const row = rows[r] || [];
        for (let col = 0; col < row.length; col++) {
          const text = test(String(row[col] == null ? '' : row[col]));
          if (text) return { row: r, col, text };
        }
      }
      return null;
    };
    const holds = (value) => (cell) => (cell.normalize('NFKC').includes(value) ? value : '');
    for (const field of ['buyer', 'consignee', 'seller', 'shipper', 'exporter', 'port_of_loading', 'port_of_discharge', 'origin'])
      if (details[field]) places[field] = find(holds(details[field]));
    const term = details.delivery_term;
    if (term) places.delivery_term = find(holds(term.text)) || find((cell) => { const t = parseTerm(cell, true); return t && t.code === term.code ? t.code : ''; });
    if (details.total_delivery_term) places.delivery_term_total = { row: details.total_delivery_term.row, col: details.total_delivery_term.col, text: details.total_delivery_term.raw };
    if (details.currency) places.currency = find((cell) => (CURRENCY_CODE.test(cell) && currencyIn(cell) === details.currency ? details.currency : ''));
    for (const f of Object.keys(places)) if (!places[f]) delete places[f];
  }

  const LEGAL_FORMS = new Set('ltd limited co company inc incorporated corp corporation llc llp plc gmbh mbh ag kg ohg ug bv nv sa sas sarl srl spa sl slu ab as oy aps pty pte sti san tic ticaret sanayi limited sirketi anonim ve and und et y'.split(' '));
  function partyWords(value) {
    return fold(value).replace(/\b(?:[a-z]\.){1,}[a-z]?\b\.?/g, (m) => m.replace(/\./g, '')).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  }
  // The company name without its address and legal form: "Holmvik Trading B.V., Rotterdam" -> "holmviktrading".
  function partyCore(value) {
    const name = String(value).split(/[,;\n|](?!\s*(?:ltd|limited|inc|llc|co|corp)\b)/i)[0];
    const words = partyWords(name), core = words.filter((w) => !LEGAL_FORMS.has(w));
    return (core.length ? core : words).join('');
  }
  function sameParty(a, b) {
    if (partyCore(a) === partyCore(b)) return true;
    // One side may continue with the address without a comma: "Nordhaus Handels GmbH Hamburg".
    const [short, long] = [partyWords(a), partyWords(b)].sort((x, y) => x.length - y.length);
    return short.length > 1 && LEGAL_FORMS.has(short[short.length - 1]) && short.every((w, i) => w === long[i]);
  }
  function samePlace(a, b) {
    const words = (v) => fold(v).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !['port', 'of', 'seaport', 'airport', 'limani', 'harbour', 'harbor'].includes(w));
    const [short, long] = [words(a), words(b)].sort((x, y) => x.length - y.length);
    return !short.length || short.every((w, i) => w === long[i]);
  }

  // ---------- carton numbers ----------
  // "1-5", "C/No. 1–5", "1-3, 7" -> [{ prefix, from, to }]. Returns null when the text cannot be read with certainty.
  function parseCartonNumbers(value) {
    const text = fold(value).replace(/[–—~至]/g, '-').replace(/\b(?:to|bis)\b/g, '-')
      .replace(/\b(?:c\s*\/\s*no?s?|ctns?|cartons?|kartons?|cases?|box(?:es)?|koli|kap|colis|bultos?|cajas?|packages?|pkgs?|nos?|nr)\b\.?/g, ' ').replace(/[#箱号號第:]/g, ' ').trim();
    if (!text) return null;
    const ranges = [];
    for (const part of text.split(/\s*[,;+&]\s*/)) {
      const match = /^([a-z]{0,3})\s*(\d{1,9})(?:\s*-\s*([a-z]{0,3})\s*(\d{1,9}))?$/.exec(part.trim());
      if (!match) return null;
      const from = Number(match[2]), to = match[4] == null ? from : Number(match[4]);
      if (to < from || (match[3] && match[3] !== match[1])) return null;
      ranges.push({ prefix: match[1], from, to });
    }
    return ranges;
  }
  // Notes under the table ("C/No. 1-168") do not count, so only rows with a quantity are looked at.
  function hasCartonRanges(rows, headerRow, mapping) {
    const structFields = structuralFieldsInTable(rows, headerRow, mapping);
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
      if (isSubtotalRow(first)) continue;
      if (isTotalRow(first) || isStructuralTotal(row, first, mapping, structFields)) return false;
      if (mapping.quantity != null && parseNumber(row[mapping.quantity]) == null) continue;
      if ((parseCartonNumbers(row[mapping.cartons]) || []).some((range) => range.to > range.from)) return true;
    }
    return false;
  }
  const rangeText = (r) => r.prefix.toUpperCase() + r.from + (r.to > r.from ? '-' + r.prefix.toUpperCase() + r.to : '');

  // Total cartons of one document. Mixed cartons ("5" on two lines) are counted once.
  function countCartons(items) {
    const seen = new Set();
    for (const it of items) for (const r of it._cartonRanges || [])
      for (let n = r.from; n <= r.to && seen.size < 1e6; n++) seen.add(r.prefix + n);
    return seen.size;
  }

  function unitIn(value) {
    const text = String(value == null ? '' : value).trim();
    const direct = canonicalUnit(text);
    if (direct) return direct;
    const match = /^[+-]?(?:\d+(?:[,.]\d+)*|[,.]\d+)\s*([\p{L}²]+\.?)$/u.exec(text);
    return match ? canonicalUnit(match[1]) : '';
  }

  const isUnitWord = (value) => canonicalUnit(value) !== '';

  const HEADER_GENERIC_UNIT = new Set(['unit', 'units', 'no', 'nos', 'nr', 'u']);
  function headerUnit(header) {
    const text = fold(header).trim();
    if (!text) return '';
    for (const match of text.matchAll(/[([]([^)\]]+)[)\]]/g)) {
      const inner = match[1].trim().replace(/^in\s+/, '');
      if (HEADER_GENERIC_UNIT.has(inner)) continue;
      const unit = canonicalUnit(inner);
      if (unit) return unit;
    }
    const slash = /\/\s*([^\s/]+)\s*$/.exec(text);
    if (slash && !HEADER_GENERIC_UNIT.has(slash[1])) {
      const unit = canonicalUnit(slash[1]);
      if (unit) return unit;
    }
    const tail = /\s+([^\s]+)$/.exec(text);
    if (tail && !HEADER_GENERIC_UNIT.has(tail[1])) {
      const unit = canonicalUnit(tail[1]);
      if (unit) return unit;
    }
    return '';
  }

  // Turn raw rows into line items using the mapping. Stops at the final totals row.
  function extractItems(rows, headerRow, mapping, rowRefs, styleOverride, headers) {
    const items = [];
    const style = styleOverride || detectNumberStyle(rows, headerRow, mapping);
    const headerCells = headers || (headerRow >= 0 ? (rows[headerRow] || []) : []);
    const structFields = structuralFieldsInTable(rows, headerRow, mapping);
    const headerUnits = {
      quantity: mapping.quantity != null ? headerUnit(headerCells[mapping.quantity]) : '',
      cartons: mapping.cartons != null ? headerUnit(headerCells[mapping.cartons]) : '',
      net_weight: mapping.net_weight != null ? headerUnit(headerCells[mapping.net_weight]) : '',
      gross_weight: mapping.gross_weight != null ? headerUnit(headerCells[mapping.gross_weight]) : ''
    };
    // Some lists write the numbers ("1-5") in the column where others write the count ("5").
    const rangesInCount = mapping.carton_no == null && mapping.cartons != null && hasCartonRanges(rows, headerRow, mapping);
    const cartonCol = rangesInCount ? mapping.cartons : mapping.carton_no;
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const get = (f) => (mapping[f] != null ? row[mapping[f]] : undefined);
      const first = row.find((c) => String(c == null ? '' : c).trim() !== '');
      if (first === undefined) continue;                       // blank line
      const label = String(first).trim();
      if (isSubtotalRow(label)) continue;
      if (isTotalRow(label) || isStructuralTotal(row, label, mapping, structFields)) break; // totals block
      const item = { row: r + 1 };
      for (const f of Object.keys(mapping)) {
        const raw = get(f);
        if (f === 'hs_code' && typeof raw === 'number') item[f] = hsFromNumber(raw);
        else item[f] = (COMPARE_NUM.includes(f) || f === 'pcs_per_carton') ? parseNumber(raw, style) : (raw == null ? '' : String(raw).trim());
      }
      item._units = {
        quantity: unitIn(get('quantity')) || unitIn(item.unit) || headerUnits.quantity,
        cartons: unitIn(get('cartons')) || headerUnits.cartons,
        net_weight: unitIn(get('net_weight')) || headerUnits.net_weight,
        gross_weight: unitIn(get('gross_weight')) || headerUnits.gross_weight
      };
      if (cartonCol != null) {
        const raw = String(row[cartonCol] == null ? '' : row[cartonCol]).trim();
        item.carton_no = raw;
        if (raw) item._cartonRanges = parseCartonNumbers(raw);
        // Without a separate count column the count follows from the numbers.
        if (rangesInCount || mapping.cartons == null) {
          item.cartons = item._cartonRanges ? countCartons([item]) : null;
          item._cartonsCounted = true;
        }
      }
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

  const COMMA_AMBIGUOUS_FIELDS = ['net_weight', 'gross_weight', 'unit_price'];
  function hasAmbiguousNumbers(rows, headerRow, mapping) {
    if (detectNumberStyle(rows, headerRow, mapping)) return false;
    const map = mapping || {};
    const cols = Object.keys(map).filter((f) => COMPARE_NUM.includes(f)).map((f) => map[f]);
    const commaCols = COMMA_AMBIGUOUS_FIELDS.filter((f) => map[f] != null).map((f) => map[f]);
    const structFields = structuralFieldsInTable(rows, headerRow, map);
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const first = String(row.find((c) => String(c == null ? '' : c).trim() !== '') || '').trim();
      if (isSubtotalRow(first)) continue;
      if (isTotalRow(first) || isStructuralTotal(row, first, map, structFields)) break;
      const values = cols.length ? cols.map((c) => row[c]) : row;
      if (values.some((v) => /^\s*\d{1,3}(?:\.\d{3})+\s*$/.test(String(v == null ? '' : v)))) return true;
      // Single comma with 3 digits in weight or unit price is ambiguous when no other number sets the style.
      if (commaCols.some((c) => /^\s*[+-]?(?:[$€£₺¥￥]\s*)?[1-9]\d{0,2},\d{3}(?:\s*[\p{L}²]+\.?)?\s*$/u.test(String(row[c] == null ? '' : row[c])))) return true;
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
    // Charge lines and shared cartons are explanations, not checks that could not be done.
    const notices = (result.notices || []).filter((notice) => !['charge_line', 'carton_shared'].includes(notice.code)).length;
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

  // ---------- product descriptions ----------
  const UNIT_WORDS = new Set('x mm cm dm m km g gr kg mg l ml cl pc pcs inch in ft v w kw a ah mah hz bar psi gsm oz lb m2 mm2'.split(' '));
  // With these words the order carries meaning: "USB to HDMI" is not "HDMI to USB".
  const ORDER_WORDS = new Set('to from with without for into on zu mit ohne fur auf avec sans pour con sin para ile icin'.split(' '));
  const NEUTRAL_WORDS = new Set(['the', 'and', 'of']);
  const WORD_FORMS = { grey: 'gray', colour: 'color' };

  // Split a description into words and measures: "Towel, 70 x 140cm" -> ["towel", "70x140cm"].
  function descriptionParts(value) {
    const text = fold(value).replace(/⁄/g, '/').replace(/[’'`´](?=s\b)/g, '').replace(/\bt[\s-]?shirts?\b/g, 'tshirt').replace(/(\d),(\d)/g, '$1.$2');
    const parts = [];
    let end = -1, last = null;
    for (const match of text.matchAll(/(?<![\p{L}\p{N}])[+-]\d+(?:\.\d+)?|\d+(?:[./]\d+)?|\p{Script=Han}+|(?:(?!\p{Script=Han})\p{L})+|%/gu)) {
      let word = match[0];
      const isNumber = /\d/.test(word), glued = match.index === end && !HAN.test(word);
      end = match.index + word.length;
      const isUnit = !isNumber && UNIT_WORDS.has(word);
      // Keep measures together, so "2 x 3 m" and "3 x 2 m" stay different.
      if (last && ((last.number && (glued || isUnit || word === '%')) || (isNumber && (glued || (last.number && last.text.endsWith('x')))))) {
        last.text += word; last.number = true; continue;
      }
      if (!isNumber) {
        if (NEUTRAL_WORDS.has(word)) { last = null; continue; }
        if (word.length > 3 && /[^sui]s$/.test(word)) word = word.slice(0, -1); // plural
        word = WORD_FORMS[word] || word;
      }
      last = { text: word, number: isNumber };
      parts.push(last);
    }
    return parts;
  }
  // Two descriptions with the same key are the same product for certain: same words, only the order or the punctuation differs.
  function descriptionKey(value) {
    const words = descriptionParts(value).map((p) => p.text);
    if (!words.length) return normKey(value);
    return (words.some((w) => ORDER_WORDS.has(w)) ? words : words.slice().sort()).join(' ');
  }

  const CONTRASTS = [
    'black white red blue green yellow gray brown beige pink purple orange navy siyah beyaz kirmizi mavi yesil sari gri kahverengi pembe mor turuncu lacivert',
    'men women boy girl kid baby male female erkek kadin cocuk bebek', 'xs s m l xl xxl xxxl small medium large', 'left right sol sag'
  ].map((list) => new Set(list.split(' ')));

  function similarWords(a, b) {
    if (a === b) return 1;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    if (short.length >= 3 && long.startsWith(short)) return 0.8;                    // "assort" / "assorted"
    if (short.length < 5 || long.length - short.length > 1) return 0;
    let i = 0, j = 0;                                                               // one letter typed wrong or left out
    while (i < short.length && short[i] === long[i]) i++;
    while (j < short.length - i && short[short.length - 1 - j] === long[long.length - 1 - j]) j++;
    return short.length - i - j <= 1 ? 0.9 : 0;
  }

  // 0..1. Used only to decide whether to ask the user, never to match on its own.
  function descriptionSimilarity(a, b) {
    const split = (parts) => parts.flatMap((p) => (HAN.test(p.text) ? [...p.text].map((text) => ({ text })) : [p]));
    const x = split(a), y = split(b);
    if (!x.length || !y.length) return 0;
    const numbers = (parts) => parts.filter((p) => p.number).map((p) => p.text);
    const nx = numbers(x), ny = numbers(y);
    if (nx.length && ny.length && !nx.every((n) => ny.includes(n)) && !ny.every((n) => nx.includes(n))) return 0; // different sizes
    for (const group of CONTRASTS) {
      const cx = x.filter((p) => group.has(p.text)), cy = y.filter((p) => group.has(p.text));
      if (cx.length && cy.length && !cx.some((p) => cy.some((q) => q.text === p.text))) return 0; // white / blue
    }
    const left = y.map((p) => p.text);
    let total = 0;
    for (const p of x) {
      let best = 0, at = -1;
      left.forEach((w, i) => { const s = similarWords(p.text, w); if (s > best) { best = s; at = i; } });
      if (at >= 0) { total += best; left.splice(at, 1); }
    }
    return 2 * total / (x.length + y.length);
  }

  const ID_ARROW = ' => ';
  const sameItemId = (invoiceKey, packingKey) => invoiceKey + ID_ARROW + packingKey;

  // Lines left without a partner: which ones look like the same product? Each line is suggested at most once.
  function suggestPairs(ga, gb, answers) {
    const list = (groups, other) => [...groups].filter(([k]) => !other.has(k))
      .map(([key, lines]) => ({ key, lines, parts: descriptionParts(lines[0].description), qty: sum(lines, 'quantity') }))
      .filter((g) => !g.lines.every(isChargeLine));
    const left = list(ga, gb), right = list(gb, ga), scored = [];
    if (left.length * right.length > 250000) return [];
    for (const a of left) for (const b of right) {
      if (answers[sameItemId(a.key, b.key)] === false) continue;
      const score = descriptionSimilarity(a.parts, b.parts);
      const sameQty = a.qty != null && a.qty === b.qty;
      if (score >= (sameQty ? 0.4 : 0.55)) scored.push({ a: a.key, b: b.key, score: score + (sameQty ? 0.1 : 0) });
    }
    scored.sort((x, y) => y.score - x.score);
    const used = new Set(), out = [];
    for (const s of scored) {
      if (used.has('a' + s.a) || used.has('b' + s.b)) continue;
      used.add('a' + s.a); used.add('b' + s.b); out.push(s);
    }
    return out;
  }

  const confusableSku = (k) => String(k || '').toLowerCase().replace(/o/g, '0').replace(/[il]/g, '1');

  // Unmatched SKUs that differ only by O/0 or I/l/1, with similar descriptions or the same quantity.
  function suggestSkuPairs(ga, gb, answers) {
    const list = (groups, other) => [...groups].filter(([k]) => !other.has(k))
      .map(([key, lines]) => ({ key, lines, norm: confusableSku(key), parts: descriptionParts(lines[0].description), qty: sum(lines, 'quantity') }))
      .filter((g) => !g.lines.every(isChargeLine));
    const left = list(ga, gb), right = list(gb, ga), scored = [];
    if (left.length * right.length > 250000) return [];
    for (const a of left) for (const b of right) {
      if (a.key === b.key || a.norm !== b.norm) continue;
      if (answers[sameItemId(a.key, b.key)] === false) continue;
      const descSim = descriptionSimilarity(a.parts, b.parts);
      const sameQty = a.qty != null && b.qty != null && closeEnough(a.qty, b.qty, 0);
      if (descSim >= 0.4 || sameQty) scored.push({ a: a.key, b: b.key, score: descSim + (sameQty ? 1 : 0) });
    }
    scored.sort((x, y) => y.score - x.score);
    const used = new Set(), out = [];
    for (const s of scored) {
      if (used.has('a' + s.a) || used.has('b' + s.b)) continue;
      used.add('a' + s.a); used.add('b' + s.b); out.push(s);
    }
    return out;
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
    const goodsA = a.filter((it) => !isChargeLine(it)), goodsB = b.filter((it) => !isChargeLine(it));
    if (ok(goodsA, 'sku') && ok(goodsB, 'sku')) return 'sku';
    if (ok(a, 'description') && ok(b, 'description')) return 'description';
    return 'order';
  }

  function keyOf(it, key, idx) {
    if (key === 'order') return '#' + idx;
    if (key === 'description') return descriptionKey(it.description);
    const skuKey = normKey(it.sku);
    if (skuKey) return skuKey;
    if (isChargeLine(it)) return 'charge:' + (descriptionKey(it.description) || '#' + idx);
    return '';
  }

  /**
   * Compare an invoice and a packing list.
   * opts.sameItems: the user's answers to "is this the same product?", as { [sameItemId]: true | false }.
   * Every issue has "at": the places it is about, as { doc, line | total | detail | missing, field }.
   * "line" is the index of the item in the list that was passed in.
   * @returns {{key, pairs, issues, notices, totals, declaredTotals, explanation}}
   */
  function compare(invoice, packing, opts) {
    const tolPct = (opts && opts.weightTolerancePct != null) ? opts.weightTolerancePct : 0.5;
    const key = chooseKey(invoice, packing);
    const issues = [];
    const notices = [];
    const add = (severity, code, params, ref, at) => issues.push({ severity, type: code, code, params, message: MESSAGES.en(code, params), ref: ref || null, at: at || [] });
    const position = { invoice: new Map(invoice.map((it, i) => [it, i])), packing: new Map(packing.map((it, i) => [it, i])) };
    const spots = (doc, lines, ...fields) => lines.flatMap((line) => fields.map((field) => ({ doc, line: position[doc].get(line), field })));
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
          add('warning', 'nonpositive_value', { doc, row: line.row, field, value }, null, spots(doc, [line], field));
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
    const answers = (opts && opts.sameItems) || {};
    const suggested = new Map(), answered = [];
    if (key === 'description' || key === 'sku') {
      const displayOf = (line) => (key === 'sku' ? String(line.sku || line.description || '') : String(line.description || ''));
      for (const [id, same] of Object.entries(answers)) {
        const [ka, kb] = id.split(ID_ARROW), la = ga.get(ka), lb = gb.get(kb);
        if (!la || !lb || gb.has(ka) || ga.has(kb)) continue;
        answered.push({ id, same, a: displayOf(la[0]), b: displayOf(lb[0]) });
        if (same) { gb.set(ka, lb); gb.delete(kb); }
      }
      const suggester = key === 'sku' ? suggestSkuPairs : suggestPairs;
      for (const s of suggester(ga, gb, answers)) suggested.set(s.a, s.b);
    }
    const suggestedPacking = new Set(suggested.values());
    const keys = [...new Set([...ga.keys(), ...gb.keys()])].filter((k) => !suggestedPacking.has(k));
    const pairs = [];
    const checkedPairs = [];
    const UNIT_COMPARE_FIELDS = ['quantity', 'net_weight', 'gross_weight'];
    const mixedUnitFields = { invoice: new Set(), packing: new Set() };

    for (const k of keys) {
      const la = ga.get(k) || [], lb = gb.get(suggested.has(k) ? suggested.get(k) : k) || [];
      const merge = (doc, lines) => {
        if (!lines.length) return null;
        const out = Object.assign({}, lines[0]);
        out._units = Object.assign({}, lines[0]._units || {});
        out._mixedUnits = {};
        for (const f of UNIT_COMPARE_FIELDS) {
          const units = [...new Set(lines.map((l) => l._units && l._units[f]).filter(Boolean))];
          if (units.length > 1) {
            out._mixedUnits[f] = units;
            out._units[f] = '';
            mixedUnitFields[doc].add(f);
          } else if (units.length === 1) {
            out._units[f] = units[0];
          }
        }
        for (const f of ADDITIVE_NUM) out[f] = out._mixedUnits[f] ? null : lines.some((l) => l[f] != null) ? sum(lines, f) : null;
        for (const f of ['hs_code', 'unit', 'origin']) {
          if (out[f] == null || String(out[f]).trim() === '') {
            const withVal = lines.find((l) => l[f] != null && String(l[f]).trim() !== '');
            if (withVal) out[f] = withVal[f];
          }
        }
        out.rows = lines.map((l) => l.row);
        out.lines = lines.map((l) => position[doc].get(l));
        return out;
      };
      const a = merge('invoice', la), b = merge('packing', lb);
      const any = a || b;
      const skuText = any.sku == null ? '' : String(any.sku).trim();
      const descText = any.description == null ? '' : String(any.description).trim();
      let label = (key === 'sku' ? skuText : descText) || skuText || descText || k;
      if (key === 'sku' && skuText && descText) label += ' · ' + descText;
      const pair = { key: k, label: String(label), invoice: a, packing: b, diffs: {}, unchecked: [] };
      pairs.push(pair);
      const both = (field) => spots('invoice', la, field).concat(spots('packing', lb, field));
      const ownField = key === 'sku' && skuText ? 'sku' : 'description';

      for (const [doc, lines, side] of [['invoice', la, a], ['packing', lb, b]]) {
        if (side) {
          for (const f of UNIT_COMPARE_FIELDS) {
            const mixed = side._mixedUnits && side._mixedUnits[f];
            if (mixed) {
              pair.diffs[f] = true;
              add('warning', 'units_differ', { label: String(label), doc, field: f, aUnit: mixed[0], bUnit: mixed[1] }, k, spots(doc, lines, f));
            }
          }
        }
        const prices = new Set(lines.map((line) => line.unit_price).filter((price) => price != null));
        if (prices.size > 1) add('warning', 'mixed_unit_price', { label: String(label), doc }, k, spots(doc, lines, 'unit_price'));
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
          add('error', 'mixed_hs_code', { label: String(label), doc, values: hsValues }, k, spots(doc, lines, 'hs_code'));
        const originValues = [...origins.values()];
        if (originValues.length > 1)
          add('warning', 'mixed_origin', { label: String(label), doc, values: originValues }, k, spots(doc, lines, 'origin'));
      }

      if (suggested.has(k)) {
        // Not sure enough to compare, and not sure enough to call it missing. Ask.
        pair.suggested = sameItemId(k, suggested.get(k));
        // The question must not hide a quantity difference: show it, and mark both numbers.
        const nameOfSide = (side) => (key === 'sku' ? (side.sku && side.description ? `${side.sku} · ${side.description}` : String(side.sku || side.description)) : String(side.description));
        const params = { a: nameOfSide(a), b: nameOfSide(b), aRows: a.rows, bRows: b.rows };
        const qtyDiffers = a.quantity != null && b.quantity != null && !closeEnough(a.quantity, b.quantity, 0);
        if (qtyDiffers) params.quantity = [a.quantity, b.quantity];
        add('warning', 'possible_match', params, pair.suggested, both(key === 'sku' ? 'sku' : 'description').concat(qtyDiffers ? both('quantity') : []));
        continue;
      }
      if (!a) { add('error', 'missing_on_invoice', { label: String(label), rows: b.rows }, k, spots('packing', lb, ownField).concat({ doc: 'invoice', missing: k })); continue; }
      if (!b) {
        const chargeLines = la.filter(isChargeLine);
        const goodsLines = la.filter((line) => !isChargeLine(line));
        for (const line of chargeLines)
          note('charge_line', { label: String(line.description || line.sku || label) });
        if (goodsLines.length)
          add('error', 'missing_on_packing', { label: String(label), rows: goodsLines.map((line) => line.row) }, k, spots('invoice', goodsLines, ownField).concat({ doc: 'packing', missing: k }));
        continue;
      }

      const goodsA = la.filter((line) => !isChargeLine(line));
      const goodsB = lb.filter((line) => !isChargeLine(line));
      if (goodsA.length && goodsB.length) checkedPairs.push({ pair, a, b, la: goodsA, lb: goodsB });

      for (const f of COMPARE_NUM) {
        if (a[f] == null || b[f] == null) continue;
        const ua = a._units && a._units[f], ub = b._units && b._units[f];
        const isWeight = f === 'net_weight' || f === 'gross_weight';
        if (ua && ub && ua !== ub && ['quantity', 'net_weight', 'gross_weight'].includes(f)) {
          if (isWeight && WEIGHT_TO_KG[ua] && WEIGHT_TO_KG[ub]) {
            const aKg = toKg(a[f], ua), bKg = toKg(b[f], ub);
            if (!closeEnough(aKg, bKg, tolPct)) {
              pair.diffs[f] = true;
              add('warning', 'num_mismatch', { label: String(label), field: f, a: a[f], b: b[f], aUnit: WEIGHT_UNIT_LABEL[ua], bUnit: WEIGHT_UNIT_LABEL[ub], converted: true }, k, both(f));
            }
            continue;
          }
          pair.diffs[f] = true;
          add('warning', 'units_differ', { label: String(label), field: f, aUnit: ua, bUnit: ub }, k, both(f));
          continue;
        }
        const same = isWeight ? closeEnough(a[f], b[f], tolPct) : closeEnough(a[f], b[f], 0);
        if (!same) {
          pair.diffs[f] = true;
          add(f === 'quantity' || f === 'cartons' ? 'error' : 'warning', 'num_mismatch', { label: String(label), field: f, a: a[f], b: b[f] }, k, both(f));
        }
      }
      for (const f of COMPARE_TEXT) {
        if (key === f) continue;
        if (f === 'unit' && ((a._mixedUnits && a._mixedUnits.quantity) || (b._mixedUnits && b._mixedUnits.quantity)
          || (a.quantity != null && b.quantity != null && a._units && b._units && a._units.quantity && b._units.quantity && a._units.quantity !== b._units.quantity))) continue;
        const va = a[f], vb = b[f];
        if (va == null || vb == null || va === '' || vb === '') continue;
        const unitA = f === 'unit' ? unitIn(va) : '';
        const unitB = f === 'unit' ? unitIn(vb) : '';
        const originA = f === 'origin' ? canonicalOrigin(va) : '';
        const originB = f === 'origin' ? canonicalOrigin(vb) : '';
        const same = f === 'hs_code' ? hsSame(va, vb)
          : f === 'unit' && unitA && unitB ? unitA === unitB
            : f === 'origin' && originA && originB ? originA === originB
              : normText(va) === normText(vb) || (f === 'description' && descriptionKey(va) === descriptionKey(vb));
        if (!same) {
          pair.diffs[f] = true;
          add(f === 'hs_code' ? 'error' : 'warning', 'text_mismatch', { label: String(label), field: f, a: va, b: vb }, k, both(f));
        }
      }
    }

    // Report fields that could not be compared across matched goods pairs.
    if (checkedPairs.length) {
      const TEXT_CHECK_FIELDS = new Set(['hs_code', 'unit', 'origin']);
      const OPTIONAL_COL_FIELDS = new Set(['unit', 'origin', 'unit_price', 'amount']);
      const hasVal = (p, side, field) => TEXT_CHECK_FIELDS.has(field)
        ? p[side][field] != null && String(p[side][field]).trim() !== ''
        : p[side === 'a' ? 'la' : 'lb'].some((line) => line[field] != null);
      const hasCol = (p, side, field) => p[side === 'a' ? 'la' : 'lb'].some((line) => field in line);
      const isMissing = (p, side, field) => TEXT_CHECK_FIELDS.has(field)
        ? p[side][field] == null || String(p[side][field]).trim() === ''
        : p[side === 'a' ? 'la' : 'lb'].some((line) => line[field] == null);
      for (const field of ['quantity', 'hs_code', 'cartons', 'net_weight', 'gross_weight', 'unit', 'origin', 'unit_price', 'amount']) {
        const hasInvoice = checkedPairs.some((p) => hasVal(p, 'a', field));
        const hasPacking = checkedPairs.some((p) => hasVal(p, 'b', field));
        if (OPTIONAL_COL_FIELDS.has(field)) {
          const colA = checkedPairs.some((p) => hasCol(p, 'a', field));
          const colB = checkedPairs.some((p) => hasCol(p, 'b', field));
          if (!colA || !colB || (!hasInvoice && !hasPacking)) continue;
        } else {
          const alwaysReport = field === 'quantity' || field === 'hs_code';
          if (!hasInvoice || !hasPacking) {
            if (alwaysReport) note('field_not_checked', { field, doc: !hasInvoice && !hasPacking ? 'either' : !hasInvoice ? 'invoice' : 'packing', items: [] });
            if (field === 'quantity') for (const p of checkedPairs) p.pair.unchecked.push('quantity');
            continue;
          }
        }
        const missingInvoice = [];
        const missingPacking = [];
        for (const p of checkedPairs) {
          const missA = isMissing(p, 'a', field), missB = isMissing(p, 'b', field);
          if (missA) missingInvoice.push(p.pair.label);
          if (missB) missingPacking.push(p.pair.label);
          if (missA || missB) p.pair.unchecked.push(field);
        }
        if (missingInvoice.length) note('field_not_checked', { field, doc: 'invoice', items: missingInvoice });
        if (missingPacking.length) note('field_not_checked', { field, doc: 'packing', items: missingPacking });
      }
    }

    // Checks inside each document.
    const lineNetGtGross = new Set();
    const checkRowWeight = (doc, it) => {
      const nu = it._units && it._units.net_weight, gu = it._units && it._units.gross_weight;
      if (it.net_weight == null || it.gross_weight == null) return;
      if (nu && gu && nu !== gu) {
        if (!WEIGHT_TO_KG[nu] || !WEIGHT_TO_KG[gu]) return;
        if (toKg(it.net_weight, nu) > toKg(it.gross_weight, gu)) {
          lineNetGtGross.add(doc);
          add('error', 'net_gt_gross', {
            doc, row: it.row, net: it.net_weight, gross: it.gross_weight,
            netUnit: WEIGHT_UNIT_LABEL[nu], grossUnit: WEIGHT_UNIT_LABEL[gu], converted: true
          }, null, spots(doc, [it], 'net_weight', 'gross_weight'));
        }
        return;
      }
      if (it.net_weight > it.gross_weight) {
        lineNetGtGross.add(doc);
        add('error', 'net_gt_gross', { doc, row: it.row, net: it.net_weight, gross: it.gross_weight }, null, spots(doc, [it], 'net_weight', 'gross_weight'));
      }
    };
    invoice.forEach((it) => {
      if (it.quantity != null && it.unit_price != null && it.amount != null) {
        const expect = Math.round(it.quantity * it.unit_price * 100) / 100;
        if (Math.abs(expect - it.amount) > 0.011 + Math.abs(expect) * 0.0001)
          add('warning', 'math', { row: it.row, qty: it.quantity, price: it.unit_price, expect, amount: it.amount }, null, spots('invoice', [it], 'amount'));
      }
      checkRowWeight('invoice', it);
      if (it.hs_code != null && it.hs_code !== '') checkHs(it.hs_code, 'invoice', it.row, add, spots('invoice', [it], 'hs_code'));
    });
    packing.forEach((it) => {
      checkRowWeight('packing', it);
      if (it.hs_code != null && it.hs_code !== '') checkHs(it.hs_code, 'packing', it.row, add, spots('packing', [it], 'hs_code'));
    });
    const sharedCartonItems = (items) => {
      const shared = new Set();
      const entries = [];
      for (const item of items) {
        if (!item._cartonRanges) continue;
        for (const r of item._cartonRanges) entries.push({ item, ...r });
      }
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          const a = entries[i], b = entries[j];
          if (a.item === b.item || a.prefix !== b.prefix) continue;
          if (a.from <= b.to && b.from <= a.to) { shared.add(a.item); shared.add(b.item); }
        }
      }
      return shared;
    };
    const checkCartonMath = (doc, items) => {
      const shared = sharedCartonItems(items);
      for (const it of items) {
        if (shared.has(it)) continue;
        if (it.cartons == null || it.pcs_per_carton == null || it.quantity == null) continue;
        if (it.cartons <= 0 || it.pcs_per_carton <= 0 || it.quantity <= 0) continue;
        if (!Number.isInteger(it.cartons)) continue;
        const expect = Math.round(it.cartons * it.pcs_per_carton * 1000) / 1000;
        const minPartial = Math.round((it.cartons - 1) * it.pcs_per_carton * 1000) / 1000;
        if (it.quantity > expect + 1e-6 || it.quantity <= minPartial + 1e-6) {
          add('warning', 'carton_math', { doc, row: it.row, cartons: it.cartons, per: it.pcs_per_carton, expect, qty: it.quantity }, null, spots(doc, [it], 'quantity', 'cartons', 'pcs_per_carton'));
        }
      }
    };
    checkCartonMath('invoice', invoice);
    checkCartonMath('packing', packing);
    checkCartonNumbers('invoice', invoice, add, note, spots);
    checkCartonNumbers('packing', packing, add, note, spots);

    const totals = {};
    const declared = (opts && opts.declaredTotals) || {};
    const lineTotals = {};
    for (const f of ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount']) {
      const invoiceLines = f === 'amount' ? invoice : invoice.filter((line) => !isChargeLine(line));
      const packingLines = f === 'amount' ? packing : packing.filter((line) => !isChargeLine(line));
      const total = (doc, lines) => (mixedUnitFields[doc].has(f) ? null : f === 'cartons' && lines.some((l) => l._cartonsCounted && l._cartonRanges) ? countCartons(lines) : sum(lines, f));
      lineTotals[f] = { invoice: total('invoice', invoiceLines), packing: total('packing', packingLines) };
      const declaredField = f === 'amount' ? 'amount' : f;
      totals[f] = {
        invoice: lineTotals[f].invoice != null ? lineTotals[f].invoice : declared.invoice && declared.invoice[declaredField] != null ? declared.invoice[declaredField] : null,
        packing: lineTotals[f].packing != null ? lineTotals[f].packing : declared.packing && declared.packing[declaredField] != null ? declared.packing[declaredField] : null
      };
    }

    for (const doc of ['invoice', 'packing']) {
      if (lineNetGtGross.has(doc)) continue;
      const docDecl = declared[doc] || {};
      let net = null, gross = null;
      if (docDecl.net_weight != null && docDecl.gross_weight != null) {
        net = docDecl.net_weight; gross = docDecl.gross_weight;
      } else if ((lineTotals.net_weight[doc] == null) !== (lineTotals.gross_weight[doc] == null)) {
        net = totals.net_weight[doc]; gross = totals.gross_weight[doc];
      }
      if (net != null && gross != null && net > gross)
        add('error', 'net_gt_gross', { doc, net, gross }, null, [{ doc, total: 'net_weight' }, { doc, total: 'gross_weight' }]);
    }

    for (const f of ['cartons', 'net_weight', 'gross_weight', 'quantity']) {
      const invDeclared = declared.invoice && declared.invoice[f];
      const packDeclared = declared.packing && declared.packing[f];
      const invLine = lineTotals[f].invoice, packLine = lineTotals[f].packing;
      const invTotal = invDeclared != null ? invDeclared : invLine;
      const packTotal = packDeclared != null ? packDeclared : packLine;
      if (invTotal != null && packTotal != null && (invLine == null || packLine == null)) {
        const same = f.endsWith('weight') ? closeEnough(invTotal, packTotal, tolPct) : closeEnough(invTotal, packTotal, 0);
        if (!same) add('error', 'declared_total_mismatch', { field: f, a: invTotal, b: packTotal }, null, [{ doc: 'invoice', total: f }, { doc: 'packing', total: f }]);
      }
      for (const [doc, declaredValue, lineValue] of [['invoice', invDeclared, invLine], ['packing', packDeclared, packLine]]) {
        if (declaredValue == null || lineValue == null) continue;
        const same = f.endsWith('weight') ? closeEnough(declaredValue, lineValue, tolPct) : closeEnough(declaredValue, lineValue, 0);
        if (!same) add('warning', 'declared_vs_lines', { doc, field: f, declared: declaredValue, lines: lineValue }, null, [{ doc, total: f }]);
      }
      if (['cartons', 'net_weight', 'gross_weight'].includes(f)) {
        const invoiceMissing = invDeclared == null && invLine == null && !mixedUnitFields.invoice.has(f);
        const packingMissing = packDeclared == null && packLine == null && !mixedUnitFields.packing.has(f);
        if (invoiceMissing || packingMissing) {
          const missing = invoiceMissing && packingMissing ? 'either' : invoiceMissing ? 'invoice' : 'packing';
          note('total_not_found', { field: f, doc: missing });
        }
      }
    }

    const refsA = (opts && opts.references && opts.references.invoice) || {};
    const refsB = (opts && opts.references && opts.references.packing) || {};
    for (const field of ['invoice_number', 'purchase_order', 'transport_reference', 'lc_number', 'contract_number']) {
      const a = refsA[field], b = refsB[field];
      if (a && b && normKey(a) !== normKey(b)) add('error', 'reference_mismatch', { field, a, b }, null, [{ doc: 'invoice', detail: field }, { doc: 'packing', detail: field }]);
    }
    if (opts && opts.details) {
      if (!refsA.invoice_number || !refsB.invoice_number)
        note('detail_not_found', { field: 'invoice_number', doc: !refsA.invoice_number && !refsB.invoice_number ? 'either' : !refsA.invoice_number ? 'invoice' : 'packing' });
      checkDetails(opts.details, add, note, { invoice, packing, spots, declared });
    }

    for (const doc of (opts && opts.ambiguousNumberDocs) || [])
      add('warning', 'ambiguous_number', { doc });

    for (const [doc, docTotals, lines, lineAmount] of [
      ['invoice', declared.invoice || {}, invoice, lineTotals.amount.invoice],
      ['packing', declared.packing || {}, packing, lineTotals.amount.packing]
    ]) {
      const goodsAmount = sum(lines.filter((l) => !isChargeLine(l)), 'amount');
      const subBase = (docTotals.freight != null || docTotals.insurance != null) && docTotals.total_amount != null && goodsAmount != null ? goodsAmount : lineAmount;
      if (docTotals.subtotal != null && subBase != null && !closeEnough(docTotals.subtotal, subBase, 0))
        add('warning', 'amount_arithmetic', { doc, check: 'lines', a: subBase, b: docTotals.subtotal }, null, [{ doc, total: 'amount' }]);
      if (docTotals.total_amount != null && docTotals.subtotal != null) {
        const expected = docTotals.subtotal + (docTotals.freight || 0) + (docTotals.insurance || 0);
        if (!closeEnough(expected, docTotals.total_amount, 0)) add('warning', 'amount_arithmetic', { doc, check: 'invoice', a: expected, b: docTotals.total_amount }, null, [{ doc, total: 'amount' }]);
      }
    }

    const order = { error: 0, warning: 1, info: 2 };
    // Questions first: the answer changes what the rest of the list says.
    const rank = (issue) => (issue.code === 'possible_match' ? -1 : order[issue.severity]);
    issues.sort((x, y) => rank(x) - rank(y));
    return { key, pairs, issues, notices, totals, declaredTotals: declared, answered, explanation: explainDifference(pairs, 'quantity') };
  }

  // Which items make up the difference between the two total quantities?
  // Returns null when the totals agree or cannot be compared (different units, or a document without quantities).
  function explainDifference(pairs, field) {
    const goods = pairs.filter((p) => ![p.invoice, p.packing].some((side) => side && isChargeLine(side)));
    if (goods.some((p) => [p.invoice, p.packing].some((s) => s && s._mixedUnits && s._mixedUnits[field]))) return null;
    const has = (side) => goods.some((p) => p[side] && p[side][field] != null);
    if (!has('invoice') || !has('packing')) return null;
    const units = new Set(goods.flatMap((p) => [p.invoice, p.packing]).map((s) => s && s._units && s._units[field]).filter(Boolean));
    if (units.size > 1) return null;
    const round = (n) => Math.round(n * 1000) / 1000;
    const parts = [];
    let invoice = 0, packing = 0;
    for (const p of goods) {
      const a = (p.invoice && p.invoice[field]) || 0, b = (p.packing && p.packing[field]) || 0;
      invoice += a; packing += b;
      if (Math.abs(a - b) < 1e-9) continue;
      const item = p.invoice || p.packing;
      parts.push({ label: String(item.sku && normKey(item.sku) === p.key ? item.sku : item.description || p.label), diff: round(a - b), missing: !p.invoice ? 'invoice' : !p.packing ? 'packing' : null });
    }
    const diff = round(invoice - packing);
    if (!diff) return null;
    parts.sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
    return { field, invoice: round(invoice), packing: round(packing), diff, parts };
  }

  function checkCartonNumbers(doc, items, add, note, spots) {
    const entries = [], unreadable = [];
    for (const item of items) {
      if (!item.carton_no) continue;
      if (!item._cartonRanges) { unreadable.push(item); continue; }
      for (const range of item._cartonRanges) entries.push({ item, ...range });
    }
    // Excel turns "1-5" into a date, stored as a number around 46000. Do not read that as carton 46027.
    const small = entries.some((e) => e.to < 10000);
    for (const e of entries.slice()) if (small && e.from === e.to && e.from >= 36526 && e.from < 73051) { entries.splice(entries.indexOf(e), 1); unreadable.push(e.item); }
    if (unreadable.length) note('carton_unreadable', { doc, rows: unreadable.map((it) => it.row), value: String(unreadable[0].carton_no) });
    if (!entries.some((e) => e.to > e.from) && entries.length < 2) return;

    const name = (item) => String(item.sku || item.description || rowEN(item.row));
    const gaps = [], shared = new Map();
    entries.sort((x, y) => (x.prefix < y.prefix ? -1 : x.prefix > y.prefix ? 1 : x.from - y.from || x.to - y.to));
    let last = null, covered = 0;
    for (const e of entries) {
      if (!last || last.prefix !== e.prefix) { last = e; covered += e.to - e.from + 1; continue; }
      if (e.from === last.from && e.to === last.to) { // the whole range twice: several products in the same cartons
        const id = rangeText(e);
        if (!shared.has(id)) shared.set(id, [name(last.item)]);
        shared.get(id).push(name(e.item));
        continue;
      }
      if (e.from <= last.to) {
        add('warning', 'carton_overlap', {
          doc, a: name(last.item), b: name(e.item), aRange: rangeText(last), bRange: rangeText(e),
          cartons: rangeText({ prefix: e.prefix, from: e.from, to: Math.min(e.to, last.to) }), rows: [last.item.row, e.item.row]
        }, null, spots(doc, [last.item, e.item], 'carton_no'));
      } else if (e.from > last.to + 1) gaps.push({ from: last, to: e, missing: { prefix: e.prefix, from: last.to + 1, to: e.from - 1 } });
      covered += Math.max(0, e.to - Math.max(e.from - 1, last.to));
      if (e.to > last.to) last = e;
    }
    for (const [cartons, items2] of shared) note('carton_shared', { doc, cartons, items: items2 });
    const missing = gaps.reduce((n, g) => n + g.missing.to - g.missing.from + 1, 0);
    if (gaps.length > 5 && missing > covered) note('carton_not_sequential', { doc });
    else if (!unreadable.length) for (const g of gaps) {
      add('warning', 'carton_gap', { doc, cartons: rangeText(g.missing), before: rangeText(g.from), after: rangeText(g.to), rows: [g.from.item.row, g.to.item.row] },
        null, spots(doc, [g.from.item, g.to.item], 'carton_no'));
    } else if (gaps.length) note('carton_not_sequential', { doc });
  }

  function checkDetails(details, add, note, ctx) {
    const a = details.invoice || {}, b = details.packing || {};
    const at = (field, other) => [{ doc: 'invoice', detail: field }, { doc: 'packing', detail: other || field }];
    const missing = (field, x, y) => note('detail_not_found', { field, doc: !x && !y ? 'either' : !x ? 'invoice' : 'packing' });

    const roles = ['buyer', 'consignee'].filter((role) => a[role] && b[role])
      .filter((role, i, all) => !i || a[role] !== a[all[0]] || b[role] !== b[all[0]]); // one "Consignee / Importer" box is one check
    for (const role of roles) if (!sameParty(a[role], b[role])) add('warning', 'detail_mismatch', { field: role, a: a[role], b: b[role] }, null, at(role));
    if (!roles.length) {
      const x = a.buyer || a.consignee, y = b.buyer || b.consignee;
      if (!x || !y) missing('buyer', x, y);
      // The buyer and the consignee can be two different companies, so this is not an error.
      else if (!sameParty(x, y)) note('party_roles_differ', { a: x, b: y, aRole: a.buyer ? 'buyer' : 'consignee', bRole: b.buyer ? 'buyer' : 'consignee' });
    }

    // Compare seller/shipper/exporter only when the same label appears on both sides.
    const senderRoles = ['seller', 'shipper', 'exporter'].filter((role) => a[role] && b[role])
      .filter((role, i, all) => !all.slice(0, i).some((prev) => a[role] === a[prev] && b[role] === b[prev]));
    for (const role of senderRoles)
      if (!sameParty(a[role], b[role])) add('warning', 'detail_mismatch', { field: role, a: a[role], b: b[role] }, null, at(role));

    // Compare loading and discharge ports only when both sides write them.
    for (const port of ['port_of_loading', 'port_of_discharge'])
      if (a[port] && b[port] && !samePlace(a[port], b[port])) add('warning', 'detail_mismatch', { field: port, a: a[port], b: b[port] }, null, at(port));

    // Compare country of origin from document labels, or label on one side against a single-origin column on the other.
    const sameOrigin = (x, y) => {
      const cx = canonicalOrigin(x), cy = canonicalOrigin(y);
      return cx && cy ? cx === cy : normText(x) === normText(y);
    };
    const colOrigins = (items) => {
      const m = new Map();
      for (const it of items || []) {
        if (!it.origin || isChargeLine(it)) continue;
        const k = canonicalOrigin(it.origin) || normText(it.origin);
        if (k && !m.has(k)) m.set(k, String(it.origin));
      }
      return m;
    };
    const invCol = colOrigins(ctx && ctx.invoice), plCol = colOrigins(ctx && ctx.packing);
    if (invCol.size <= 1 && plCol.size <= 1) {
      if (a.origin && b.origin) {
        if (!sameOrigin(a.origin, b.origin)) add('warning', 'detail_mismatch', { field: 'origin', a: a.origin, b: b.origin }, null, at('origin'));
      } else if (a.origin && !b.origin && plCol.size === 1) {
        const bVal = [...plCol.values()][0];
        if (!sameOrigin(a.origin, bVal)) {
          const plSpots = ctx && ctx.spots ? ctx.spots('packing', ctx.packing.filter((l) => l.origin && !isChargeLine(l)), 'origin') : [];
          add('warning', 'detail_mismatch', { field: 'origin', a: a.origin, b: bVal }, null, [{ doc: 'invoice', detail: 'origin' }, ...plSpots]);
        }
      } else if (!a.origin && b.origin && invCol.size === 1) {
        const aVal = [...invCol.values()][0];
        if (!sameOrigin(aVal, b.origin)) {
          const invSpots = ctx && ctx.spots ? ctx.spots('invoice', ctx.invoice.filter((l) => l.origin && !isChargeLine(l)), 'origin') : [];
          add('warning', 'detail_mismatch', { field: 'origin', a: aVal, b: b.origin }, null, [...invSpots, { doc: 'packing', detail: 'origin' }]);
        }
      }
    }

    const hasBreakdown = (doc) => {
      const decl = ctx && ctx.declared && ctx.declared[doc];
      if (decl && (decl.freight != null || decl.insurance != null)) return true;
      const items = ctx && ctx[doc];
      return !!(items && items.some(isChargeLine));
    };
    for (const [doc, d] of [['invoice', a], ['packing', b]]) {
      if (d.delivery_term_labelled && d.delivery_term && d.total_delivery_term && d.delivery_term.code !== d.total_delivery_term.code && !hasBreakdown(doc)) {
        add('warning', 'mixed_delivery_term', { doc, a: d.delivery_term.code, b: d.total_delivery_term.code }, null, [
          { doc, detail: 'delivery_term' },
          { doc, detail: 'delivery_term_total' }
        ]);
      }
    }

    const s = a.delivery_term, t = b.delivery_term;
    if (!s || !t) missing('delivery_term', s, t);
    else if (s.code !== t.code) add('error', 'detail_mismatch', { field: 'delivery_term', a: s.text, b: t.text }, null, at('delivery_term'));
    else if (!samePlace(s.place, t.place)) add('warning', 'detail_mismatch', { field: 'delivery_term', a: s.text, b: t.text }, null, at('delivery_term'));

    for (const [doc, d] of [['invoice', a], ['packing', b]])
      if (d.currencies && d.currencies.length > 1) add('warning', 'mixed_currency', { doc, values: d.currencies }, null, [{ doc, detail: 'currency' }]);
    if (!a.currency || !b.currency) missing('currency', a.currency, b.currency);
    else if (!sameCurrency(a.currency, b.currency)) add('error', 'detail_mismatch', { field: 'currency', a: a.currency, b: b.currency }, null, at('currency'));
  }

  /** Everything the comparison needs from one document. "mapping" and "headerRow" come from detectTable or from the user. */
  function readDocument(rows, table, options) {
    const o = options || {};
    const filled = fillMerged(rows, rows.merges, table.mapping);
    const places = { totals: {}, details: {} };
    const details = extractDetails(rows, table.headerRow, table.mapping, table.headers);
    placeDetails(rows, table.headerRow, table.mapping || {}, details, places.details);
    return {
      items: extractItems(filled, table.headerRow, table.mapping, o.refs, o.numberStyle, table.headers),
      declared: extractDeclaredTotals(rows, table.headerRow, table.mapping, o.numberStyle, places.totals),
      references: extractReferences(rows, table.headerRow, places.details),
      details, places,
      ambiguous: !o.numberStyle && hasAmbiguousNumbers(rows, table.headerRow, table.mapping),
      mergedNumbers: filled.hasNumericMerge
    };
  }
  function compareDocuments(invoice, packing, opts) {
    const sides = [['invoice', invoice], ['packing', packing]];
    const pick = (field) => ({ invoice: invoice[field], packing: packing[field] });
    return compare(invoice.items, packing.items, Object.assign({
      declaredTotals: pick('declared'), references: pick('references'), details: pick('details'),
      ambiguousNumberDocs: sides.filter(([, d]) => d.ambiguous).map(([doc]) => doc),
      mergedNumericDocs: sides.filter(([, d]) => d.mergedNumbers).map(([doc]) => doc)
    }, opts));
  }

  function hsSame(a, b) {
    const x = normHs(a), y = normHs(b);
    if (!x || !y) return true;
    // Codes may be written at different lengths (6 vs 8/10 digits). Compare the shared prefix, at least 6 digits.
    const n = Math.min(x.length, y.length);
    if (n < 6) return x === y;
    return x.slice(0, n) === y.slice(0, n);
  }

  function checkHs(v, doc, row, add, at) {
    const d = normHs(v);
    if (d.length < 6) add('warning', 'hs_short', { doc, row, value: String(v) }, null, at);
    else if (d.length > 10 && d.length !== 12) add('warning', 'hs_length', { doc, row, value: String(v), digits: d.length }, null, at);
  }

  const formatters = new Map(); // one per language: making a new one for every number is slow
  function fmt(n, locale) {
    if (n == null) return '—';
    const key = locale || 'en-US';
    if (!formatters.has(key)) formatters.set(key, new Intl.NumberFormat(key, { maximumFractionDigits: 3 }));
    return formatters.get(key).format(Number(n));
  }

  // Where an item sits: "row 12" for spreadsheets, "page 2, line 7" for PDFs.
  function rowRef(r, w) { return r && typeof r === 'object' ? `${w.page} ${r.page}, ${w.line} ${r.line}` : `${w.row} ${r}`; }
  function rowsRef(rs, w) { return rs.some((r) => r && typeof r === 'object') ? rs.map((r) => rowRef(r, w)).join('; ') : `${w.row} ${rs.join(', ')}`; }
  const WORDS_EN = { row: 'row', page: 'page', line: 'line' };
  const rowEN = (r) => rowRef(r, WORDS_EN), rowsEN = (rs) => rowsRef(rs, WORDS_EN);

  const DETAIL_LABELS = {
    buyer: 'Buyer', consignee: 'Consignee', seller: 'Seller', shipper: 'Shipper', exporter: 'Exporter',
    delivery_term: 'Delivery term', port_of_loading: 'Port of loading', port_of_discharge: 'Port of discharge',
    origin: 'Country of origin', currency: 'Currency', invoice_number: 'Invoice number'
  };
  const REF_LABELS = {
    invoice_number: 'Invoice number', purchase_order: 'Purchase order', transport_reference: 'AWB / B/L number',
    lc_number: 'L/C number', contract_number: 'Contract number'
  };
  const docEN = (doc) => (doc === 'invoice' ? 'invoice' : 'packing list');

  // Issue texts. Other languages live in src/i18n.js and use the same codes and params.
  const EN = {
    missing_on_invoice: (p) => `"${p.label}" is on the packing list (${rowsEN(p.rows)}) but not on the invoice.`,
    missing_on_packing: (p) => `"${p.label}" is on the invoice (${rowsEN(p.rows)}) but not on the packing list.`,
    num_mismatch: (p, f) => p.converted
      ? `"${p.label}": ${FIELD_LABELS[p.field].toLowerCase()} is ${f(p.a)} ${p.aUnit} on the invoice but ${f(p.b)} ${p.bUnit} on the packing list (compared after unit conversion).`
      : `"${p.label}": ${FIELD_LABELS[p.field].toLowerCase()} is ${f(p.a)} on the invoice but ${f(p.b)} on the packing list.`,
    text_mismatch: (p) => `"${p.label}": ${FIELD_LABELS[p.field]} is "${p.a}" on the invoice but "${p.b}" on the packing list.`,
    nonpositive_value: (p, f) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: ${FIELD_LABELS[p.field].toLowerCase()} is ${f(p.value)}.`,
    math: (p, f) => `Invoice ${rowEN(p.row)}: ${f(p.qty)} × ${f(p.price)} = ${f(p.expect)}, but the amount says ${f(p.amount)}.`,
    carton_math: (p, f) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: ${f(p.cartons)} cartons × ${f(p.per)} per carton = ${f(p.expect)}, but quantity says ${f(p.qty)}.`,
    net_gt_gross: (p, f) => p.converted
      ? `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${p.row != null ? rowEN(p.row) : 'total'}: net weight (${f(p.net)} ${p.netUnit}) is higher than gross weight (${f(p.gross)} ${p.grossUnit}) (compared after unit conversion).`
      : `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${p.row != null ? rowEN(p.row) : 'total'}: net weight (${f(p.net)}) is higher than gross weight (${f(p.gross)}).`,
    hs_short: (p) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: HS code "${p.value}" has fewer than 6 digits.`,
    hs_length: (p) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: HS code "${p.value}" has an unusual length (${p.digits} digits).`,
    declared_total_mismatch: (p, f) => `Total ${FIELD_LABELS[p.field].toLowerCase()}: ${f(p.a)} on the invoice, ${f(p.b)} on the packing list.`,
    declared_vs_lines: (p, f) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} declared ${FIELD_LABELS[p.field].toLowerCase()} (${f(p.declared)}) does not match the line sum (${f(p.lines)}).`,
    total_not_found: (p) => p.doc === 'either'
      ? `${FIELD_LABELS[p.field]}: not found in either document, not checked.`
      : `${FIELD_LABELS[p.field]}: not found on the ${p.doc === 'invoice' ? 'invoice' : 'packing list'}, not checked.`,
    field_not_checked: (p) => {
      const where = p.doc === 'either' ? 'in either document' : 'on the ' + docEN(p.doc);
      return p.items && p.items.length
        ? `${FIELD_LABELS[p.field]}: missing ${where} for ${p.items.join(', ')}, not checked.`
        : `${FIELD_LABELS[p.field]}: not found ${where}, not checked.`;
    },
    charge_line: (p) => `"${p.label}" looks like a charge or service line; it was not looked for on the packing list.`,
    mixed_unit_price: (p) => `"${p.label}" has different unit prices on several lines in the ${p.doc}; the first price is used.`,
    mixed_hs_code: (p) => `"${p.label}" has different HS codes on several lines of the ${p.doc === 'invoice' ? 'invoice' : 'packing list'}: ${p.values.join(', ')}.`,
    mixed_origin: (p) => `"${p.label}" has different origins on several lines of the ${p.doc === 'invoice' ? 'invoice' : 'packing list'}: ${p.values.join(', ')}.`,
    ambiguous_number: (p) => `Numbers like 1.234 are ambiguous in the ${p.doc}; checked as 1.234. Fix the decimal style if this is wrong.`,
    merged_numeric_cells: () => 'Merged cells in number columns: check those totals by hand.',
    units_differ: (p) => `"${p.label}": ${p.field && FIELD_LABELS[p.field] ? FIELD_LABELS[p.field].toLowerCase() + ' ' : ''}units differ (${p.aUnit} vs ${p.bUnit}), check by hand.`,
    reference_mismatch: (p) => `${REF_LABELS[p.field]} is "${p.a}" on the invoice but "${p.b}" on the packing list.`,
    amount_arithmetic: (p, f) => p.check === 'lines'
      ? `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} line amounts total ${f(p.a)}, but the subtotal says ${f(p.b)}.`
      : `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} subtotal, freight and insurance total ${f(p.a)}, but the document total says ${f(p.b)}.`,
    possible_match: (p) => `"${p.a}" on the invoice (${rowsEN(p.aRows)}) and "${p.b}" on the packing list (${rowsEN(p.bRows)}) may be the same product.`,
    carton_overlap: (p) => `Carton ${p.cartons} is listed twice on the ${docEN(p.doc)}: for "${p.a}" (${p.aRange}) and for "${p.b}" (${p.bRange}).`,
    carton_gap: (p) => `Carton ${p.cartons} is not listed on the ${docEN(p.doc)}: the numbers go from ${p.before} to ${p.after}.`,
    carton_shared: (p) => `Carton ${p.cartons} holds several items on the ${docEN(p.doc)} (${p.items.join(', ')}); read as mixed cartons.`,
    carton_unreadable: (p) => `Carton numbers on the ${docEN(p.doc)} (${rowsEN(p.rows)}) could not be read ("${p.value}"), so skipped numbers were not checked.`,
    carton_not_sequential: (p) => `Carton numbers on the ${docEN(p.doc)} do not run in order, so skipped numbers were not checked.`,
    detail_mismatch: (p) => `${DETAIL_LABELS[p.field]} is "${p.a}" on the invoice but "${p.b}" on the packing list.`,
    detail_not_found: (p) => `${DETAIL_LABELS[p.field]}: not found ${p.doc === 'either' ? 'in either document' : 'on the ' + docEN(p.doc)}, not checked.`,
    party_roles_differ: (p) => `The invoice names the ${p.aRole} "${p.a}" and the packing list names the ${p.bRole} "${p.b}". These can be two companies, so they were not compared.`,
    mixed_currency: (p) => `The ${docEN(p.doc)} uses more than one currency: ${p.values.join(', ')}.`,
    mixed_delivery_term: (p) => `The ${docEN(p.doc)} states ${p.a} in its delivery term but ${p.b} in its total row.`
  };
  const MESSAGES = { en: (code, params) => EN[code](params, (n) => fmt(n, 'en-US')) };

  // Minimal RFC 4180 CSV parser; auto-detects , ; tab or | over the first 50 non-empty rows.
  const CSV_DELIMS = [',', ';', '\t', '|'];
  const DECIMAL_COMMA_CELL = /^\s*[+-]?(?:(?:[$€£₺¥￥]|[A-Z]{3})\s*)?\d+(?:\.\d{3})*,\d+(?:\s*[\p{L}²]+\.?)?\s*$/u;
  function isDecimalComma(line, idx) {
    let left = idx - 1, right = idx + 1;
    while (left >= 0 && !',;\t|"'.includes(line[left])) left--;
    while (right < line.length && !',;\t|"'.includes(line[right])) right++;
    const lb = left >= 0 ? line[left] : '', rb = right < line.length ? line[right] : '';
    if (lb === ',' || lb === '"' || rb === ',' || rb === '"') return false;
    if (!';\t|'.includes(lb || ' ') && !';\t|'.includes(rb || ' ')) return false;
    return DECIMAL_COMMA_CELL.test(line.slice(left + 1, right));
  }
  function countUnquotedDelim(line, delim) {
    let count = 0, q = false, atStart = true;
    const checkDecimal = delim === ',' && /[;\t|]/.test(line);
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"') { if (line[i + 1] === '"') i++; else q = false; }
      } else if (c === '"' && atStart) {
        q = true; atStart = false;
      } else if (c === delim) {
        if (!checkDecimal || !isDecimalComma(line, i)) count++;
        atStart = true;
      } else {
        atStart = false;
      }
    }
    return count;
  }
  function detectDelimiter(text) {
    const lines = [];
    let start = 0, q = false, atStart = true;
    for (let i = 0; i <= text.length && lines.length < 50; i++) {
      const c = text[i];
      if (i === text.length || (!q && (c === '\n' || c === '\r'))) {
        const line = text.slice(start, i);
        if (line.trim()) lines.push(line);
        if (c === '\r' && text[i + 1] === '\n') i++;
        start = i + 1; q = false; atStart = true;
      } else if (q) {
        if (c === '"') { if (text[i + 1] === '"') i++; else q = false; }
      } else if (c === '"' && atStart) {
        q = true; atStart = false;
      } else if (',;\t|'.includes(c)) {
        atStart = true;
      } else {
        atStart = false;
      }
    }
    let best = ',', bestMulti = false, bestScore = 0;
    for (const delim of CSV_DELIMS) {
      const freq = new Map();
      let nonZero = 0;
      for (const line of lines) {
        const n = countUnquotedDelim(line, delim);
        if (!n) continue;
        nonZero++;
        freq.set(n, (freq.get(n) || 0) + 1);
      }
      for (const [cols, count] of freq) {
        const multi = count >= 2;
        const score = count * (count / nonZero) * cols;
        if ((multi && !bestMulti) || (multi === bestMulti && score > bestScore)) {
          best = delim; bestMulti = multi; bestScore = score;
        }
      }
    }
    return best;
  }
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    const delim = detectDelimiter(text);
    const rows = []; let row = [], cell = '', q = false, atStart = true;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && atStart) { q = true; atStart = false; }
      else if (c === delim) { row.push(cell); cell = ''; atStart = true; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = ''; atStart = true;
      } else { cell += c; atStart = false; }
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

  // CSV files saved by Excel are often not UTF-8. Bytes that are not valid UTF-8 are read as Chinese (GB18030)
  // when that gives known Chinese headings, otherwise as Western/Turkish text.
  function decodeText(buffer) {
    const bytes = new Uint8Array(buffer);
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { /* another encoding */ }
    const chinese = new TextDecoder('gb18030').decode(bytes);
    return /数量|數量|品名|单价|金额|净重|毛重|货号|箱号|装箱单|发票/.test(chinese) ? chinese : new TextDecoder('windows-1254').decode(bytes);
  }

  const EXACT_ONLY_TITLES = new Set(['invoice', 'rechnung', 'factura', 'facture', 'fatura']);
  const DOC_TITLE_FOLLOW_NOISE = /^(?:no|nr|num|number|numarasi|date|tarih|datum|fecha|to|currency|amount|total|value|val|ref|reference)\b/;
  function detectDocumentType(rows, headerRow) {
    if (!rows || !rows.length) return null;
    const limit = headerRow != null && headerRow >= 0 ? Math.min(headerRow, 20) : Math.min(rows.length, 15);
    const titles = (W && W.DOC_TITLES) || { invoice: [], packing: [] };
    let sawInvoice = false, sawPacking = false;
    for (let r = 0; r < limit; r++) {
      const row = rows[r] || [];
      for (let c = 0; c < row.length; c++) {
        const raw = String(row[c] == null ? '' : row[c]).trim();
        if (!raw || raw.length > 80) continue;
        if (/[:：]\s*\S/.test(raw)) continue;
        const folded = fold(raw).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        if (!folded) continue;
        for (const [kind, list] of [['invoice', titles.invoice], ['packing', titles.packing]]) {
          for (const phrase of list) {
            if (folded === phrase) {
              if (kind === 'invoice') sawInvoice = true; else sawPacking = true;
              break;
            }
            if (EXACT_ONLY_TITLES.has(phrase)) continue;
            if (HAN.test(phrase)) {
              const idx = folded.indexOf(phrase);
              if (idx >= 0 && !/号码|编号|号|日期/.test(folded.slice(idx + phrase.length, idx + phrase.length + 4))) {
                if (kind === 'invoice') sawInvoice = true; else sawPacking = true;
                break;
              }
            } else {
              const idx = (' ' + folded + ' ').indexOf(' ' + phrase + ' ');
              if (idx >= 0) {
                const after = folded.slice(idx + phrase.length).trim();
                if (!DOC_TITLE_FOLLOW_NOISE.test(after)) {
                  if (kind === 'invoice') sawInvoice = true; else sawPacking = true;
                  break;
                }
              }
            }
          }
        }
      }
    }
    if (sawInvoice && sawPacking) return 'both';
    if (sawInvoice) return 'invoice';
    if (sawPacking) return 'packing';
    return null;
  }

  function areDocumentsSwapped(invoiceDoc, packingDoc) {
    if (!invoiceDoc || !packingDoc || !invoiceDoc.rows || !packingDoc.rows) return false;
    const invType = detectDocumentType(invoiceDoc.rows, invoiceDoc.headerRow);
    const plType = detectDocumentType(packingDoc.rows, packingDoc.headerRow);
    if (invType === 'both' || plType === 'both') return false;
    return (invType === 'packing' && plType !== 'packing') || (plType === 'invoice' && invType !== 'invoice');
  }

  root.TradeDocCore = {
    VERSION, FIELDS, FIELD_LABELS, DETAIL_LABELS, fold, descriptionKey, sameItemId, parseCartonNumbers, sameParty,
    extractDetails, readDocument, compareDocuments, decodeText, isChargeLine, MESSAGES_EN: EN, MAX_FILE_SIZE, MAX_PDF_PAGES,
    detectTable, mapColumns, headerScore, extractItems, extractDeclaredTotals, extractReferences, detectNumberStyle, fillMerged,
    hasAmbiguousNumbers, clearDocument, isFileSizeAllowed, isPdfPageCountAllowed, summaryState,
    detectDocumentType, areDocumentsSwapped,
    rowRef, rowsRef, compare, parseNumber, isUnitWord, parseCSV, pickDefaultSheet, fmt
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocCore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
