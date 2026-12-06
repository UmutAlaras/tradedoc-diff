// TradeDoc Diff — browser UI.
(function () {
  'use strict';
  const C = globalThis.TradeDocCore;
  const I = globalThis.TradeDocI18n;
  const $ = (id) => document.getElementById(id);
  const docs = { invoice: null, packing: null }; // { name, rows, headerRow, mapping, headers }
  const skippedRows = { invoice: 0, packing: 0 };
  let lastResult = null;
  let errorState = null; // { key, args } so the message can be redrawn in another language
  let lang = I.pick();

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- language ----------
  const L = () => I.LANGS[lang];
  const T = () => L().ui;
  const fieldLabel = (f) => (L().fields || C.FIELD_LABELS)[f];
  const num = (n) => C.fmt(n, L().locale);
  function message(issue) {
    const m = L().messages;
    if (!m || !m[issue.code]) return issue.message;
    return m[issue.code](issue.params, num, L().fields || C.FIELD_LABELS);
  }

  function applyLanguage() {
    document.documentElement.lang = lang;
    document.title = T().title;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const v = T()[el.dataset.i18n];
      if (typeof v === 'string') el.textContent = v;
    });
    document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    for (const which of ['invoice', 'packing']) {
      const note = $('hidden-' + which);
      note.textContent = skippedRows[which] ? T().hidden_rows(skippedRows[which]) : '';
    }
    renderSheetControls();
    refreshSameSheetWarning();
    renderMapping(true);
    if (errorState) drawError();
    if (lastResult) render(lastResult);
  }
  document.querySelectorAll('.lang button').forEach((b) => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    try { localStorage.setItem('tradedoc-lang', lang); } catch (e) { /* storage may be blocked */ }
    applyLanguage();
  }));

  // ---------- loading files ----------
  async function readFile(file, sheet) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx')) return globalThis.TradeDocXlsx.readXlsx(await file.arrayBuffer(), sheet);
    if (name.endsWith('.xls')) return readXls(await file.arrayBuffer(), sheet);
    if (name.endsWith('.pdf')) return readPdf(await file.arrayBuffer());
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
  async function readXls(buf, selection) {
    const X = await loadSheetJS();
    const wb = X.read(new Uint8Array(buf), { type: 'array' });
    const sheetVisibility = wb.SheetNames.map((name, i) => !(wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[i] && wb.Workbook.Sheets[i].Hidden));
    let sheetIndex = typeof selection === 'number' ? selection
      : typeof selection === 'string' ? wb.SheetNames.indexOf(selection)
        : sheetVisibility.findIndex(Boolean);
    if (sheetIndex < 0 || !wb.SheetNames[sheetIndex] || !sheetVisibility[sheetIndex])
      sheetIndex = sheetVisibility.findIndex(Boolean);
    const ws = wb.Sheets[wb.SheetNames[sheetIndex]];
    if (!ws) throw new Error('No worksheet found in this file.');
    const rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true });
    let hiddenRows = 0;
    const firstRow = ws['!ref'] ? X.utils.decode_range(ws['!ref']).s.r : 0; // !rows uses sheet row numbers
    const firstCol = ws['!ref'] ? X.utils.decode_range(ws['!ref']).s.c : 0;
    const merges = (ws['!merges'] || []).map((merge) => ({
      r0: merge.s.r - firstRow, c0: merge.s.c - firstCol,
      r1: merge.e.r - firstRow, c1: merge.e.c - firstCol
    }));
    for (let i = 0; i < rows.length; i++) {
      const info = ws['!rows'] && ws['!rows'][i + firstRow];
      if (info && info.hidden) {
        rows[i] = [];
        hiddenRows++;
      }
    }
    Object.defineProperty(rows, 'hiddenRows', { value: hiddenRows });
    Object.defineProperties(rows, {
      merges: { value: merges },
      sheetNames: { value: wb.SheetNames.slice() },
      sheetVisibility: { value: sheetVisibility },
      sheetIndex: { value: sheetIndex }
    });
    return rows;
  }

  // PDFs are read with PDF.js (Mozilla), bundled in vendor/ and loaded only when needed.
  // Only text PDFs work: the words and their positions are turned back into table rows (src/pdf.js).
  let pdfjs = null;
  function loadPdfJs() {
    if (!pdfjs) pdfjs = import(new URL('vendor/pdfjs/pdf.min.mjs', document.baseURI).href).then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
      return m;
    }).catch((e) => { pdfjs = null; throw new Error('The PDF reader could not be loaded.'); });
    return pdfjs;
  }
  async function readPdf(buf) {
    const m = await loadPdfJs();
    const task = m.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
    let doc;
    try {
      doc = await task.promise;
    } catch (e) {
      if (e && e.name === 'PasswordException') { const err = new Error(e.message); err.code = 'pdf_password'; throw err; }
      throw e;
    }
    const pages = [];
    try {
      if (!C.isPdfPageCountAllowed(doc.numPages)) {
        const error = new Error('PDF exceeds the page limit.');
        error.code = 'pdf_too_many_pages';
        throw error;
      }
      for (let i = 1; i <= doc.numPages; i++) {
        const tc = await (await doc.getPage(i)).getTextContent();
        pages.push(globalThis.TradeDocPdf.wordsFromTextContent(tc.items));
      }
    } finally { task.destroy(); }
    return globalThis.TradeDocPdf.pagesToRows(pages);
  }

  function resetDoc(which) {
    C.clearDocument(docs, which);
    const drop = $(which === 'invoice' ? 'drop-invoice' : 'drop-packing');
    drop.classList.remove('loaded');
    drop.querySelector('.drop-file').textContent = '';
    skippedRows[which] = 0;
    const hiddenNote = $('hidden-' + which);
    hiddenNote.textContent = '';
    hiddenNote.hidden = true;
    $('sheet-control-' + which).hidden = true;
    $('sheet-' + which).innerHTML = '';
    $('pdf-note').hidden = !(Object.values(docs).some((d) => d && d.refs));
    refreshSameSheetWarning();
  }

  function sameFile(a, b) {
    return !!a && !!b && a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
  }

  function renderSheetControls() {
    for (const which of ['invoice', 'packing']) {
      const doc = docs[which], control = $('sheet-control-' + which), select = $('sheet-' + which);
      if (!doc || !doc.sheetNames || !doc.sheetVisibility) { control.hidden = true; continue; }
      const visible = doc.sheetNames.map((name, index) => ({ name, index }))
        .filter((sheet) => doc.sheetVisibility[sheet.index]);
      control.hidden = visible.length < 2;
      select.innerHTML = visible.map((sheet) =>
        `<option value="${sheet.index}"${sheet.index === doc.sheetIndex ? ' selected' : ''}>${esc(sheet.name)}</option>`).join('');
    }
  }

  function refreshSameSheetWarning() {
    const invoice = docs.invoice, packing = docs.packing;
    const warning = $('same-sheet-warning');
    warning.hidden = !(invoice && packing && invoice.sheetNames && packing.sheetNames
      && sameFile(invoice.file, packing.file) && invoice.sheetIndex === packing.sheetIndex);
    warning.textContent = T().same_sheet_warning;
  }

  function setDoc(which, name, rows, refs, hiddenRows = 0, file, manualSheet = false) {
    resetDoc(which);
    skippedRows[which] = hiddenRows;
    const hiddenNote = $('hidden-' + which);
    if (hiddenRows > 0) {
      hiddenNote.textContent = T().hidden_rows(hiddenRows);
      hiddenNote.hidden = false;
    }
    const t = C.detectTable(rows);
    if (t.headerRow < 0) { clearResults(); renderMapping(); showError('err_no_table', [name]); return; }
    docs[which] = {
      name, rows, refs, hiddenRows, file, sheetNames: rows.sheetNames,
      sheetVisibility: rows.sheetVisibility, sheetIndex: rows.sheetIndex, manualSheet,
      headerRow: t.headerRow, mapping: t.mapping, headers: t.headers
    };
    renderSheetControls();
    refreshSameSheetWarning();
    $('pdf-note').hidden = !(Object.values(docs).some((d) => d && d.refs));
    const drop = $(which === 'invoice' ? 'drop-invoice' : 'drop-packing');
    drop.classList.add('loaded');
    drop.querySelector('.drop-file').textContent = '✓ ' + name;
    hideError();
    run();
  }

  async function handleFile(which, file, requestedSheet, manualSheet = false) {
    resetDoc(which);
    clearResults();
    renderMapping();
    hideError();
    try {
      if (!C.isFileSizeAllowed(file.size)) {
        showError('err_file_too_large', [file.name]);
        return;
      }
      let data = await readFile(file, requestedSheet);
      if (data.sheetNames && requestedSheet === undefined) {
        const other = docs[which === 'invoice' ? 'packing' : 'invoice'];
        const index = C.pickDefaultSheet(data.sheetNames, data.sheetVisibility, which, sameFile(file, other && other.file));
        if (index !== data.sheetIndex) data = await readFile(file, index);
      }
      if (which === 'invoice' && data.sheetNames && docs.packing && sameFile(file, docs.packing.file) && !docs.packing.manualSheet) {
        const index = C.pickDefaultSheet(docs.packing.sheetNames, docs.packing.sheetVisibility, 'packing', true);
        if (index !== docs.packing.sheetIndex) {
          const packingRows = await readFile(docs.packing.file, index);
          setDoc('packing', docs.packing.name, packingRows, undefined, packingRows.hiddenRows || 0, docs.packing.file);
        }
      }
      if (Array.isArray(data)) setDoc(which, file.name, data, undefined, data.hiddenRows || 0, file, manualSheet);
      else setDoc(which, file.name, data.rows, data.refs, 0, file, manualSheet);
    } catch (e) {
      clearResults();
      if (e && e.code === 'pdf_no_text') showError('err_pdf_scanned', [file.name]);
      else if (e && e.code === 'pdf_password') showError('err_pdf_password', [file.name]);
      else if (e && e.code === 'pdf_too_many_pages') showError('err_pdf_pages', [file.name]);
      else if (e && e.code === 'xlsx_entry_too_large') showError('err_xlsx_entry_large', [file.name]);
      else showError('err_read', [file.name, e.message]);
    }
  }

  document.querySelectorAll('.drop').forEach((el) => {
    const which = el.dataset.doc;
    const input = el.querySelector('input');
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (file) await handleFile(which, file);
      input.value = '';
    });
    el.addEventListener('click', (e) => { if (e.target !== input) input.click(); });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('over'); });
    el.addEventListener('dragleave', () => el.classList.remove('over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault(); el.classList.remove('over');
      const f = e.dataTransfer.files[0];
      if (f) handleFile(which, f);
    });
  });
  for (const which of ['invoice', 'packing']) {
    $('sheet-' + which).addEventListener('change', (event) => {
      const doc = docs[which];
      if (doc) handleFile(which, doc.file, Number(event.target.value), true);
    });
  }

  $('load-sample').addEventListener('click', () => {
    const s = globalThis.TradeDocSamples;
    setDoc('invoice', s.invoice.name, C.parseCSV(s.invoice.text));
    setDoc('packing', s.packing.name, C.parseCSV(s.packing.text));
  });
  let samplePdfs = null;
  function loadSamplePdfs() {
    if (!samplePdfs) samplePdfs = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'src/samples-pdf.js';
      s.onload = () => {
        if (!globalThis.TradeDocSamplePdfs) {
          samplePdfs = null;
          reject(new Error('The sample PDFs are unavailable.'));
          return;
        }
        resolve(globalThis.TradeDocSamplePdfs);
      };
      s.onerror = () => { samplePdfs = null; reject(new Error('Could not load sample PDFs.')); };
      document.head.appendChild(s);
    });
    return samplePdfs;
  }
  function samplePdfFile(sample) {
    const binary = atob(sample.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], sample.name, { type: 'application/pdf' });
  }
  $('load-sample-pdf').addEventListener('click', async () => {
    try {
      const samples = await loadSamplePdfs();
      await Promise.all([
        handleFile('invoice', samplePdfFile(samples.invoice)),
        handleFile('packing', samplePdfFile(samples.packing))
      ]);
    } catch (e) {
      showError('err_sample_pdf_load');
    }
  });
  $('tolerance').addEventListener('input', run);
  $('number-style').addEventListener('change', run);

  function showError(key, args) { errorState = { key, args }; drawError(); }
  function drawError() { const e = $('error'); e.textContent = T()[errorState.key](...errorState.args); e.hidden = false; }
  function hideError() { errorState = null; $('error').hidden = true; }
  // Never leave an older result on screen next to an error about the current files.
  function clearResults() { lastResult = null; $('results').hidden = true; }

  // ---------- column mapping editor ----------
  function renderMapping(keepOpenState) {
    for (const which of ['invoice', 'packing']) {
      const d = docs[which], box = $('map-' + which);
      if (!d) { box.innerHTML = `<p class="note">${esc(T().no_file)}</p>`; continue; }
      box.innerHTML = Object.keys(C.FIELDS).map((f) => {
        const opts = [`<option value="">${esc(T().not_in_doc)}</option>`]
          .concat(d.headers.map((h, i) => `<option value="${i}"${d.mapping[f] === i ? ' selected' : ''}>${esc(h || T().column + ' ' + (i + 1))}</option>`));
        return `<div class="map-row"><span>${esc(fieldLabel(f))}</span><select data-doc="${which}" data-field="${f}">${opts.join('')}</select></div>`;
      }).join('');
    }
    document.querySelectorAll('.mapping select').forEach((s) => s.addEventListener('change', () => {
      const d = docs[s.dataset.doc];
      if (s.value === '') delete d.mapping[s.dataset.field];
      else d.mapping[s.dataset.field] = Number(s.value);
      run(true);
    }));
    if (keepOpenState !== true || docs.invoice || docs.packing) $('mapping').hidden = !(docs.invoice || docs.packing);
  }

  // ---------- run + render ----------
  function run(keepMapping) {
    if (keepMapping !== true) renderMapping();
    if (!docs.invoice || !docs.packing) return;
    const selectedStyle = $('number-style').value;
    const styleOverride = selectedStyle === 'auto' ? null : selectedStyle;
    const invoiceRows = C.fillMerged(docs.invoice.rows, docs.invoice.rows.merges, docs.invoice.mapping);
    const packingRows = C.fillMerged(docs.packing.rows, docs.packing.rows.merges, docs.packing.mapping);
    const inv = C.extractItems(invoiceRows, docs.invoice.headerRow, docs.invoice.mapping, docs.invoice.refs, styleOverride);
    const pl = C.extractItems(packingRows, docs.packing.headerRow, docs.packing.mapping, docs.packing.refs, styleOverride);
    const empty = [[inv, docs.invoice], [pl, docs.packing]].filter(([items]) => !items.length).map(([, d]) => `"${d.name}"`);
    if (empty.length) { clearResults(); showError('err_empty', [empty.join(' ' + T().and + ' ')]); return; }
    hideError();
    const tol = parseFloat($('tolerance').value);
    const ambiguousNumberDocs = selectedStyle === 'auto'
      ? [['invoice', docs.invoice], ['packing', docs.packing]]
        .filter(([, d]) => C.hasAmbiguousNumbers(d.rows, d.headerRow, d.mapping))
        .map(([doc]) => doc)
      : [];
    lastResult = C.compare(inv, pl, {
      weightTolerancePct: isFinite(tol) ? tol : 0.5,
      ambiguousNumberDocs,
      mergedNumericDocs: [
        invoiceRows.hasNumericMerge && 'invoice',
        packingRows.hasNumericMerge && 'packing'
      ].filter(Boolean),
      declaredTotals: {
        invoice: C.extractDeclaredTotals(docs.invoice.rows, docs.invoice.headerRow, docs.invoice.mapping, styleOverride),
        packing: C.extractDeclaredTotals(docs.packing.rows, docs.packing.headerRow, docs.packing.mapping, styleOverride)
      },
      references: {
        invoice: C.extractReferences(docs.invoice.rows, docs.invoice.headerRow),
        packing: C.extractReferences(docs.packing.rows, docs.packing.headerRow)
      }
    });
    render(lastResult);
  }

  function render(r) {
    const t = T();
    $('results').hidden = false;
    const state = C.summaryState(r);
    const errs = r.issues.filter((i) => i.severity === 'error').length;
    const warns = r.issues.filter((i) => i.severity === 'warning').length;
    $('summary').innerHTML = state.state === 'clean'
      ? `<span class="pill ok">${esc(t.no_diff)}</span>`
      : `${errs ? `<span class="pill err">${esc(t.errors(errs))}</span>` : ''}${warns ? `<span class="pill warn">${esc(t.warnings(warns))}</span>` : ''}${state.notices ? `<span class="pill">${esc(state.noticeSummary === 'no_diff' ? t.no_diff_notices(state.notices) : t.notices_count(state.notices))}</span>` : ''}<span class="pill">${esc(t.compared(r.pairs.length))}</span>${state.notices ? `<span class="note summary-note">${esc(t.notices_hint)}</span>` : ''}`;

    const displayedIssues = r.issues.concat(r.notices || []);
    $('issues').innerHTML = displayedIssues.length
      ? displayedIssues.map((i) => `<li class="${i.severity}"><span class="sev">${esc(t['sev_' + i.severity])}</span>${esc(message(i))}</li>`).join('')
      : `<li>${esc(t.nothing)}</li>`;

    const tf = ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount'];
    const tol = parseFloat($('tolerance').value) || 0;
    $('totals').innerHTML = `<caption class="sr-only">${esc(t.totals)}</caption><tr><th scope="col"></th><th scope="col">${esc(t.invoice)}</th><th scope="col">${esc(t.packing)}</th></tr>` + tf
      .filter((f) => r.totals[f].invoice != null || r.totals[f].packing != null)
      .map((f) => {
        const a = r.totals[f].invoice, b = r.totals[f].packing;
        const isW = f.endsWith('weight');
        const bad = a != null && b != null && Math.abs(a - b) > (isW ? Math.max(Math.abs(a), Math.abs(b)) * tol / 100 : 0) + 1e-9;
        return `<tr><th scope="row">${esc(fieldLabel(f))}</th><td class="num${bad ? ' bad' : ''}">${num(a)}</td><td class="num${bad ? ' bad' : ''}">${num(b)}</td></tr>`;
      }).join('');

    $('match-note').textContent = t.match_note(t.match_by[r.key]);

    const cols = ['quantity', 'cartons', 'hs_code', 'net_weight', 'gross_weight', 'unit_price', 'amount']
      .filter((f) => r.pairs.some((p) => (p.invoice && p.invoice[f] != null && p.invoice[f] !== '') || (p.packing && p.packing[f] != null && p.packing[f] !== '')));
    const cell = (p, f) => {
      const a = p.invoice ? p.invoice[f] : undefined, b = p.packing ? p.packing[f] : undefined;
      const show = (v) => (v == null || v === '') ? '—' : (typeof v === 'number' ? num(v) : esc(v));
      const isNum = typeof a === 'number' || typeof b === 'number';
      return `<td class="${isNum ? 'num' : ''}${p.diffs[f] ? ' bad' : ''}">${show(a)}<span class="sub">${show(b)}</span></td>`;
    };
    $('lines').innerHTML = `<caption class="sr-only">${esc(t.lines)}</caption><tr><th scope="col">${esc(t.item)}</th>${cols.map((f) => `<th scope="col">${esc(fieldLabel(f))}</th>`).join('')}</tr>` +
      r.pairs.map((p) => {
        const missing = !p.invoice ? t.not_on_invoice : !p.packing ? t.not_on_packing : '';
        return `<tr class="${missing ? 'missing' : ''}"><th scope="row">${esc(p.label)}${missing ? `<span class="sub">${esc(missing)}</span>` : ''}</th>${cols.map((f) => cell(p, f)).join('')}</tr>`;
      }).join('');
  }

  // ---------- export ----------
  $('export').addEventListener('click', async () => {
    if (!lastResult) return;
    const t = T();
    try {
      const X = await loadSheetJS();
      const wb = X.utils.book_new();
      for (const sheet of globalThis.TradeDocReport.buildReportSheets(lastResult, lang)) {
        const ws = X.utils.aoa_to_sheet([sheet.headers, ...sheet.rows]);
        ws['!cols'] = sheet.widths.map((wch) => ({ wch }));
        ws['!views'] = [{ state: 'frozen', ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft' }];
        const range = X.utils.decode_range(ws['!ref']);
        for (let row = range.s.r; row <= range.e.r; row++) for (let col = range.s.c; col <= range.e.c; col++) {
          const cell = ws[X.utils.encode_cell({ r: row, c: col })];
          if (!cell) continue;
          cell.t = 's';
          delete cell.f;
          if (row === 0) cell.s = { font: { bold: true } };
        }
        X.utils.book_append_sheet(wb, ws, sheet.name);
      }
      const generated = X.write(wb, { type: 'array', bookType: 'xlsx' });
      const formatted = await globalThis.TradeDocXlsx.formatReportXlsx(generated);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([formatted], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      link.download = t.report_file;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (e) {
      showError('err_report', [e.message]);
    }
  });

  applyLanguage();
})();
