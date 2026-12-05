// Tiny PDF writer used to build the sample PDFs (text only, Helvetica, A4).
// Usage from other scripts: import { tablePdf } from './make-pdf.mjs'.
import { writeFileSync } from 'node:fs';

// Helvetica widths (1/1000 em) for the characters we use; anything else counts as 556.
const W = { ' ': 278, '.': 278, ',': 278, '-': 333, ':': 278, '/': 278, '(': 333, ')': 333, '%': 889, '&': 667, "'": 191, x: 500, i: 222, l: 222, I: 278, j: 222, t: 278, f: 278, r: 333, m: 833, w: 722, M: 833, W: 944 };
const width = (s, size) => [...String(s)].reduce((a, c) => a + (W[c] || (c >= 'A' && c <= 'Z' ? 667 : 556)), 0) * size / 1000;
const esc = (s) => String(s).replace(/[\\()]/g, (c) => '\\' + c).replace(/[^\x20-\x7e]/g, '?');

function pdf(pages) {
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const pagesId = objs.length + 1; objs.push(null);
  const kids = [];
  for (const items of pages) {
    const body = items.map((t) => {
      const x = t.align === 'right' ? t.x - width(t.text, t.size) * (t.bold ? 1.1 : 1) : t.x;
      return `BT /${t.bold ? 'F2' : 'F1'} ${t.size} Tf ${x.toFixed(2)} ${t.y.toFixed(2)} Td (${esc(t.text)}) Tj ET`;
    }).join('\n');
    const content = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// doc: { title, before: [lines], columns: [{ head, w, align }], rows: [[...]], after: [lines], rowsPerPage, wrap: {col: maxChars} }
export function tablePdf(file, doc) {
  const size = 8.5, lh = 13, left = 36;
  const xs = []; let x = left;
  for (const c of doc.columns) { xs.push(c.align === 'right' ? x + c.w - 4 : x); x += c.w; }
  const pages = []; let items, y;
  const newPage = (first) => {
    items = []; pages.push(items); y = 800;
    if (first) {
      items.push({ x: left, y, text: doc.title, size: 14, bold: true }); y -= 24;
      for (const l of doc.before || []) { items.push({ x: left, y, text: l, size: 9 }); y -= lh; }
      y -= 8;
    } else {
      items.push({ x: left, y, text: doc.company || '', size: 9, bold: true }); y -= 22;
    }
    // Headings wider than their column wrap onto a second line, as they do in real documents.
    let two = false;
    doc.columns.forEach((c, i) => {
      let lines = [c.head];
      if (width(c.head, size) * 1.1 > c.w - 8 && c.head.includes(' ')) {
        const words = c.head.split(' '), cut = Math.ceil(words.length / 2);
        lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')]; two = true;
      }
      lines.forEach((t, k) => items.push({ x: xs[i], y: y - k * (lh - 3), text: t, size, bold: true, align: c.align }));
    });
    y -= lh + 3 + (two ? lh - 3 : 0);
  };
  newPage(true);
  let onPage = 0;
  for (const r of doc.rows) {
    if (doc.rowsPerPage && onPage >= doc.rowsPerPage) {
      items.push({ x: 520, y: 40, text: `Page ${pages.length} of ${Math.ceil(doc.rows.length / doc.rowsPerPage)}`, size: 8, align: 'right' });
      newPage(false); onPage = 0;
    }
    let extra = [];
    r.forEach((v, i) => {
      if (v === '' || v == null) return;
      let text = String(v);
      const max = doc.wrap && doc.wrap[i];
      if (max && text.length > max) {
        const cut = text.lastIndexOf(' ', max);
        extra.push({ i, text: text.slice(cut + 1) }); text = text.slice(0, cut);
      }
      items.push({ x: xs[i], y, text, size, align: doc.columns[i].align, bold: r.bold });
    });
    y -= lh;
    for (const e of extra) { items.push({ x: xs[e.i], y, text: e.text, size }); y -= lh; }
    onPage++;
  }
  y -= 10;
  for (const l of doc.after || []) { items.push({ x: left, y, text: l, size: 9 }); y -= lh; }
  if (doc.rowsPerPage) items.push({ x: 520, y: 40, text: `Page ${pages.length} of ${pages.length}`, size: 8, align: 'right' });
  writeFileSync(file, pdf(pages));
}

// A page with no text at all, like a scanned document.
export function emptyPdf(file) { writeFileSync(file, pdf([[]])); }
