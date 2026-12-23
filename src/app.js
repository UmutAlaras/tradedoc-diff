// TradeDoc Diff — browser UI. Four steps: drop, see, decide, send.
// Comparison is in core.js, texts in i18n.js, the e-mail in letter.js. This file only draws and listens.
(function () {
  'use strict';
  const C = globalThis.TradeDocCore;
  const I = globalThis.TradeDocI18n;
  const M = globalThis.TradeDocLetter;
  const P = globalThis.TradeDocPdf;
  const $ = (id) => document.getElementById(id);
  const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
  const SIDES = ['invoice', 'packing'];

  const docs = { invoice: null, packing: null }; // { name, file, rows, refs, headerRow, mapping, headers, sheet... }
  let readings = null;          // { invoice, packing } from C.readDocument, the lines drawn on the paper
  let lastResult = null;
  let sameItems = {};           // answers to "is this the same product?"
  const decisions = new Map();  // M.issueId(issue) -> 'invoice' | 'packing' | 'fix' | 'skip'
  let current = 0;
  let screen = 'start';
  let pagesBig = false;         // PDF pages enlarged, both sides together
  let errorState = null;        // { key, args } so the message can be redrawn in another language
  let lang = I.pick();
  let mailLang = 'en', mailWritten = null, pendingMailText = null;
  const loadSeq = { invoice: 0, packing: 0 };
  let printState = null;
  const hasDecisions = () => decisions.size > 0 || Object.keys(sameItems).length > 0;
  function announce(text) {
    const el = $('live-status');
    el.textContent = '';
    if (text) requestAnimationFrame(() => { el.textContent = text; });
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- language ----------
  const L = () => I.LANGS[lang];
  const T = () => L().ui;
  const labels = () => L().fields || C.FIELD_LABELS;
  const fieldLabel = (f) => labels()[f];
  const num = (n) => C.fmt(n, L().locale);
  const moneyFormats = {};
  const money = (n) => (n == null ? '—' : (moneyFormats[L().locale] ||= new Intl.NumberFormat(L().locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 })).format(Number(n)));
  function message(issue) {
    const m = L().messages;
    return m && m[issue.code] ? m[issue.code](issue.params, num, labels()) : issue.message;
  }

  function applyLanguage() {
    document.documentElement.lang = lang;
    document.title = T().title;
    $$('[data-i18n]').forEach((el) => { const v = T()[el.dataset.i18n]; if (typeof v === 'string') el.textContent = v; });
    $$('[data-i18n-label]').forEach((el) => el.setAttribute('aria-label', T()[el.dataset.i18nLabel]));
    $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    $('version').textContent = 'v' + C.VERSION;
    drawCards();
    renderSheetControls();
    refreshSameSheetWarning();
    refreshSwappedWarning();
    renderMapping();
    if (errorState) drawError();
    if (lastResult) { render(); if (screen === 'mail') drawMail(); }
  }
  $$('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    try { localStorage.setItem('tradedoc-lang', lang); } catch (e) { /* storage may be blocked */ }
    applyLanguage();
  }));

  // ---------- screens ----------
  function show(id, back) {
    if (id !== 'start' && !lastResult) id = 'start';
    const changed = id !== screen;
    screen = id;
    for (const s of ['start', 'result', 'mail']) $(s).hidden = s !== id;
    $('again').hidden = !docs.invoice && !docs.packing;
    $('back-to-result').hidden = !lastResult;
    if (id === 'result') select(current, false);
    if (id === 'mail') drawMail();
    if (!changed) return;
    if (!back) try { history.pushState({ screen: id }, ''); } catch (e) { /* some browsers refuse this for local files */ }
    scrollTo(0, 0);
    if (id === 'result') {
      $('papers').classList.remove('play'); void $('papers').offsetWidth; $('papers').classList.add('play');
      $('verdict-title').focus({ preventScroll: true });
    } else if (id === 'mail') $('mail-title').focus({ preventScroll: true });
    else if (id === 'start') $('start-title').focus({ preventScroll: true });
  }
  addEventListener('popstate', (e) => show((e.state && e.state.screen) || 'start', true));
  $('home').addEventListener('click', () => show('start'));
  $('to-result').addEventListener('click', () => show('result'));
  $('to-mail').addEventListener('click', () => show('mail'));
  $('from-mail').addEventListener('click', () => show('result'));
  function hideConfirmAgain() {
    $('confirm-again').hidden = true;
    $('again').setAttribute('aria-expanded', 'false');
  }
  function doNewCheck() {
    SIDES.forEach((w) => { ++loadSeq[w]; resetDoc(w); });
    hideConfirmAgain();
    forgetDecisions();
    clearResults();
    hideError();
    renderMapping();
    toggleSettings(false);
    show('start');
    $('drop-invoice').focus();
  }
  $('again').addEventListener('click', () => {
    if (!hasDecisions()) { doNewCheck(); return; }
    $('confirm-again').hidden = false;
    $('again').setAttribute('aria-expanded', 'true');
    $('confirm-again-no').focus();
  });
  $('confirm-again-yes').addEventListener('click', doNewCheck);
  $('confirm-again-no').addEventListener('click', () => { hideConfirmAgain(); $('again').focus(); });
  $('confirm-again').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); hideConfirmAgain(); $('again').focus(); }
  });
  function toggleSettings(open) {
    $('settings').hidden = !open;
    $('open-settings').setAttribute('aria-expanded', String(open));
  }
  $('open-settings').addEventListener('click', () => toggleSettings($('settings').hidden));
  $('close-settings').addEventListener('click', () => { toggleSettings(false); $('open-settings').focus(); });

  // ---------- loading files ----------
  async function readFile(file, sheet) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx')) return globalThis.TradeDocXlsx.readXlsx(await file.arrayBuffer(), sheet);
    if (name.endsWith('.xls')) return readXls(await file.arrayBuffer(), sheet);
    if (name.endsWith('.pdf')) return readPdf(await file.arrayBuffer());
    return C.parseCSV(C.decodeText(await file.arrayBuffer()));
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
    if (typeof location !== 'undefined' && location.protocol === 'file:') {
      const err = new Error('The PDF reader cannot run from file://.');
      err.code = 'pdf_file_protocol';
      return Promise.reject(err);
    }
    if (!pdfjs) pdfjs = import(new URL('vendor/pdfjs/pdf.min.mjs', document.baseURI).href).then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', document.baseURI).href;
      return m;
    }).catch(() => {
      pdfjs = null;
      const err = new Error('The PDF reader could not be loaded.');
      if (typeof location !== 'undefined' && location.protocol === 'file:') err.code = 'pdf_file_protocol';
      throw err;
    });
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
    const pages = [], views = [];
    try {
      if (!C.isPdfPageCountAllowed(doc.numPages)) {
        const error = new Error('PDF exceeds the page limit.');
        error.code = 'pdf_too_many_pages';
        throw error;
      }
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i), tc = await page.getTextContent(), { width, height, transform } = page.getViewport({ scale: 1 });
        const view = { width, height, transform }, words = P.wordsFromTextContent(tc.items, view);
        if (words._turned) view.turned = true;
        pages.push(words);
        views.push(view);
      }
    } finally { task.destroy(); }
    return Object.assign(P.pagesToRows(pages), { views });
  }

  // ---------- the PDF page itself ----------
  // The file is opened a second time to draw it, now with fonts. Missing fonts come from the computer, never from the internet.
  function openPdf(doc) {
    if (!doc.pdf) doc.pdf = Promise.all([loadPdfJs(), doc.file.arrayBuffer()]).then(([m, buf]) =>
      m.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, verbosity: 0 }).promise);
    return doc.pdf;
  }
  function closePdf(doc) {
    if (!doc || !doc.pages) return;
    doc.pages.forEach(release);
    if (doc.pdf) doc.pdf.then((pdf) => pdf.loadingTask.destroy()).catch(() => {});
    doc.pages = doc.pdf = null;
  }
  // One canvas per page, painted when it comes near the screen and emptied when it leaves, so long PDFs do not fill the memory.
  const pageOf = new WeakMap();
  const nearby = new IntersectionObserver((entries) => entries.forEach((e) => {
    const page = pageOf.get(e.target);
    if (e.isIntersecting) paint(page); else release(page);
  }), { rootMargin: '100% 0px' });
  function pagesOf(which) {
    const doc = docs[which];
    if (!doc.pages) doc.pages = doc.sheet.views.map((view, i) => {
      const canvas = document.createElement('canvas'), page = { which, doc, number: i + 1, canvas, job: null };
      canvas.setAttribute('role', 'img');
      canvas.width = canvas.height = 0;
      pageOf.set(canvas, page);
      nearby.observe(canvas);
      return page;
    });
    return doc.pages;
  }
  async function paint(page) {
    if (page.job) return;
    const job = page.job = {};
    try {
      const source = await (await openPdf(page.doc)).getPage(page.number);
      if (page.job !== job) return;
      const viewport = source.getViewport({ scale: Math.min(3, Math.max(2, devicePixelRatio * 1.4)) });
      page.canvas.width = Math.round(viewport.width);
      page.canvas.height = Math.round(viewport.height);
      job.task = source.render({ canvas: page.canvas, viewport });
      await job.task.promise;
      page.canvas.dataset.painted = '';
      if (page.used == null) { page.used = usedHeight(page.canvas); fold(page); }
    } catch (e) {
      if (page.job !== job || docs[page.which] !== page.doc) return; // stopped on purpose
      closePdf(page.doc);
      page.doc.pageFailed = true;
      drawPaper(page.which);
      select(current, false);
    }
  }
  // How far down the page has ink, from 0 to 1. Read from the drawing, so stamps and signatures count too.
  function usedHeight(canvas) {
    const small = document.createElement('canvas'), w = small.width = 150, h = small.height = Math.round(150 * canvas.height / canvas.width);
    const pen = small.getContext('2d', { willReadFrequently: true });
    pen.drawImage(canvas, 0, 0, w, h);
    const { data } = pen.getImageData(0, 0, w, h);
    let last = data.length - 1;
    while (last > 0 && (last % 4 === 3 || data[last] > 250)) last--;
    return Math.min(1, Math.max(0.2, (Math.floor(last / 4 / w) + 1) / h + 0.03));
  }
  // Leave out the empty bottom of a page.
  function fold(page) {
    const view = page.doc.sheet.views[page.number - 1], sheet = page.canvas.closest('.page');
    if (sheet) sheet.style.setProperty('aspect-ratio', view.width + ' / ' + view.height * (page.used || 1));
    connect();
  }
  function release(page) {
    if (page.job && page.job.task) page.job.task.cancel();
    page.job = null;
    page.canvas.width = page.canvas.height = 0;
    delete page.canvas.dataset.painted;
  }

  function forgetDecisions() { sameItems = {}; decisions.clear(); current = 0; mailWritten = null; pendingMailText = null; $('mail-conflict').hidden = true; }

  function resetDoc(which) {
    closePdf(docs[which]);
    C.clearDocument(docs, which);
    $('sheet-control-' + which).hidden = true;
    $('sheet-' + which).innerHTML = '';
    drawCards();
    refreshSameSheetWarning();
    refreshSwappedWarning();
  }

  // The two sheets of paper on the first screen.
  function drawCards() {
    const t = T();
    for (const which of SIDES) {
      const doc = docs[which];
      $('drop-' + which).classList.toggle('loaded', !!doc);
      $('do-' + which).textContent = doc ? '✓ ' + doc.name : t['drop_' + which];
      $('kind-' + which).textContent = !doc ? t.drop_kind
        : [doc.lines == null ? '' : t.file_read(doc.lines), doc.hiddenRows ? t.hidden_rows(doc.hiddenRows) : '', doc.rows.unreadableCells ? t.unreadable_cells(doc.rows.unreadableCells) : '', t.drop_other].filter(Boolean).join(' · ');
    }
  }

  function sameFile(a, b) {
    return !!a && !!b && a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
  }

  function sameRows(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let r = 0; r < a.length; r++) {
      const ra = a[r] || [], rb = b[r] || [];
      if (ra.length !== rb.length) return false;
      for (let c = 0; c < ra.length; c++) {
        if (String(ra[c] == null ? '' : ra[c]) !== String(rb[c] == null ? '' : rb[c])) return false;
      }
    }
    return true;
  }

  function isSameSheet() {
    const { invoice, packing } = docs;
    return !!(invoice && packing && invoice.sheetNames && packing.sheetNames
      && sameFile(invoice.file, packing.file) && invoice.sheetIndex === packing.sheetIndex);
  }

  function isSameDocument() {
    const { invoice, packing } = docs;
    if (!invoice || !packing) return false;
    const differentSheets = invoice.sheetNames && packing.sheetNames
      && sameFile(invoice.file, packing.file) && invoice.sheetIndex !== packing.sheetIndex;
    if (differentSheets) return false;
    return isSameSheet() || sameRows(invoice.rows, packing.rows);
  }

  function renderSheetControls() {
    for (const which of SIDES) {
      const doc = docs[which], control = $('sheet-control-' + which);
      if (!doc || !doc.sheetNames || !doc.sheetVisibility) { control.hidden = true; continue; }
      const visible = doc.sheetNames.map((name, index) => ({ name, index })).filter((sheet) => doc.sheetVisibility[sheet.index]);
      control.hidden = visible.length < 2;
      $('sheet-' + which).innerHTML = visible.map((sheet) =>
        `<option value="${sheet.index}"${sheet.index === doc.sheetIndex ? ' selected' : ''}>${esc(sheet.name)}</option>`).join('');
    }
  }

  function refreshSameSheetWarning() {
    const warning = $('same-sheet-warning'), same = isSameDocument();
    warning.hidden = !same;
    if (same) warning.textContent = isSameSheet() ? T().same_sheet_warning : T().same_doc_warning;
  }

  function refreshSwappedWarning() {
    const bar = $('swapped-warning');
    if (!bar) return;
    const swapped = !isSameDocument() && C.areDocumentsSwapped(docs.invoice, docs.packing);
    bar.hidden = !swapped;
  }

  function swapDocuments() {
    if (!docs.invoice || !docs.packing) return;
    const tmp = docs.invoice;
    docs.invoice = docs.packing;
    docs.packing = tmp;
    forgetDecisions();
    drawCards();
    renderSheetControls();
    refreshSameSheetWarning();
    refreshSwappedWarning();
    renderMapping();
    run();
    if (lastResult) $('notes').open = !lastResult.issues.length;
  }
  if ($('swap-docs')) $('swap-docs').addEventListener('click', swapDocuments);

  function setDoc(which, name, rows, refs, hiddenRows = 0, file, manualSheet = false, sheet) {
    resetDoc(which);
    forgetDecisions(); // decisions belong to the documents they were made for
    const t = C.detectTable(rows);
    if (t.headerRow < 0) { clearResults(); renderMapping(); showError('err_no_table', [name]); return; }
    docs[which] = {
      name, rows, refs, hiddenRows, file, sheet, sheetNames: rows.sheetNames,
      sheetVisibility: rows.sheetVisibility, sheetIndex: rows.sheetIndex, manualSheet,
      headerRow: t.headerRow, mapping: t.mapping, headers: t.headers
    };
    docs[which].lines = C.readDocument(rows, docs[which], { refs }).items.length;
    drawCards();
    renderSheetControls();
    refreshSameSheetWarning();
    refreshSwappedWarning();
    hideError();
    renderMapping();
    run();
    if (lastResult) $('notes').open = !lastResult.issues.length;
    $('again').hidden = false;
    if (lastResult) show('result');
  }

  async function handleFile(which, file, requestedSheet, manualSheet = false) {
    const reqId = ++loadSeq[which];
    const stale = () => reqId !== loadSeq[which];
    hideConfirmAgain();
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
      if (stale()) return;
      if (data.sheetNames && requestedSheet === undefined) {
        const other = docs[which === 'invoice' ? 'packing' : 'invoice'];
        const index = C.pickDefaultSheet(data.sheetNames, data.sheetVisibility, which, sameFile(file, other && other.file));
        if (index !== data.sheetIndex) {
          data = await readFile(file, index);
          if (stale()) return;
        }
      }
      if (which === 'invoice' && data.sheetNames && docs.packing && sameFile(file, docs.packing.file) && !docs.packing.manualSheet) {
        const index = C.pickDefaultSheet(docs.packing.sheetNames, docs.packing.sheetVisibility, 'packing', true);
        if (index !== docs.packing.sheetIndex) {
          const packReqId = loadSeq.packing;
          const packingRows = await readFile(docs.packing.file, index);
          if (stale() || packReqId !== loadSeq.packing) return;
          setDoc('packing', docs.packing.name, packingRows, undefined, packingRows.hiddenRows || 0, docs.packing.file);
        }
      }
      if (stale()) return;
      if (Array.isArray(data)) setDoc(which, file.name, data, undefined, data.hiddenRows || 0, file, manualSheet);
      else setDoc(which, file.name, data.rows, data.refs, 0, file, manualSheet, data);
    } catch (e) {
      if (stale()) return;
      clearResults();
      if (e && e.code === 'pdf_no_text') showError('err_pdf_scanned', [file.name]);
      else if (e && e.code === 'pdf_password') showError('err_pdf_password', [file.name]);
      else if (e && e.code === 'pdf_too_many_pages') showError('err_pdf_pages', [file.name]);
      else if (e && e.code === 'pdf_file_protocol') showError('err_pdf_file_protocol');
      else if (e && e.code === 'xlsx_entry_too_large') showError('err_xlsx_entry_large', [file.name]);
      else showError('err_read', [file.name, e.message]);
    }
  }

  for (const which of SIDES) {
    const card = $('drop-' + which), input = $('file-' + which), sheet = $('sheet-' + which);
    card.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (file) await handleFile(which, file);
      input.value = '';
    });
    card.addEventListener('dragover', (e) => { e.preventDefault(); card.classList.add('over'); });
    card.addEventListener('dragleave', () => card.classList.remove('over'));
    card.addEventListener('drop', (e) => {
      e.preventDefault(); card.classList.remove('over');
      const f = e.dataTransfer.files[0];
      if (f) handleFile(which, f);
    });
    sheet.addEventListener('change', async () => {
      const doc = docs[which];
      if (!doc) return;
      await handleFile(which, doc.file, Number(sheet.value), true);
      sheet.focus();
    });
  }
  // A file dropped beside a card must not replace the page.
  for (const type of ['dragover', 'drop']) addEventListener(type, (e) => e.preventDefault());

  $('load-sample').addEventListener('click', () => {
    SIDES.forEach((w) => ++loadSeq[w]);
    hideConfirmAgain();
    const s = globalThis.TradeDocSamples;
    clearResults(); C.clearDocument(docs, 'packing');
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
    const seq = { invoice: ++loadSeq.invoice, packing: ++loadSeq.packing };
    hideConfirmAgain();
    try {
      const samples = await loadSamplePdfs();
      if (seq.invoice !== loadSeq.invoice || seq.packing !== loadSeq.packing) return;
      await Promise.all(SIDES.map((which) => handleFile(which, samplePdfFile(samples[which]))));
    } catch (e) {
      if (seq.invoice !== loadSeq.invoice || seq.packing !== loadSeq.packing) return;
      showError('err_sample_pdf_load');
    }
  });

  function showError(key, args) { errorState = { key, args: args || [] }; drawError(); }
  function drawError() {
    const text = T()[errorState.key];
    $('error').textContent = typeof text === 'function' ? text(...errorState.args) : text;
    $('error').hidden = false;
  }
  function hideError() { errorState = null; $('error').hidden = true; }
  // Never leave an older result on screen next to an error about the current files.
  function clearResults() { lastResult = null; readings = null; $('back-to-result').hidden = true; if (screen !== 'start') show('start', true); }

  // ---------- settings ----------
  function renderMapping() {
    for (const which of SIDES) {
      const d = docs[which];
      $('map-' + which).innerHTML = !d ? `<p class="hint">${esc(T().no_file)}</p>` : Object.keys(C.FIELDS).map((f) => {
        const options = [`<option value="">${esc(T().not_in_doc)}</option>`]
          .concat(d.headers.map((h, i) => `<option value="${i}"${d.mapping[f] === i ? ' selected' : ''}>${esc(h || T().column + ' ' + (i + 1))}</option>`));
        return `<label class="field"><span>${esc(fieldLabel(f))}</span><select data-doc="${which}" data-field="${f}">${options.join('')}</select></label>`;
      }).join('');
    }
    $$('#settings [data-field]').forEach((s) => s.addEventListener('change', () => {
      const d = docs[s.dataset.doc];
      if (s.value === '') delete d.mapping[s.dataset.field];
      else d.mapping[s.dataset.field] = Number(s.value);
      rerun();
    }));
  }
  $('tolerance').addEventListener('input', () => rerun());
  $('number-style').addEventListener('change', () => rerun());

  // ---------- compare ----------
  function run() {
    if (!docs.invoice || !docs.packing) return;
    const style = $('number-style').value;
    const read = (d) => C.readDocument(d.rows, d, { refs: d.refs, numberStyle: style === 'auto' ? null : style });
    const next = { invoice: read(docs.invoice), packing: read(docs.packing) };
    const empty = SIDES.filter((which) => !next[which].items.length).map((which) => `"${docs[which].name}"`);
    if (empty.length) { clearResults(); showError('err_empty', [empty.join(' ' + T().and + ' ')]); return; }
    hideError();
    const tolerance = parseFloat($('tolerance').value);
    readings = next;
    lastResult = C.compareDocuments(next.invoice, next.packing, { weightTolerancePct: isFinite(tolerance) ? tolerance : 0.5, sameItems });
    render();
  }
  // Settings and answers change the list. Stay on the same difference when it is still there.
  function rerun() {
    const issue = lastResult && lastResult.issues[current], id = issue && M.issueId(issue), had = !!lastResult;
    run();
    if (!lastResult) return;
    current = Math.max(0, lastResult.issues.findIndex((i) => M.issueId(i) === id));
    if (screen === 'mail') drawMail();
    else if (screen === 'result') select(current, false);
    else if (!had) show('result');
    $('back-to-result').hidden = false;
  }

  // ---------- names and places ----------
  const spotKey = (at) => `${at.doc}:${at.missing != null ? 'gap' + at.missing : at.line != null ? 'line' + at.line : at.total ? 'total' : 'detail' + at.detail}`;
  const cellKey = (at) => `${spotKey(at)}:${at.field || at.total || ''}`;
  function itemName(item) { return String(item.sku || item.description || C.rowRef(item.row, { row: '#', page: '', line: '' })); }
  // The item an issue is about, by its number when there is one.
  function issueName(issue) {
    const at = issue.at.find((a) => a.line != null);
    if (!at) return '';
    const item = readings[at.doc].items[at.line];
    return lastResult.key === 'sku' ? itemName(item) : String(item.description || itemName(item));
  }
  function shortText(issue) {
    return (L().short || I.LANGS.en.short)[issue.code](issue.params, num, labels(), issueName(issue));
  }
  const choiceOf = (issue) => decisions.get(M.issueId(issue)) || null;

  // ---------- 2. result ----------
  function render() {
    const t = T(), r = lastResult, state = C.summaryState(r), warnSame = isSameDocument() && state.state !== 'issues';
    current = Math.min(current, Math.max(0, r.issues.length - 1));
    drawVerdict();
    $('verdict-why').textContent = warnSame ? t.same_doc_hint : r.explanation ? t.explain(r.explanation, num).replace(/(\w)-(?=\w)/g, '$1\u2011') /* keep item numbers on one line */ : state.state === 'clean' ? t.clean_hint : '';
    const errors = r.issues.filter((i) => i.severity === 'error').length, warnings = r.issues.length - errors;
    $('verdict-count').textContent = [errors ? t.errors(errors) : '', warnings ? t.warnings(warnings) : '', t.compared(r.pairs.length), state.notices ? t.notes(state.notices) : ''].filter(Boolean).join(' · ');
    $('to-mail').hidden = !r.issues.length;
    $('keys').hidden = r.issues.length < 2;
    $('back-to-list').hidden = !r.issues.length;

    const notes = r.notices || [];
    $('notes').hidden = !notes.length;
    $('notes-title').textContent = state.notices ? t.notes(state.notices) : t.notes_only;
    $('notes-list').innerHTML = notes.concat(r.key === 'order' ? [{ note: t.match_note(t.match_by.order) }] : []).map((n) => `<li>${esc(n.note || message(n))}</li>`).join('');

    $('answers').hidden = !r.answered.length;
    $('answer-list').innerHTML = r.answered.map((a, i) => `<li>“${esc(a.a)}” / “${esc(a.b)}”: <b>${esc(a.same ? t.answer_same : t.answer_different)}</b><br><button type="button" data-undo="${i}">${esc(t.undo)}</button></li>`).join('');
    $$('[data-undo]').forEach((b) => b.addEventListener('click', () => {
      delete sameItems[r.answered[b.dataset.undo].id];
      rerun();
      if (screen === 'result') {
        const target = (lastResult.issues.length && $('list').querySelector('[aria-current]')) || $('verdict-title');
        target.focus();
      }
    }));

    SIDES.forEach(drawPaper);
    drawTables();
    if (screen === 'result') select(current, false); else drawList();
  }

  function drawVerdict() {
    const t = T(), r = lastResult, open = r.issues.filter((i) => !choiceOf(i)).length;
    const state = C.summaryState(r), warnSame = isSameDocument() && state.state !== 'issues';
    $('verdict-title').classList.toggle('verdict-warn', warnSame);
    $('verdict-title').textContent = warnSame ? t.same_doc_title
      : state.state === 'clean' ? t.no_diff
        : state.state === 'incomplete' ? t.no_diff_partial
          : open ? t.not_ready(open) : t.all_decided;
    $('decided').textContent = open === r.issues.length ? '' : `(${r.issues.length - open}/${r.issues.length})`;
  }

  function drawList() {
    const t = T();
    $('list').innerHTML = lastResult.issues.map((issue, i) => {
      const [title, values] = shortText(issue), on = i === current, choice = choiceOf(issue), kind = M.kind(issue);
      const question = { two: t.which_right, one: t.what_to_do, match: t.same_product, reading: t.what_to_do }[kind];
      const docsAt = SIDES.filter((w) => issue.at.some((a) => a.doc === w));
      const showButtons = docsAt.length === 2
        ? `<button type="button" class="show-mark" data-show-doc="invoice">${esc(t.show_on_invoice)}</button><button type="button" class="show-mark" data-show-doc="packing">${esc(t.show_on_packing)}</button>`
        : docsAt.length === 1
          ? `<button type="button" class="show-mark" data-show-doc="${docsAt[0]}">${esc(t.show_mark)}</button>`
          : '';
      const choiceNote = choice ? `<span class="sr-only">, ${esc(t.decided[choice] || t.choice[choice])}</span>` : '';
      return `<li class="${on ? 'on' : ''}${choice ? ' done' : ''}"><button type="button" class="pick" data-n="${i}" aria-expanded="${on}"${on ? ' aria-current="true"' : ''}><span class="no">${i + 1}</span><strong>${esc(title)}</strong><span class="vals">${issue.severity === 'warning' ? '' : `<span class="sr-only">${esc(t.sev_error)}: </span>`}${esc(values)}${choiceNote}</span></button>`
        + (on ? `<div class="choose"><p id="question">${esc(question)}</p><div role="group" aria-labelledby="question">${M.choices(issue).map((c) =>
          `<button type="button" data-choice="${c}"${['same', 'different', 'settings'].includes(c) ? '' : ` aria-pressed="${choice === c}"`}>${esc(t.choice[c])}</button>`).join('')}</div>${showButtons}</div>` : '') + '</li>';
    }).join('');
  }
  $('list').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.n) { select(Number(button.dataset.n), true); return; }
    if (button.classList.contains('show-mark')) {
      const doc = button.dataset.showDoc, scope = doc ? $('paper-' + doc) : document;
      const mark = scope.querySelector('.mk.cur') || scope.querySelector('.on-row') || scope;
      mark.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      if (doc) $('paper-' + doc).focus({ preventScroll: true });
      return;
    }
    decide(button.dataset.choice);
  });
  $('back-to-list').addEventListener('click', () => {
    const target = $('list').querySelector('[aria-current]') || $('issues');
    target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (target.matches('button')) target.focus({ preventScroll: true });
  });
  function decide(choice) {
    const issue = lastResult.issues[current];
    if (choice === 'settings') { toggleSettings(true); $('settings').scrollIntoView({ block: 'nearest' }); $('number-style').focus(); return; }
    if (choice === 'same' || choice === 'different') {
      sameItems[issue.ref] = choice === 'same';
      const next = current;
      rerun();
      if (lastResult.issues.length) select(Math.min(next, lastResult.issues.length - 1), true);
      else $('verdict-title').focus();
      announce(T().choice[choice]);
      return;
    }
    const id = M.issueId(issue), cleared = decisions.get(id) === choice;
    if (cleared) decisions.delete(id); else decisions.set(id, choice);
    drawList();
    drawVerdict();
    const pressed = $('list').querySelector(`[data-choice="${choice}"]`);
    if (pressed) pressed.focus();
    announce(cleared ? T().decision_cleared : (T().decided[choice] || T().choice[choice]));
  }

  const pageShown = (doc) => !!(doc.sheet && doc.sheet.views && doc.file && !doc.pageFailed && doc.view !== 'lines');

  // Draw one document: a PDF as its own pages, anything else from the lines that were read.
  function drawPaper(which) {
    const t = T(), r = lastResult, doc = docs[which], reading = readings[which], other = which === 'invoice' ? 'packing' : 'invoice';
    const numbersAt = new Map(), marked = new Set();
    r.issues.forEach((issue, i) => issue.at.forEach((at) => {
      if (at.doc !== which) return;
      const key = spotKey(at);
      if (!numbersAt.has(key)) numbersAt.set(key, []);
      if (!numbersAt.get(key).includes(i)) numbersAt.get(key).push(i);
      marked.add(cellKey(at));
    }));
    const mark = (at, html) => (marked.has(cellKey(at)) ? `<span class="mk" data-cell="${esc(cellKey(at))}">${html}</span>` : html);
    const rowAttrs = (key) => ` data-row="${esc(key)}"${numbersAt.has(key) ? ` data-i="${numbersAt.get(key)[0]}"` : ''}`;

    const onPage = pageShown(doc);
    // The heading: what the document says about itself. A detail only the other side has is shown as absent.
    const declared = reading.declared, mapping = doc.mapping;
    const details = Object.assign({}, reading.references, { buyer: reading.details.buyer, consignee: reading.details.consignee,
      seller: reading.details.seller, shipper: reading.details.shipper, exporter: reading.details.exporter,
      port_of_loading: reading.details.port_of_loading, port_of_discharge: reading.details.port_of_discharge, currency: (reading.details.currencies || []).join(', '), delivery_term: reading.details.delivery_term && reading.details.delivery_term.text });
    const theirs = Object.assign({}, readings[other].references, readings[other].details);
    const names = (L().details || I.LANGS.en.details);
    const parties = ['seller', 'shipper', 'exporter'];
    const meta = ['invoice_number', 'purchase_order', 'contract_number', 'lc_number', 'transport_reference', ...parties, 'buyer', 'consignee', 'delivery_term', 'port_of_loading', 'port_of_discharge', 'currency'].map((f) => {
      if (f === 'consignee' && details.consignee && details.consignee === details.buyer) return '';
      // The same company under two labels is shown once, unless the second one has a mark.
      if (parties.includes(f) && !marked.has(cellKey({ doc: which, detail: f })) && parties.slice(0, parties.indexOf(f)).some((g) => details[g] && details[g] === details[f])) return '';
      if (!details[f]) return ['invoice_number', 'delivery_term', 'currency'].includes(f) && theirs[f] ? `<dt>${esc(names[f])}</dt><dd class="absent">${esc(t.not_written)}</dd>` : '';
      const at = { doc: which, detail: f };
      return `<dt>${esc(names[f])}</dt><dd><span${rowAttrs(spotKey(at))}>${mark(at, esc(details[f]))}</span></dd>`;
    });
    // Totals written outside the table ("Total packages: 30").
    const cols = Object.keys(mapping).filter((f) => mapping[f] != null).sort((a, b) => mapping[a] - mapping[b]);
    const numeric = (f) => ['quantity', 'cartons', 'net_weight', 'gross_weight', 'unit_price', 'amount'].includes(f);
    const show = (f, v) => (f === 'unit_price' || f === 'amount' ? money(v) : num(v));
    for (const f of ['cartons', 'quantity', 'net_weight', 'gross_weight', 'amount'])
      if (declared[f] != null && !cols.includes(f)) {
        const at = { doc: which, total: f };
        meta.push(`<dt>${esc(fieldLabel(f))}</dt><dd><span data-row="${esc(spotKey(at) + ':' + f)}"${numbersAt.has(spotKey(at)) && marked.has(cellKey(at)) ? ` data-i="${r.issues.findIndex((i) => i.at.some((a) => cellKey(a) === cellKey(at)))}"` : ''}>${mark(at, show(f, declared[f]))}</span></dd>`);
      }

    const cell = (item, line, f) => {
      const v = item[f], at = { doc: which, line, field: f };
      // A count column that holds carton numbers shows the numbers.
      const asNumbers = f === 'cartons' && item.carton_no != null && mapping.carton_no == null;
      const place = asNumbers ? { doc: which, line, field: 'carton_no' } : at;
      const text = asNumbers ? esc(item.carton_no) : v == null || v === '' ? '' : typeof v === 'number' ? show(f, v) : esc(v);
      return `<td class="${numeric(f) ? 'n' : f === 'sku' || f === 'carton_no' ? 'c' : ''}">${mark(place, text || (marked.has(cellKey(place)) ? '—' : ''))}</td>`;
    };
    const pairOf = new Map();
    r.pairs.forEach((p) => { if (p[which]) p[which].lines.forEach((n) => pairOf.set(n, p)); });

    // An item the other document has and this one lacks gets an empty line, after the item it follows over there.
    const gaps = new Map(), theirItems = readings[other].items, pairByKey = new Map(), theirPair = new Map();
    r.pairs.forEach((p) => { pairByKey.set(p.key, p); if (p[other]) p[other].lines.forEach((n) => theirPair.set(n, p)); });
    r.issues.forEach((issue) => issue.at.forEach((at) => {
      if (at.doc !== which || at.missing == null) return;
      const pair = pairByKey.get(at.missing);
      let after = -1;
      for (let n = pair[other].lines[0] - 1; n >= 0 && after < 0; n--) {
        const before = theirPair.get(n);
        if (before && before[which]) after = Math.max(...before[which].lines);
      }
      if (!gaps.has(after)) gaps.set(after, []);
      const item = theirItems[pair[other].lines[0]];
      const text = esc(t.gap(r.key === 'sku' ? itemName(item) : item.description || itemName(item)));
      gaps.get(after).push(onPage ? `<li class="gap"${rowAttrs(spotKey(at))}>${text}</li>` : `<tr class="gap"${rowAttrs(spotKey(at))}><td colspan="${cols.length + 1}">${text}</td></tr>`);
    }));
    const gapRows = (n) => (gaps.get(n) || []).join('');

    const tickOf = (tag, line) => {
      const found = numbersAt.get(spotKey({ doc: which, line })), pair = pairOf.get(line);
      const compared = pair && pair.invoice && pair.packing && !pair.suggested;
      const partial = compared && pair.unchecked && pair.unchecked.length > 0;
      const noneText = partial ? t.line_partial : t.line_unchecked;
      return found ? `<${tag} class="tick x"><span class="sr-only">${esc(t.line_marks(''))}</span>${found.map((i) => i + 1).join(', ')}</${tag}>`
        : compared && !partial ? `<${tag} class="tick">✓<span class="sr-only">${esc(t.line_ok)}</span></${tag}>` : `<${tag} class="tick none" title="${esc(noneText)}">–<span class="sr-only">${esc(noneText)}</span></${tag}>`;
    };
    if (onPage) { drawPages(which, { numbersAt, rowAttrs, tickOf, gaps: [...gaps.values()].flat() }); return; }

    const rows = reading.items.map((item, line) => {
      return `<tr${rowAttrs(spotKey({ doc: which, line }))}>${tickOf('td', line)}${cols.map((f) => cell(item, line, f)).join('')}</tr>${gapRows(line)}`;
    }).join('');

    // The totals the document declares; without them, the sum of its lines, marked as ours.
    const totalsAre = ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount'].filter((f) => cols.includes(f));
    const written = totalsAre.some((f) => declared[f] != null);
    const firstNumber = cols.findIndex(numeric);
    const footLabel = esc(written ? t.doc_total : t.doc_sum);
    const footLead = firstNumber > 0 ? `<td></td><td colspan="${firstNumber}">${footLabel}</td>` : `<td>${footLabel}</td>`;
    const foot = !totalsAre.length ? '' : `<tr class="${written ? '' : 'sum'}"${rowAttrs(which + ':total')}>${footLead}${cols.slice(Math.max(0, firstNumber)).map((f) => {
      const v = !totalsAre.includes(f) ? null : written ? declared[f] : r.totals[f][which];
      return `<td class="n">${v == null ? '' : mark({ doc: which, total: f }, show(f, v))}</td>`;
    }).join('')}</tr>`;

    const notes = [doc.hiddenRows ? t.hidden_rows(doc.hiddenRows) : '', doc.rows.unreadableCells ? t.unreadable_cells(doc.rows.unreadableCells) : '', doc.pageFailed ? t.page_failed : '', doc.refs ? t.pdf_note : ''].filter(Boolean);
    const paper = $('paper-' + which);
    paper.setAttribute('aria-label', t[which]);
    paper.innerHTML = `<h2>${esc(t[which])}</h2><p class="file">${esc(doc.name)}</p>${notes.map((n) => `<p class="file">${esc(n)}</p>`).join('')}${viewTools(doc)}
      <dl class="meta">${meta.join('')}</dl>
      <div class="scroll"><table><thead><tr><th><span class="sr-only">${esc(t.issues)}</span></th>${cols.map((f) => `<th scope="col" class="${numeric(f) ? 'n' : ''}">${esc(doc.headers[mapping[f]] || fieldLabel(f))}</th>`).join('')}</tr></thead>
      <tbody>${gapRows(-1)}${rows}</tbody><tfoot>${foot}</tfoot></table></div>`;
    $$('tbody tr', paper).forEach((row, i) => row.style.setProperty('--r', Math.min(i, 12)));
  }
  // PDF only: the page itself or the lines read from it.
  function viewTools(doc) {
    if (!doc.sheet || !doc.sheet.views || !doc.file || doc.pageFailed) return '';
    const t = T(), page = pageShown(doc);
    return `<div class="view-tools"><div class="seg" role="group" aria-label="${esc(t.view)}"><button type="button" data-view="page" aria-pressed="${page}">${esc(t.page_view)}</button><button type="button" data-view="lines" aria-pressed="${!page}">${esc(t.lines_view)}</button></div>${page ? `<button type="button" class="zoom" data-view="zoom" aria-pressed="${!!pagesBig}">${esc(t.enlarge)}</button>` : ''}</div>`;
  }

  // The PDF pages with the marks on top. Marks are placed in percent, so they stay right at any size.
  function drawPages(which, { numbersAt, rowAttrs, tickOf, gaps }) {
    const t = T(), r = lastResult, doc = docs[which], reading = readings[which], sheet = doc.sheet, { mapping } = doc;
    const paper = $('paper-' + which), other = which === 'invoice' ? 'packing' : 'invoice', names = L().details || I.LANGS.en.details;
    const pages = pagesOf(which), widest = Math.max(...sheet.views.map((v) => v.width));
    const rowAt = new Map(sheet.refs.map((ref, i) => [ref.page + ':' + ref.line, i]));
    const rowOf = (line) => { const { page, line: n } = reading.items[line].row; return rowAt.get(page + ':' + n); };
    const missing = gaps.slice(), marks = pages.map(() => []), placed = new Set();
    const put = (box, html) => { marks[box.page - 1].push({ box: P.toPage(box, sheet.views[box.page - 1]), html }); };

    reading.items.forEach((item, line) => {
      const box = P.rowBox(sheet, rowOf(line)), key = spotKey({ doc: which, line });
      if (box) put(box, `<div class="band"${rowAttrs(key)}>${tickOf('span', line)}</div>`);
    });
    r.issues.forEach((issue) => issue.at.forEach((at) => {
      const key = cellKey(at);
      if (at.doc !== which || at.missing != null || placed.has(key)) return;
      placed.add(key);
      const i = r.issues.findIndex((other) => other.at.some((a) => cellKey(a) === key));
      if (at.line != null) {
        const col = [at.field, at.field === 'carton_no' ? 'cartons' : 'sku', 'description'].map((f) => mapping[f]).find((c) => c != null);
        const box = col == null ? null : P.cellBox(sheet, rowOf(at.line), col);
        if (box) put(box, `<span class="mk" data-cell="${esc(key)}"></span>`);
        return;
      }
      const place = at.total ? reading.places.totals[at.total] : reading.places.details[at.detail];
      const box = place && P.cellBox(sheet, place.row, place.col, place.text), name = at.total ? fieldLabel(at.total) : names[at.detail];
      const row = `data-row="${esc(at.total ? spotKey(at) + ':' + at.total : spotKey(at))}" data-i="${i}"`;
      // Every difference is shown: what has no place on the page stands above it.
      if (box) { put(box, `<div class="band small" ${row}><span class="tick x">${i + 1}</span></div>`); put(box, `<span class="mk" data-cell="${esc(key)}"></span>`); }
      else missing.push(`<li ${row}><span class="mk" data-cell="${esc(key)}">${esc(name)}</span></li>`);
    }));
    const mine = Object.assign({}, reading.references, reading.details), theirs = Object.assign({}, readings[other].references, readings[other].details);
    for (const f of ['invoice_number', 'delivery_term', 'currency']) if (!mine[f] && theirs[f]) missing.push(`<li class="absent">${esc(names[f])}: ${esc(t.not_written)}</li>`);

    paper.setAttribute('aria-label', t[which]);
    paper.innerHTML = `<h2>${esc(t[which])}</h2><p class="file">${esc(doc.name)}</p>${viewTools(doc)}
      ${missing.length ? `<ul class="off-page">${missing.join('')}</ul>` : ''}
      <div class="scroll"><div class="pages${pagesBig ? ' zoom' : ''}">${pages.map(() => '<div class="page"><div class="leaf"></div></div>').join('')}</div></div>`;
    paper.querySelector('.pages').style.setProperty('--pt', widest);
    $$('.page', paper).forEach((el, i) => {
      const view = sheet.views[i], leaf = el.firstChild;
      el.style.setProperty('width', view.width / widest * 100 + '%');
      leaf.style.setProperty('aspect-ratio', view.width + ' / ' + view.height);
      leaf.innerHTML = marks[i].map((m) => m.html).join('');
      [...leaf.children].forEach((mark, n) => { for (const side of ['left', 'top', 'width', 'height']) mark.style.setProperty(side, marks[i][n].box[side] + '%'); mark.style.setProperty('--r', Math.min(n, 12)); mark.classList.toggle('edge', marks[i][n].box.left < 4); mark.classList.toggle('turned', !!view.turned); });
      pages[i].canvas.setAttribute('aria-label', t.page_of(i + 1, pages.length));
      leaf.prepend(pages[i].canvas);
      fold(pages[i]);
    });
  }
  for (const which of SIDES) $('paper-' + which).addEventListener('click', (e) => {
    const button = e.target.closest('[data-view]');
    if (button) {
      const doc = docs[which], view = button.dataset.view;
      if (view === 'zoom') { pagesBig = !pagesBig; SIDES.forEach(drawPaper); } else { doc.view = view; drawPaper(which); }
      select(current, false);
      $('paper-' + which).querySelector(`[data-view="${view}"]`).focus();
      return;
    }
    const mark = e.target.closest('.mk'), row = e.target.closest('[data-i]');
    if (mark) select(lastResult.issues.findIndex((i) => i.at.some((a) => cellKey(a) === mark.dataset.cell)), false);
    else if (row) select(Number(row.dataset.i), false);
  });

  function select(i, focus) {
    const issues = lastResult.issues;
    $$('.on-row, .mk.cur').forEach((e) => e.classList.remove('on-row', 'cur'));
    if (!issues.length) { drawList(); connect(); return; }
    current = (i + issues.length) % issues.length;
    drawList();
    const cells = new Map($$('.mk').map((e) => [e.dataset.cell, e])), rows = new Map($$('[data-row]').map((e) => [e.dataset.row, e]));
    for (const at of issues[current].at) {
      const row = rows.get(spotKey(at) + ':' + at.total) || rows.get(spotKey(at)), cell = cells.get(cellKey(at));
      if (row) row.classList.add('on-row');
      if (!cell) continue;
      cell.classList.add('cur');
      const table = cell.closest('.scroll'); // a mark in the heading lines needs no sideways scrolling
      if (!table) continue;
      const p = table.getBoundingClientRect(), c = cell.getBoundingClientRect(); // narrow screens: bring the cell into view
      table.scrollLeft += c.left + c.width / 2 - p.left - p.width / 2;
    }
    const pick = $('list').querySelector('[aria-current]');
    if (focus) {
      pick.focus({ preventScroll: false });
      // The list stays in place beside the documents, so bring the mark into view when it is not.
      const mark = document.querySelector('.mk.cur') || document.querySelector('.on-row'), b = mark && mark.getBoundingClientRect();
      if (b && matchMedia('(min-width: 1081px)').matches && (b.top < 0 || b.bottom > innerHeight)) mark.scrollIntoView({ block: 'center', inline: 'nearest' });
    } else { // scroll the list, never the page
      const side = $('list').closest('.side'), box = side.getBoundingClientRect(), row = pick.closest('li').getBoundingClientRect();
      if (row.bottom > box.bottom) side.scrollTop += row.bottom - box.bottom; else if (row.top < box.top) side.scrollTop -= box.top - row.top;
    }
    connect();
  }

  // The red line between the two places of one difference.
  function connect() {
    const svg = $('link'), rows = SIDES.map((which) => $('paper-' + which).querySelector('.on-row'));
    const o = $('papers').getBoundingClientRect();
    const drawable = rows.every(Boolean) && o.width > 0;
    svg.toggleAttribute('hidden', !drawable);
    if (!drawable) return;
    const y = rows.map((row) => { const b = row.getBoundingClientRect(); return b.top + b.height / 2 - o.top; });
    const a = $('paper-invoice').getBoundingClientRect().right - o.left - 8, b = $('paper-packing').getBoundingClientRect().left - o.left + 8, mid = (a + b) / 2;
    svg.querySelector('path').setAttribute('d', `M${a} ${y[0]}C${mid} ${y[0]} ${mid} ${y[1]} ${b} ${y[1]}`);
    $$('circle', svg).forEach((c, i) => { c.setAttribute('cx', i ? b : a); c.setAttribute('cy', y[i]); });
  }
  new ResizeObserver(connect).observe($('papers'));
  addEventListener('keydown', (e) => {
    if (screen !== 'result' || !lastResult.issues.length || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.target.closest('input, select, textarea, details, #settings')) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); select(current + step, true); }
  });

  // Everything in two tables, for those who want to go through it line by line.
  // Drawn only while the panel is open; long documents make it heavy.
  $('all-lines').addEventListener('toggle', () => { if (lastResult) drawTables(); });
  function drawTables() {
    if (!$('all-lines').open) return;
    const t = T(), r = lastResult, tolerance = parseFloat($('tolerance').value) || 0;
    $('totals').innerHTML = `<caption class="sr-only">${esc(t.totals)}</caption><tr><th scope="col"></th><th scope="col">${esc(t.invoice)}</th><th scope="col">${esc(t.packing)}</th></tr>`
      + ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount'].filter((f) => r.totals[f].invoice != null || r.totals[f].packing != null).map((f) => {
        const a = r.totals[f].invoice, b = r.totals[f].packing;
        const bad = a != null && b != null && Math.abs(a - b) > (f.endsWith('weight') ? Math.max(Math.abs(a), Math.abs(b)) * tolerance / 100 : 0) + 1e-9;
        return `<tr><th scope="row">${esc(fieldLabel(f))}</th><td class="num${bad ? ' bad' : ''}">${num(a)}</td><td class="num${bad ? ' bad' : ''}">${num(b)}</td></tr>`;
      }).join('');

    $('match-note').textContent = t.match_note(t.match_by[r.key]);
    const has = (side, f) => side && side[f] != null && side[f] !== '';
    const cols = ['quantity', 'cartons', 'carton_no', 'hs_code', 'net_weight', 'gross_weight', 'unit_price', 'amount', 'origin'].filter((f) => r.pairs.some((p) => has(p.invoice, f) || has(p.packing, f)));
    const cell = (p, f) => {
      const a = p.invoice ? p.invoice[f] : undefined, b = p.packing ? p.packing[f] : undefined;
      const text = (v) => (v == null || v === '' ? '—' : typeof v === 'number' ? num(v) : esc(v));
      return `<td class="${typeof a === 'number' || typeof b === 'number' ? 'num' : ''}${p.diffs[f] ? ' bad' : ''}">${text(a)}<span class="sub">${text(b)}</span></td>`;
    };
    $('lines').innerHTML = `<caption class="sr-only">${esc(t.lines)}</caption><tr><th scope="col">${esc(t.item)}</th>${cols.map((f) => `<th scope="col">${esc(fieldLabel(f))}</th>`).join('')}</tr>`
      + r.pairs.map((p) => {
        const under = p.suggested ? p.packing.description + ' (?)' : !p.invoice ? t.not_on_invoice : !p.packing ? t.not_on_packing : '';
        return `<tr class="${under ? 'missing' : ''}"><th scope="row">${esc(p.label)}${under ? `<span class="sub">${esc(under)}</span>` : ''}</th>${cols.map((f) => cell(p, f)).join('')}</tr>`;
      }).join('');
  }

  // ---------- 3. e-mail ----------
  function drawMail() {
    const t = T(), number = readings.invoice.references.invoice_number || readings.packing.references.invoice_number;
    const text = M.write(lastResult, decisions, mailLang, number, issueName);
    if (mailWritten === null || $('text').value === mailWritten || $('text').value === text) {
      $('text').value = text;
      mailWritten = text;
      pendingMailText = null;
      $('mail-conflict').hidden = true;
    } else if (text !== mailWritten) {
      pendingMailText = text;
      $('mail-conflict').hidden = false;
    } else {
      pendingMailText = null;
      $('mail-conflict').hidden = true;
    }
    $$('[data-mail-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mailLang === mailLang)));
    $('recap').innerHTML = lastResult.issues.map((issue, i) => `<li><button type="button" class="pick" data-back="${i}"><span class="no">${i + 1}</span><strong>${esc(shortText(issue)[0])}</strong><span class="vals">${esc(t.decided[choiceOf(issue) || 'open_' + M.kind(issue)])}</span></button></li>`).join('');
    fitMail();
  }
  $('mail-use-new').addEventListener('click', () => {
    if (pendingMailText == null) return;
    $('text').value = pendingMailText;
    mailWritten = pendingMailText;
    pendingMailText = null;
    $('mail-conflict').hidden = true;
    fitMail();
    $('text').focus();
  });
  $('mail-keep-mine').addEventListener('click', () => {
    if (pendingMailText != null) mailWritten = pendingMailText;
    pendingMailText = null;
    $('mail-conflict').hidden = true;
    $('text').focus();
  });
  function fitMail() { const box = $('text'); box.style.height = 'auto'; box.style.height = box.scrollHeight + 4 + 'px'; }
  $('text').addEventListener('input', fitMail);
  $('recap').addEventListener('click', (e) => {
    const button = e.target.closest('[data-back]');
    if (button) { current = Number(button.dataset.back); show('result'); const pick = $('list').querySelector('[aria-current]'); if (pick) pick.focus(); }
  });
  $$('[data-mail-lang]').forEach((b) => b.addEventListener('click', () => { mailLang = b.dataset.mailLang; drawMail(); }));
  let toastTimer = 0;
  $('copy').addEventListener('click', async () => {
    let ok = true;
    try { await navigator.clipboard.writeText($('text').value); } catch (e) { $('text').select(); ok = document.execCommand('copy'); }
    $('toast').textContent = ok ? T().copied : T().copy_failed;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 2500);
  });

  // ---------- report ----------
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

  addEventListener('beforeprint', () => {
    printState = { notesOpen: $('notes').open, views: {} };
    if (!$('notes').hidden) $('notes').open = true;
    if (!lastResult) return;
    let changed = false;
    for (const which of SIDES) {
      if (docs[which] && pageShown(docs[which])) {
        printState.views[which] = docs[which].view;
        docs[which].view = 'lines';
        drawPaper(which);
        changed = true;
      }
    }
    if (changed) select(current, false);
  });
  addEventListener('afterprint', () => {
    if (!printState) return;
    $('notes').open = printState.notesOpen;
    let changed = false;
    for (const [which, view] of Object.entries(printState.views)) {
      if (docs[which]) {
        docs[which].view = view;
        drawPaper(which);
        changed = true;
      }
    }
    if (changed && lastResult) select(current, false);
    printState = null;
  });

  applyLanguage();
})();
