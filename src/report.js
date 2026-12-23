// Build localized, text-only report rows for SheetJS and Node tests.
(function (root) {
  'use strict';
  const C = root.TradeDocCore || (typeof require !== 'undefined' ? require('./core.js') : null);
  const I = root.TradeDocI18n || (typeof require !== 'undefined' ? require('./i18n.js') && root.TradeDocI18n : null);

  function buildReportSheets(result, language) {
    const L = I.LANGS[language] || I.LANGS.en;
    const t = L.ui, fields = L.fields || C.FIELD_LABELS;
    const num = (n) => C.fmt(n, L.locale);
    const issueText = (issue) => L.messages && L.messages[issue.code]
      ? L.messages[issue.code](issue.params, num, fields)
      : C.MESSAGES_EN[issue.code](issue.params, num, fields);
    const location = (params, documentRef) => {
      const formatRow = (row) => row && typeof row === 'object'
        ? (language === 'tr' ? `sayfa ${row.page}, satır ${row.line}` : `page ${row.page}, line ${row.line}`)
        : (language === 'tr' ? `satır ${row}` : `row ${row}`);
      if (params.aRows) return params.aRows.map(formatRow).join('; ') + ' / ' + params.bRows.map(formatRow).join('; ');
      if (params.rows) return params.rows.map(formatRow).join('; ');
      if (params.row != null) return formatRow(params.row);
      // A charge line without an item number has an internal key. Show its name instead.
      return String(documentRef).startsWith('charge:') ? string(params.label) : string(documentRef);
    };
    const string = (value) => value == null ? '' : String(value);
    const issueRows = (result.issues || []).concat(result.notices || []).map((issue) => [
      string(t['sev_' + issue.severity]), string(issueText(issue)), string(location(issue.params || {}, issue.ref))
    ]);

    const lineRows = [];
    for (const pair of result.pairs || []) {
      for (const field of Object.keys(C.FIELDS)) {
        const invoice = pair.invoice && pair.invoice[field];
        const packing = pair.packing && pair.packing[field];
        if ((invoice == null || invoice === '') && (packing == null || packing === '')) continue;
        const status = pair.suggested ? t.report_not_checked
          : !pair.invoice ? t.report_missing_invoice
          : !pair.packing ? t.report_missing_packing
            : pair.diffs[field] ? t.report_different
              : invoice == null || invoice === '' || packing == null || packing === '' ? t.report_not_checked : t.report_same;
        lineRows.push([
          string(pair.suggested ? pair.invoice.description + ' / ' + pair.packing.description : pair.label), string(fields[field] || field), string(invoice), string(packing), string(status)
        ]);
      }
    }

    const totalFields = ['quantity', 'cartons', 'net_weight', 'gross_weight', 'amount'];
    const totalRows = totalFields.map((field) => {
      const total = result.totals[field] || {};
      const declared = result.declaredTotals || {};
      const invoiceDeclared = declared.invoice && declared.invoice[field];
      const packingDeclared = declared.packing && declared.packing[field];
      return [
        string(fields[field]), string(total.invoice), string(total.packing),
        string(invoiceDeclared), string(packingDeclared)
      ];
    }).filter((row) => row.slice(1).some(Boolean));
    if (result.explanation) totalRows.push([string(t.explain_label), string(t.explain(result.explanation, num)), '', '', '']);

    return [
      { name: t.report_issues_sheet, headers: t.report_issue_headers, rows: issueRows, widths: [14, 72, 26] },
      { name: t.report_lines_sheet, headers: t.report_line_headers, rows: lineRows, widths: [28, 22, 24, 24, 20] },
      { name: t.report_totals_sheet, headers: t.report_total_headers, rows: totalRows, widths: [24, 20, 20, 22, 24] }
    ];
  }

  root.TradeDocReport = { buildReportSheets };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TradeDocReport;
})(typeof globalThis !== 'undefined' ? globalThis : this);
