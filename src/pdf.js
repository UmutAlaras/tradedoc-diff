// TradeDoc Diff — turns the words of a text PDF back into table rows.
// Input: pages of words with positions (from PDF.js). Output: rows of cells, like a spreadsheet.
// Pure functions, no PDF.js here, so they can be tested in Node.
(function (root) {
  'use strict';
  const C = root.TradeDocCore || (typeof require !== 'undefined' ? require('./core.js') : null);

  const NUM = /^[-+(]?[$€£¥]?\s?\d[\d.,' ]*\)?\s?(%|kg|kgs|g|pcs|ctns?)?$/i;
  const PAGE_LINE = /^(page|sayfa|seite|p\.)\s*\d+(\s*(of|\/|von|de)\s*\d+)?$/i;

  // Letters reach a little under the baseline and most of the font size above it.
  const low = (w) => w.y - (w.h || 8) * 0.25, high = (w) => w.y + (w.h || 8) * 0.85;

  // words: [{ str, x, y, w, h }] with y growing upwards (PDF coordinates).
  // Returns lines from top to bottom; each line is a list of cells { text, x0, x1, y0, y1 }.
  function toLines(words) {
    const ws = words.filter((w) => w.str && w.str.trim() !== '').sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const w of ws) {
      const tol = Math.max(2, (w.h || 8) * 0.45);
      let line = lines.find((l) => Math.abs(l.y - w.y) <= tol);
      if (!line) { line = { y: w.y, h: w.h || 8, words: [] }; lines.push(line); }
      line.words.push(w);
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) {
      l.words.sort((a, b) => a.x - b.x);
      const cells = [];
      for (const w of l.words) {
        const last = cells[cells.length - 1];
        const gap = last ? w.x - last.x1 : Infinity;
        // Words about one space apart belong to the same cell. Two numbers side by side never do.
        const bothNum = last && NUM.test(last.text) && NUM.test(w.str.trim());
        if (last && gap < (bothNum ? 1 : Math.max(2, (w.h || l.h) * 0.45))) { last.text += (gap > 0.5 ? ' ' : '') + w.str.trim(); last.x1 = Math.max(last.x1, w.x + w.w); last.y0 = Math.min(last.y0, low(w)); last.y1 = Math.max(last.y1, high(w)); }
        else cells.push({ text: w.str.trim(), x0: w.x, x1: w.x + w.w, y0: low(w), y1: high(w) });
      }
      l.cells = cells;
    }
    return lines;
  }

  // Part of a cell, from word a to word b, with its position estimated from the share of characters.
  function part(cell, words, a, b) {
    const total = words.join(' ').length || 1;
    const start = words.slice(0, a).join(' ').length + (a ? 1 : 0);
    const text = words.slice(a, b).join(' ');
    const w = cell.x1 - cell.x0;
    return { ...cell, text, x0: cell.x0 + w * start / total, x1: cell.x0 + w * (start + text.length) / total };
  }

  // PDF.js joins words that are closer than about half a character, so two narrow
  // column headings can arrive as one ("Qty Unit"). Split them when every part is a known heading.
  function splitHeaderCell(cell) {
    const words = cell.text.split(/\s+(?!\()/); // keep "(kg)" with the word before it
    const exact = (t) => { const s = C.headerScore(t); return s && s.score === 3; };
    if (words.length < 2 || words.length > 8 || exact(cell.text)) return [cell];
    for (let i = 1; i < words.length; i++) {
      const left = words.slice(0, i).join(' '), right = words.slice(i).join(' ');
      // Two known headings, or a known heading that ends in a unit, like "G.W. (kg) Carton size (cm)".
      if (exact(left) && (exact(right) || /\)$/.test(left))) return [part(cell, words, 0, i), part(cell, words, i, words.length)];
    }
    for (let i = 1; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
      const parts = [[0, i], [i, j], [j, words.length]];
      if (parts.every(([a, b]) => exact(words.slice(a, b).join(' ')))) return parts.map(([a, b]) => part(cell, words, a, b));
    }
    return [cell];
  }
  const headerCells = (cells) => cells.flatMap(splitHeaderCell);
  const hits = (cells) => Object.keys(C.mapColumns(cells.map((c) => c.text))).length;

  // A data cell that spans two columns was joined by PDF.js ("500 PCS", "3.20 1600.00").
  // Cut it where numbers start or end and place each piece under its own heading.
  function splitDataCell(cell, cols) {
    const over = cols.filter((c) => Math.min(c.x1, cell.x1) - Math.max(c.x0, cell.x0) > 0).length;
    const words = cell.text.split(/\s+/);
    if (over < 2 || words.length < 2) return [cell];
    const groups = [];
    words.forEach((w, i) => {
      const num = NUM.test(w);
      const last = groups[groups.length - 1];
      if (last && !num && !last.num) last.b = i + 1;
      else groups.push({ a: i, b: i + 1, num });
    });
    return groups.map((g) => part(cell, words, g.a, g.b));
  }

  // Headers that wrap ("Net" over "Weight (kg)") are joined with the line below when that finds more columns.
  function joinLines(a, b) {
    const cells = a.cells.map((c) => ({ ...c }));
    for (const c of b.cells) {
      const hit = cells.find((d) => Math.min(d.x1, c.x1) - Math.max(d.x0, c.x0) > -2);
      if (hit) { hit.text += ' ' + c.text; hit.x0 = Math.min(hit.x0, c.x0); hit.x1 = Math.max(hit.x1, c.x1); hit.y0 = Math.min(hit.y0, c.y0); hit.y1 = Math.max(hit.y1, c.y1); }
      else cells.push({ ...c });
    }
    cells.sort((x, y) => x.x0 - y.x0);
    return { y: a.y, h: a.h, cells };
  }

  function findHeader(lines) {
    let best = null;
    lines.forEach((l, i) => {
      const cells = headerCells(l.cells), n = hits(cells);
      if (n >= 2 && (!best || n > best.n)) best = { i, n, line: { ...l, cells }, span: 1 };
      const next = lines[i + 1];
      if (next && l.y - next.y < l.h * 2.2) {
        const j = joinLines(l, next);
        j.cells = headerCells(j.cells);
        const m = hits(j.cells);
        // Also take the second line when it adds nothing but words, like "(USD)" or "(kg)" under a heading.
        const wordsOnly = next.cells.every((c) => !NUM.test(c.text) && !/\d{3}/.test(c.text));
        if (m >= 2 && (m > n || (m === n && wordsOnly && next.cells.length <= cells.length)) && (!best || m >= best.n && (m > best.n || best.i === i))) best = { i, n: m, line: j, span: 2 };
      }
    });
    return best;
  }

  // Which header column does a cell belong to? Most horizontal overlap, else the nearest centre.
  function columnOf(cell, cols) {
    let bestI = 0, bestOv = -Infinity;
    cols.forEach((c, i) => {
      const ov = Math.min(c.x1, cell.x1) - Math.max(c.x0, cell.x0);
      const dist = Math.abs((c.x0 + c.x1) / 2 - (cell.x0 + cell.x1) / 2);
      const score = ov > 0 ? ov : -dist;
      if (score > bestOv) { bestOv = score; bestI = i; }
    });
    return bestI;
  }

  const around = (a, b) => (!a ? { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1 } : { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) });
  const boxesOf = (page, cells) => ({ page, cells: cells.map((c) => around(null, c)) });

  // pages: [[{ str, x, y, w, h }]]  ->  { rows, refs, boxes, columns, header }
  // refs[i] = { page, line } for row i; boxes[i] = { page, cells: [box or null] } says where its cells are;
  // columns = the headings' boxes, for cells that are empty; header = the row they are in.
  function pagesToRows(pages) {
    const transforms = pages.map((words) => (words && words._inv) || null);
    const extra = transforms.some(Boolean) ? { transforms } : {};
    const all = pages.map((words, p) => toLines(words).map((l, n) => ({ ...l, page: p + 1, n: n + 1 })));
    const flat = all.flat();
    const textCount = flat.reduce((s, l) => s + l.cells.length, 0);
    if (textCount === 0) { const e = new Error('No text found in this PDF.'); e.code = 'pdf_no_text'; throw e; }

    // Find the header on the first page that has one.
    let header = null, hp = -1;
    for (let p = 0; p < all.length && !header; p++) { const h = findHeader(all[p]); if (h) { header = h; hp = p; } }
    const plain = (l) => l.cells.map((c) => c.text);
    if (!header) return { rows: flat.map(plain), refs: flat.map((l) => ({ page: l.page, line: l.n })), boxes: flat.map((l) => boxesOf(l.page, l.cells)), columns: [], header: -1, ...extra };

    const cols = header.line.cells;
    const width = cols.length;
    const descCol = C.mapColumns(cols.map((c) => c.text)).description;
    const rows = [], refs = [], boxes = [];
    // Lines above the header stay as single rows (seller, buyer, invoice no...): they are never read as items.
    all[hp].slice(0, header.i).forEach((l) => { rows.push(plain(l)); refs.push({ page: l.page, line: l.n }); boxes.push(boxesOf(l.page, l.cells)); });
    rows.push(cols.map((c) => c.text)); refs.push({ page: header.line.page || hp + 1, line: header.i + 1 }); boxes.push(boxesOf(hp + 1, cols));

    let prev = null;
    for (let p = hp; p < all.length; p++) {
      let lines = p === hp ? all[p].slice(header.i + header.span) : all[p];
      if (p > hp) {
        // A repeated header on later pages: drop it and everything above it (page title, company name).
        const again = findHeader(lines);
        if (again && again.n >= Math.max(2, header.n - 1)) lines = lines.slice(again.i + again.span);
      }
      for (const l of lines) {
        const joined = l.cells.map((c) => c.text).join(' ').trim();
        if (PAGE_LINE.test(joined)) continue;
        const row = new Array(width).fill(''), places = new Array(width).fill(null);
        for (const c of l.cells.flatMap((c) => splitDataCell(c, cols))) { const i = columnOf(c, cols); row[i] = row[i] ? row[i] + ' ' + c.text : c.text; places[i] = around(places[i], c); }
        // A line with text only in the description column, right under an item, is that item's description wrapping.
        const filled = row.map((v, i) => (v !== '' ? i : -1)).filter((i) => i >= 0);
        // So is a unit that wrapped under its number ("12,000" over "meters"), alone or next to the description.
        const wraps = (i) => i === descCol || (NUM.test(prev.row[i]) && C.isUnitWord(row[i]));
        if (prev && descCol != null && filled.length && filled.every(wraps) && prev.y - l.y < l.h * 1.9 && prev.page === l.page) {
          for (const i of filled) {
            prev.row[i] = (prev.row[i] ? prev.row[i] + ' ' : '') + row[i];
            prev.places[i] = around(prev.places[i], places[i]);
          }
          prev.y = l.y;
          continue;
        }
        rows.push(row); refs.push({ page: l.page, line: l.n }); boxes.push({ page: l.page, cells: places });
        prev = { row, places, y: l.y, page: l.page };
      }
    }
    return { rows, refs, boxes, columns: cols.map((c) => around(null, c)), header: header.i, ...extra };
  }

  const isIdentity = ([a, b, c, d, e, f]) =>
    Math.abs(a - 1) < 1e-6 && Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6 && Math.abs(d - 1) < 1e-6 && Math.abs(e) < 1e-6 && Math.abs(f) < 1e-6;
  const mulTransform = (B, A) => [
    B[0] * A[0] + B[2] * A[1], B[1] * A[0] + B[3] * A[1],
    B[0] * A[2] + B[2] * A[3], B[1] * A[2] + B[3] * A[3],
    B[0] * A[4] + B[2] * A[5] + B[4], B[1] * A[4] + B[3] * A[5] + B[5]
  ];
  function invertTransform([a, b, c, d, e, f]) {
    const det = a * d - b * c;
    if (Math.abs(det) < 1e-12) return null;
    return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
  }
  function transformBox(box, m) {
    if (!m) return box;
    const [a, b, c, d, e, f] = m;
    const xs = [], ys = [];
    for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) { xs.push(a * x + c * y + e); ys.push(b * x + d * y + f); }
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }

  function readingRowBox(sheet, r) {
    const row = sheet.boxes[r], cells = row ? row.cells.filter(Boolean) : [];
    if (!cells.length) return null;
    const box = cells.reduce(around, null);
    if (r > sheet.header) for (const c of sheet.columns) { box.x0 = Math.min(box.x0, c.x0); box.x1 = Math.max(box.x1, c.x1); }
    return box;
  }

  // The whole row. Table rows are as wide as the table, so their marks line up.
  function rowBox(sheet, r) {
    const box = readingRowBox(sheet, r);
    if (!box) return null;
    const page = sheet.boxes[r].page, inv = sheet.transforms && sheet.transforms[page - 1];
    return { page, ...transformBox(box, inv) };
  }

  // One cell; an empty cell gets the place under its heading. With "text", only that part of the cell.
  function cellBox(sheet, r, col, text) {
    const row = sheet.boxes[r], whole = readingRowBox(sheet, r);
    if (!whole) return null;
    const inv = sheet.transforms && sheet.transforms[row.page - 1];
    let box = row.cells[col];
    if (!box) {
      const head = sheet.columns[col];
      return head ? { page: row.page, ...transformBox({ x0: head.x0, x1: head.x1, y0: whole.y0, y1: whole.y1 }, inv) } : null;
    }
    const all = String(sheet.rows[r][col]), at = text ? all.indexOf(text) : -1;
    if (at >= 0 && text.length < all.length) {
      const w = box.x1 - box.x0;
      box = { ...box, x0: box.x0 + w * at / all.length, x1: box.x0 + w * (at + text.length) / all.length };
    }
    return { page: row.page, ...transformBox(box, inv) };
  }

  // PDF coordinates -> percent of the drawn page. view = { width, height, transform } from PDF.js getViewport({ scale: 1 }).
  function toPage(box, view) {
    const [a, b, c, d, e, f] = view.transform;
    const xs = [], ys = [];
    for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) { xs.push(a * x + c * y + e); ys.push(b * x + d * y + f); }
    const left = Math.min(...xs), top = Math.min(...ys);
    return { left: left / view.width * 100, top: top / view.height * 100, width: (Math.max(...xs) - left) / view.width * 100, height: (Math.max(...ys) - top) / view.height * 100 };
  }

  const ROTATE_TO_UPRIGHT = {
    0: null,
    90: [0, -1, 1, 0, 0, 0],
    180: [-1, 0, 0, -1, 0, 0],
    270: [0, 1, -1, 0, 0, 0]
  };
  function viewToUpright(view) {
    if (!view || !view.transform) return null;
    const [a, b, c, d, e, f] = view.transform;
    const m = [a, -b, c, -d, e, view.height - f];
    return isIdentity(m) ? null : m;
  }
  function textAngle(a, b) {
    if (Math.abs(a) < 1e-6 && Math.abs(b) < 1e-6) return 0;
    const rad = Math.atan2(b, a), q = Math.round(rad * 2 / Math.PI);
    if (Math.abs(rad - q * Math.PI / 2) > Math.PI / 12) return null; // ignore diagonal text
    return ((q * 90) % 360 + 360) % 360;
  }

  // PDF.js text items -> words in reading orientation; boxes map back to raw PDF coordinates via _inv.
  function wordsFromTextContent(items, view) {
    const kept = items.filter((it) => it.str && it.str.trim() !== '');
    if (!kept.length) return [];
    const M = viewToUpright(view);
    const counts = { 0: 0, 90: 0, 180: 0, 270: 0 };
    const angles = kept.map((it) => {
      const [ta, tb] = it.transform;
      const na = M ? M[0] * ta + M[2] * tb : ta;
      const nb = M ? M[1] * ta + M[3] * tb : tb;
      const ang = textAngle(na, nb);
      if (ang != null) counts[ang]++;
      return ang;
    });
    let dominant = 0;
    for (const ang of [90, 180, 270]) if (counts[ang] > counts[dominant]) dominant = ang;
    const filterAngle = counts[dominant] > 0;
    const R = ROTATE_TO_UPRIGHT[dominant];
    const F = M && R ? mulTransform(R, M) : (R || M);
    const active = F && !isIdentity(F) ? F : null;
    const scale = active ? (Math.hypot(active[0], active[1]) || 1) : 1;
    const words = [];
    for (let i = 0; i < kept.length; i++) {
      if (filterAngle && angles[i] !== dominant) continue;
      const it = kept[i], t = it.transform;
      const x = active ? active[0] * t[4] + active[2] * t[5] + active[4] : t[4];
      const y = active ? active[1] * t[4] + active[3] * t[5] + active[5] : t[5];
      const h = (it.height || Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]) || 8) * scale;
      words.push({ str: it.str, x, y, w: it.width * scale, h });
    }
    if (active) Object.defineProperty(words, '_inv', { value: invertTransform(active) });
    if (dominant === 90 || dominant === 270) Object.defineProperty(words, '_turned', { value: true });
    return words;
  }

  root.TradeDocPdf = { toLines, pagesToRows, wordsFromTextContent, rowBox, cellBox, toPage };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocPdf;
})(typeof globalThis !== 'undefined' ? globalThis : this);
