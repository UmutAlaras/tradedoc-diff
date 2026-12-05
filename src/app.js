// TradeDoc Diff — browser UI.
(function () {
  'use strict';
  const C = globalThis.TradeDocCore;
  const $ = (id) => document.getElementById(id);
  const docs = { invoice: null, packing: null }; // { name, rows, headerRow, mapping, headers }
  let lastResult = null;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- loading files ----------
  async function readFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx')) return globalThis.TradeDocXlsx.readXlsx(await file.arrayBuffer());
    if (name.endsWith('.xls')) return readXls(await file.arrayBuffer());
    return C.parseCSV(await file.text());
  }

  // Old Excel 97-2003 (.xls) files are read with SheetJS, bundled in vendor/ and loaded only when needed.
  let sheetjs = null;
  function loadSheetJS() {
    if (globalThis.XLSX) return Promise.resolve(globalThis.XLSX);
    if (!sheetjs) sheetjs = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/sheetjs/xlsx.full.min.js';
      s.onload = () => resolve(globalThis.XLSX);
      s.onerror = () => { sheetjs = null; reject(new Error('The .xls reader could not be loaded.')); };
      document.head.appendChild(s);
    });
    return sheetjs;
  }
  async function readXls(buf) {
    const X = await loadSheetJS();
    const wb = X.read(new Uint8Array(buf), { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) throw new Error('No worksheet found in this file.');
    return X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true });
  }

  function setDoc(which, name, rows) {
    const t = C.detectTable(rows);
    if (t.headerRow < 0) {
      lastResult = null;
      $('results').hidden = true;
      showError(`Could not find a table with recognisable column names in "${name}". Check that the file has a header row such as "Item No, Description, Qty".`);
      return;
    }
    docs[which] = { name, rows, headerRow: t.headerRow, mapping: t.mapping, headers: t.headers };
    const drop = $(which === 'invoice' ? 'drop-invoice' : 'drop-packing');
    drop.classList.add('loaded');
    drop.querySelector('.drop-file').textContent = '✓ ' + name;
    hideError();
    run();
  }

  async function handleFile(which, file) {
    try { setDoc(which, file.name, await readFile(file)); }
    catch (e) { showError(`Could not read "${file.name}": ${e.message}`); }
  }

  document.querySelectorAll('.drop').forEach((el) => {
    const which = el.dataset.doc;
    const input = el.querySelector('input');
    input.addEventListener('change', () => input.files[0] && handleFile(which, input.files[0]));
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault(); el.classList.remove('over');
      const f = e.dataTransfer.files[0];
      if (f) handleFile(which, f);
    });
  });

  $('load-sample').addEventListener('click', () => {
    const s = globalThis.TradeDocSamples;
    setDoc('invoice', s.invoice.name, C.parseCSV(s.invoice.text));
    setDoc('packing', s.packing.name, C.parseCSV(s.packing.text));
  });
  $('tolerance').addEventListener('input', run);

  function showError(msg) { const e = $('error'); e.textContent = msg; e.hidden = false; }
  function hideError() { $('error').hidden = true; }

  // ---------- column mapping editor ----------
  function renderMapping() {
    for (const which of ['invoice', 'packing']) {
      const d = docs[which], box = $('map-' + which);
      if (!d) { box.innerHTML = '<p class="note">No file yet.</p>'; continue; }
      box.innerHTML = Object.keys(C.FIELDS).map((f) => {
        const opts = ['<option value="">— not in this document —</option>']
          .concat(d.headers.map((h, i) => `<option value="${i}"${d.mapping[f] === i ? ' selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`));
        return `<div class="map-row"><span>${esc(C.FIELD_LABELS[f])}</span><select data-doc="${which}" data-field="${f}">${opts.join('')}</select></div>`;
      }).join('');
    }
    document.querySelectorAll('.mapping select').forEach((s) => s.addEventListener('change', () => {
      const d = docs[s.dataset.doc];
      if (s.value === '') delete d.mapping[s.dataset.field];
      else d.mapping[s.dataset.field] = Number(s.value);
      run(true);
    }));
    $('mapping').hidden = false;
  }

  // ---------- run + render ----------
  function run(keepMapping) {
    if (keepMapping !== true) renderMapping();
    if (!docs.invoice || !docs.packing) return;
    const inv = C.extractItems(docs.invoice.rows, docs.invoice.headerRow, docs.invoice.mapping);
    const pl = C.extractItems(docs.packing.rows, docs.packing.headerRow, docs.packing.mapping);
    const empty = [[inv, docs.invoice], [pl, docs.packing]].filter(([items]) => !items.length).map(([, d]) => `"${d.name}"`);
    if (empty.length) {
      // Never leave an older result on screen next to an error about the current files.
      lastResult = null;
      $('results').hidden = true;
      showError(`No line items were found in ${empty.join(' and ')}. The table under the column headings is empty. This may be a blank template, or the items may be on another worksheet.`);
      return;
    }
    hideError();
    const tol = parseFloat($('tolerance').value);
    lastResult = C.compare(inv, pl, { weightTolerancePct: isFinite(tol) ? tol : 0.5 });
    render(lastResult);
  }

  function render(r) {
    $('results').hidden = false;
    const errs = r.issues.filter((i) => i.severity === 'error').length;
    const warns = r.issues.filter((i) => i.severity === 'warning').length;
    $('summary').innerHTML = (errs + warns === 0)
      ? '<span class="pill ok">✓ No differences found</span>'
      : `${errs ? `<span class="pill err">${errs} error${errs > 1 ? 's' : ''}</span>` : ''}${warns ? `<span class="pill warn">${warns} warning${warns > 1 ? 's' : ''}</span>` : ''}<span class="pill">${r.pairs.length} items compared</span>`;

    $('issues').innerHTML = r.issues.length
      ? r.issues.map((i) => `<li class="${i.severity}"><span class="sev">${i.severity}</span>${esc(i.message)}</li>`).join('')
      : '<li>Nothing to report.</li>';

    const tf = [['quantity', 'Quantity'], ['cartons', 'Cartons'], ['net_weight', 'Net weight'], ['gross_weight', 'Gross weight'], ['amount', 'Amount']];
    const tol = parseFloat($('tolerance').value) || 0;
    $('totals').innerHTML = '<tr><th></th><th>Invoice</th><th>Packing list</th></tr>' + tf
      .filter(([f]) => r.totals[f].invoice != null || r.totals[f].packing != null)
      .map(([f, label]) => {
        const a = r.totals[f].invoice, b = r.totals[f].packing;
        const isW = f.endsWith('weight');
        const bad = a != null && b != null && Math.abs(a - b) > (isW ? Math.max(Math.abs(a), Math.abs(b)) * tol / 100 : 0) + 1e-9;
        return `<tr><th>${label}</th><td class="num${bad ? ' bad' : ''}">${C.fmt(a)}</td><td class="num${bad ? ' bad' : ''}">${C.fmt(b)}</td></tr>`;
      }).join('');

    const how = { sku: 'item number / SKU', description: 'description', order: 'line order (no shared item number or description column was found)' }[r.key];
    $('match-note').textContent = `Lines are matched by ${how}. Each cell shows invoice / packing list.`;

    const cols = ['quantity', 'cartons', 'hs_code', 'net_weight', 'gross_weight', 'unit_price', 'amount']
      .filter((f) => r.pairs.some((p) => (p.invoice && p.invoice[f] != null && p.invoice[f] !== '') || (p.packing && p.packing[f] != null && p.packing[f] !== '')));
    const cell = (p, f) => {
      const a = p.invoice ? p.invoice[f] : undefined, b = p.packing ? p.packing[f] : undefined;
      const show = (v) => (v == null || v === '') ? '—' : (typeof v === 'number' ? C.fmt(v) : esc(v));
      const num = typeof a === 'number' || typeof b === 'number';
      return `<td class="${num ? 'num' : ''}${p.diffs[f] ? ' bad' : ''}">${show(a)}<span class="sub">${show(b)}</span></td>`;
    };
    $('lines').innerHTML = `<tr><th>Item</th>${cols.map((f) => `<th>${esc(C.FIELD_LABELS[f])}</th>`).join('')}</tr>` +
      r.pairs.map((p) => {
        const missing = !p.invoice ? 'Not on invoice' : !p.packing ? 'Not on packing list' : '';
        return `<tr class="${missing ? 'missing' : ''}"><td>${esc(p.label)}${missing ? `<span class="sub">${missing}</span>` : ''}</td>${cols.map((f) => cell(p, f)).join('')}</tr>`;
      }).join('');
  }

  // ---------- export ----------
  $('export').addEventListener('click', () => {
    if (!lastResult) return;
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [['Severity', 'Type', 'Message'].map(q).join(',')]
      .concat(lastResult.issues.map((i) => [i.severity, i.type, i.message].map(q).join(',')));
    lines.push('', ['Item', 'Field', 'Invoice', 'Packing list'].map(q).join(','));
    for (const p of lastResult.pairs) for (const f of Object.keys(C.FIELDS)) {
      const a = p.invoice && p.invoice[f], b = p.packing && p.packing[f];
      if ((a == null || a === '') && (b == null || b === '')) continue;
      if (f === 'sku' || f === 'description') continue;
      lines.push([p.label, C.FIELD_LABELS[f], a, b].map(q).join(','));
    }
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tradedoc-diff-report.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  renderMapping();
  $('mapping').hidden = true;
})();
