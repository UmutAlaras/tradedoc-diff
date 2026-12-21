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
    const all = pages.map((words, p) => toLines(words).map((l, n) => ({ ...l, page: p + 1, n: n + 1 })));
    const flat = all.flat();
    const textCount = flat.reduce((s, l) => s + l.cells.length, 0);
    if (textCount === 0) { const e = new Error('No text found in this PDF.'); e.code = 'pdf_no_text'; throw e; }

    // Find the header on the first page that has one.
    let header = null, hp = -1;
    for (let p = 0; p < all.length && !header; p++) { const h = findHeader(all[p]); if (h) { header = h; hp = p; } }
    const plain = (l) => l.cells.map((c) => c.text);
    if (!header) return { rows: flat.map(plain), refs: flat.map((l) => ({ page: l.page, line: l.n })), boxes: flat.map((l) => boxesOf(l.page, l.cells)), columns: [], header: -1 };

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
        if (prev && descCol != null && filled.length === 1 && filled[0] === descCol && prev.y - l.y < l.h * 1.9 && prev.page === l.page) {
          prev.row[descCol] = (prev.row[descCol] ? prev.row[descCol] + ' ' : '') + row[descCol];
          prev.places[descCol] = around(prev.places[descCol], places[descCol]);
          prev.y = l.y;
          continue;
        }
        rows.push(row); refs.push({ page: l.page, line: l.n }); boxes.push({ page: l.page, cells: places });
        prev = { row, places, y: l.y, page: l.page };
      }
    }
    return { rows, refs, boxes, columns: cols.map((c) => around(null, c)), header: header.i };
  }

  // The whole row. Table rows are as wide as the table, so their marks line up.
  function rowBox(sheet, r) {
    const row = sheet.boxes[r], cells = row ? row.cells.filter(Boolean) : [];
    if (!cells.length) return null;
    const box = cells.reduce(around, null);
    if (r > sheet.header) for (const c of sheet.columns) { box.x0 = Math.min(box.x0, c.x0); box.x1 = Math.max(box.x1, c.x1); }
    return { page: row.page, ...box };
  }

  // One cell; an empty cell gets the place under its heading. With "text", only that part of the cell.
  function cellBox(sheet, r, col, text) {
    const row = sheet.boxes[r], whole = rowBox(sheet, r);
    if (!whole) return null;
    let box = row.cells[col];
    if (!box) {
      const head = sheet.columns[col];
      return head ? { page: row.page, x0: head.x0, x1: head.x1, y0: whole.y0, y1: whole.y1 } : null;
    }
    const all = String(sheet.rows[r][col]), at = text ? all.indexOf(text) : -1;
    if (at >= 0 && text.length < all.length) {
      const w = box.x1 - box.x0;
      box = { ...box, x0: box.x0 + w * at / all.length, x1: box.x0 + w * (at + text.length) / all.length };
    }
    return { page: row.page, ...box };
  }

  // PDF coordinates -> percent of the drawn page. view = { width, height, transform } from PDF.js getViewport({ scale: 1 }).
  function toPage(box, view) {
    const [a, b, c, d, e, f] = view.transform;
    const xs = [], ys = [];
    for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) { xs.push(a * x + c * y + e); ys.push(b * x + d * y + f); }
    const left = Math.min(...xs), top = Math.min(...ys);
    return { left: left / view.width * 100, top: top / view.height * 100, width: (Math.max(...xs) - left) / view.width * 100, height: (Math.max(...ys) - top) / view.height * 100 };
  }

  // PDF.js text items -> words. transform[4], transform[5] are x and y.
  function wordsFromTextContent(items) {
    return items.filter((it) => it.str && it.str.trim() !== '').map((it) => ({
      str: it.str, x: it.transform[4], y: it.transform[5], w: it.width,
      h: it.height || Math.abs(it.transform[3]) || 8,
    }));
  }

  root.TradeDocPdf = { toLines, pagesToRows, wordsFromTextContent, rowBox, cellBox, toPage };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocPdf;
})(typeof globalThis !== 'undefined' ? globalThis : this);
