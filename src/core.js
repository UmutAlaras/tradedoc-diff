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
    const limit = Math.min(rows.length, 40);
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

  // "1,234.50" / "1.234,50" / "1 234" / "12.5 kg" / "$1,000" -> number
  function parseNumber(v) {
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
      if (parts.length > 2) s = s.replace(/\./g, '');
    }
    const n = parseFloat(s);
    return isFinite(n) ? n : null;
  }

  function normText(v) {
    return String(v == null ? '' : v).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function normHs(v) {
    return String(v == null ? '' : v).replace(/[^0-9]/g, '');
  }
  function normKey(v) {
    return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  const TOTAL_ROW = /^(sub ?total|grand total|total|totals|sum|toplam)\b/i;

  // Turn raw rows into line items using the mapping. Stops at the totals row.
  function extractItems(rows, headerRow, mapping, rowRefs) {
    const items = [];
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const get = (f) => (mapping[f] != null ? row[mapping[f]] : undefined);
      const first = row.find((c) => String(c == null ? '' : c).trim() !== '');
      if (first === undefined) continue;                       // blank line
      if (TOTAL_ROW.test(String(first).trim())) break;          // totals block
      const item = { row: r + 1 };
      for (const f of Object.keys(mapping)) {
        const raw = get(f);
        if (f === 'hs_code' && typeof raw === 'number') item[f] = hsFromNumber(raw);
        else item[f] = COMPARE_NUM.includes(f) ? parseNumber(raw) : (raw == null ? '' : String(raw).trim());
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
    const add = (severity, code, params, ref) => issues.push({ severity, type: code, code, params, message: MESSAGES.en(code, params), ref: ref || null });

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
        for (const f of COMPARE_NUM) out[f] = lines.some((l) => l[f] != null) ? sum(lines, f) : null;
        out.rows = lines.map((l) => l.row);
        return out;
      };
      const a = merge(la), b = merge(lb);
      const any = a || b;
      let label = any[key === 'order' ? 'description' : key] || any.sku || any.description || k;
      if (key === 'sku' && any.description) label += ' · ' + any.description;
      const pair = { key: k, label: String(label), invoice: a, packing: b, diffs: {} };
      pairs.push(pair);

      if (!a) { add('error', 'missing_on_invoice', { label: String(label), rows: b.rows }, k); continue; }
      if (!b) { add('error', 'missing_on_packing', { label: String(label), rows: a.rows }, k); continue; }

      for (const f of COMPARE_NUM) {
        if (a[f] == null || b[f] == null) continue;
        const isWeight = f === 'net_weight' || f === 'gross_weight';
        const same = isWeight ? closeEnough(a[f], b[f], tolPct) : closeEnough(a[f], b[f], 0);
        if (!same) {
          pair.diffs[f] = true;
          add(f === 'quantity' || f === 'cartons' ? 'error' : 'warning', 'num_mismatch', { label: String(label), field: f, a: a[f], b: b[f] }, k);
        }
      }
      for (const f of COMPARE_TEXT) {
        if (key === f) continue;
        const va = a[f], vb = b[f];
        if (va == null || vb == null || va === '' || vb === '') continue;
        const same = f === 'hs_code' ? hsSame(va, vb) : normText(va) === normText(vb);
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
    for (const f of ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount']) {
      totals[f] = { invoice: sum(invoice, f), packing: sum(packing, f) };
    }

    const order = { error: 0, warning: 1, info: 2 };
    issues.sort((x, y) => order[x.severity] - order[y.severity]);
    return { key, pairs, issues, totals };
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
    math: (p, f) => `Invoice ${rowEN(p.row)}: ${f(p.qty)} × ${f(p.price)} = ${f(p.expect)}, but the amount says ${f(p.amount)}.`,
    net_gt_gross: (p, f) => `Packing list ${rowEN(p.row)}: net weight (${f(p.net)}) is higher than gross weight (${f(p.gross)}).`,
    hs_short: (p) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: HS code "${p.value}" has fewer than 6 digits.`,
    hs_length: (p) => `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'} ${rowEN(p.row)}: HS code "${p.value}" has an unusual length (${p.digits} digits).`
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

  root.TradeDocCore = { FIELDS, FIELD_LABELS, MESSAGES_EN: EN, detectTable, mapColumns, headerScore, extractItems, rowRef, rowsRef, compare, parseNumber, parseCSV, fmt };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocCore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
