// TradeDoc Diff — what the user can decide about each difference, and the correction e-mail written from those decisions.
// Pure functions, no DOM. The sentences themselves are in src/i18n.js ("letter").
(function (root) {
  'use strict';
  const C = root.TradeDocCore || (typeof require !== 'undefined' ? require('./core.js') : null);
  const I = root.TradeDocI18n || (typeof require !== 'undefined' ? require('./i18n.js') && root.TradeDocI18n : null);

  const TWO_SIDED = new Set(['num_mismatch', 'text_mismatch', 'missing_on_invoice', 'missing_on_packing', 'declared_total_mismatch', 'reference_mismatch', 'detail_mismatch']);

  // 'two': the documents disagree, so one of them is right.   'one': something is wrong inside one document.
  // 'match': are these the same product?                      'reading': about how we read the file, not about the supplier.
  function kind(issue) {
    if (issue.code === 'possible_match') return 'match';
    if (issue.code === 'ambiguous_number') return 'reading';
    return TWO_SIDED.has(issue.code) ? 'two' : 'one';
  }
  // The possible answers, in the order they are shown. "skip" leaves the point out of the e-mail.
  function choices(issue) {
    return { two: ['invoice', 'packing', 'skip'], one: ['fix', 'skip'], match: ['same', 'different'], reading: ['settings', 'skip'] }[kind(issue)];
  }
  // Stays the same when the check runs again, so decisions survive a change of tolerance or language.
  function issueId(issue) {
    const p = issue.params, row = p.row && typeof p.row === 'object' ? p.row.page + '.' + p.row.line : p.row;
    return [issue.code, issue.ref, p.doc, p.field, row, p.check, p.cartons, p.a, p.b].map((v) => (v == null ? '' : v)).join('|');
  }

  /** The numbered points of the e-mail: [{ fact, ask }]. "decisions" is a Map from issueId to a choice. */
  function points(result, decisions, language, nameOf) {
    const L = I.LANGS[language] || I.LANGS.en, t = L.letter, fields = L.fields || C.FIELD_LABELS;
    const num = (n) => C.fmt(n, L.locale);
    const text = (v) => (typeof v === 'number' ? num(v) : String(v));
    const out = [];
    for (const issue of result.issues) {
      const choice = decisions.get(issueId(issue)), type = kind(issue), p = issue.params;
      if (choice === 'skip' || type === 'reading') continue;
      let fact = ((t.fact && t.fact[issue.code]) || (L.messages && L.messages[issue.code]) || C.MESSAGES_EN[issue.code])(p, num, fields);
      const name = p.row != null && nameOf ? nameOf(issue) : '';
      if (name) fact = fact.replace(':', ` (${name}):`);
      let ask;
      if (type === 'match') ask = t.confirm_same;
      else if (type === 'one') ask = (t.fix[issue.code] || t.fix.other)(p);
      else if (!choice) ask = t.confirm_which;
      else if (issue.code === 'missing_on_packing') ask = choice === 'invoice' ? t.add_packing : t.remove_invoice;
      else if (issue.code === 'missing_on_invoice') ask = choice === 'invoice' ? t.remove_packing : t.add_invoice;
      else ask = choice === 'invoice' ? t.correct_packing(p.aUnit ? `${text(p.a)} ${p.aUnit}` : text(p.a)) : t.correct_invoice(p.bUnit ? `${text(p.b)} ${p.bUnit}` : text(p.b));
      out.push({ fact, ask });
    }
    return out;
  }

  function write(result, decisions, language, invoiceNumber, nameOf) {
    const t = (I.LANGS[language] || I.LANGS.en).letter;
    const list = points(result, decisions, language, nameOf);
    if (!list.length) return t.nothing;
    return t.frame(invoiceNumber || '', list.map((p, i) => `${i + 1}. ${p.fact}\n   ${p.ask}`).join('\n\n'));
  }

  root.TradeDocLetter = { kind, choices, issueId, points, write };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocLetter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
