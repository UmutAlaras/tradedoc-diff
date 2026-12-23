// TradeDoc Diff — interface languages. To add a language, copy the "tr" block and translate it.
(function (root) {
  'use strict';
  const W_TR = { row: 'satır', page: 'sayfa', line: 'satır' };
  const core = () => root.TradeDocCore || (typeof require !== 'undefined' ? require('./core.js') : null);
  const rowTR = (r) => core().rowRef(r, W_TR), rowsTR = (rs) => core().rowsRef(rs, W_TR);

  // "D-400: 200 (not on the packing list), A-101: 20". Signs appear only when some items pull the other way.
  function explainParts(e, f, notOnPacking, notOnInvoice, others) {
    const MAX = 4;
    const mixed = e.parts.some((p) => p.diff * e.diff < 0);
    const amount = (n) => (mixed ? (n > 0 ? '+' : '−') : '') + f(Math.abs(n));
    const shown = e.parts.slice(0, e.parts.length > MAX + 1 ? MAX : MAX + 1);
    const rest = e.parts.slice(shown.length).reduce((s, p) => s + p.diff, 0);
    return shown.map((p) => `${p.label}:\u00a0${amount(p.diff)}${p.missing ? ` (${p.missing === 'packing' ? notOnPacking : notOnInvoice})` : ''}`)
      .concat(e.parts.length > shown.length ? [`${others}:\u00a0${amount(rest)}`] : []).join(', ');
  }
  const lowTR = (text) => text.replace(/ \/ .*$/, '').toLocaleLowerCase('tr-TR');
  const DETAILS_EN = {
    buyer: 'Buyer', consignee: 'Consignee', seller: 'Seller', shipper: 'Shipper', exporter: 'Exporter',
    delivery_term: 'Delivery term', port_of_loading: 'Port of loading', port_of_discharge: 'Port of discharge',
    origin: 'Country of origin', currency: 'Currency', invoice_number: 'Invoice number'
  };
  const REFS_EN = {
    invoice_number: 'Invoice number', purchase_order: 'Purchase order', transport_reference: 'AWB / B/L number',
    lc_number: 'L/C number', contract_number: 'Contract number'
  };
  const DETAILS_TR = {
    buyer: 'Alıcı', consignee: 'Gönderilen', seller: 'Satıcı', shipper: 'Gönderici', exporter: 'İhracatçı',
    delivery_term: 'Teslim şekli', port_of_loading: 'Yükleme limanı', port_of_discharge: 'Tahliye limanı',
    origin: 'Menşe ülke', currency: 'Para birimi', invoice_number: 'Fatura numarası'
  };
  const REFS_TR = {
    invoice_number: 'Fatura numarası', purchase_order: 'Satın alma siparişi', transport_reference: 'AWB / B/L numarası',
    lc_number: 'Akreditif numarası', contract_number: 'Sözleşme numarası'
  };

  const LANGS = {
    en: {
      name: 'English', locale: 'en-US',
      ui: {
        title: 'TradeDoc Diff — check a commercial invoice against its packing list',
        local: 'Your files never leave this computer', settings: 'Settings', close: 'Close', new_check: 'New check', language: 'Language',
        head_a: 'Do the invoice and the packing list say ', head_mark: 'the same thing', head_b: '?',
        intro: 'Drop the two documents. Every figure that does not match is marked on the document itself.',
        invoice: 'Commercial invoice', packing: 'Packing list',
        drop_invoice: 'Drop the invoice or choose a file', drop_packing: 'Drop the packing list or choose a file', drop_kind: 'PDF, Excel or CSV',
        drop_other: 'Choose another file', file_read: (n) => `${n} ${n === 1 ? 'line' : 'lines'} read`,
        no_documents: 'No documents at hand?', sample: 'Open the sample shipment', sample_pdf: 'The same sample as PDF', to_result: 'Back to the result',
        checks: 'What it checks',
        checks_goods: 'Goods', checks_goods_text: 'Missing items, quantity, unit, HS code, origin',
        checks_cartons: 'Cartons and weight', checks_cartons_text: 'Carton count, repeated or skipped carton numbers, net and gross weight',
        checks_money: 'Money', checks_money_text: 'Line arithmetic, totals, currency',
        checks_document: 'Document', checks_document_text: 'Invoice number, buyer, delivery term',
        sheet: 'Sheet', same_sheet_warning: 'Both sides read the same sheet of the same file.',
        same_doc_warning: 'Both boxes hold the same document. Drop the invoice on the left and the packing list on the right.',
        same_doc_title: 'Same document on both sides',
        same_doc_hint: 'A document always matches itself. Replace one side with the other document.',
        swapped_warning: 'These documents look swapped: the packing list is in the invoice box, or the invoice is in the packing list box.',
        swap_docs: 'Swap',
        confirm_again: 'Starting a new check will clear your decisions for these documents.',
        confirm_again_yes: 'Clear and start new check',
        confirm_again_no: 'Keep decisions',
        tolerance: 'Weight tolerance', number_style: 'Decimal style',
        settings_reading: 'Reading',
        mapping_hint: 'If a column was matched wrongly, change it here; the check runs again at once.',
        err_sample_pdf_load: 'Could not load the sample PDFs. Please try again.',
        number_auto: 'Auto', number_dot: '1,234.56', number_comma: '1.234,56',
        issues: 'Differences found', totals: 'Totals', lines: 'Line by line', export: 'Download report (Excel)',
        all_lines: 'All lines and totals side by side',
        not_ready: (n) => `Not ready to ship: ${n} ${n === 1 ? 'difference needs' : 'differences need'} a decision`,
        all_decided: 'You have decided on every difference',
        no_diff_partial: 'No differences in what could be checked',
        clean_hint: 'Every check could be done and the documents agree.',
        mail: 'Correction e-mail', keys_hint: 'Move between differences with', show_mark: 'Show on the document',
        show_on_invoice: 'Show on invoice', show_on_packing: 'Show on packing list', back_to_list: 'Back to list',
        which_right: 'Which one is right?', what_to_do: 'What should happen?', same_product: 'Are these the same product?',
        choice: { invoice: 'Invoice', packing: 'Packing list', skip: 'Ignore', fix: 'Ask to correct', same: 'Same product', different: 'Different products', settings: 'Open settings' },
        decision_cleared: 'decision cleared',
        answers: 'Your answers', answer_same: 'same product', answer_different: 'different products', undo: 'Undo',
        notes: (n) => `${n} ${n === 1 ? 'check' : 'checks'} could not be done`, notes_only: 'Notes',
        page_view: 'PDF page', lines_view: 'Lines as read', view: 'View', enlarge: 'Enlarge', page_of: (n, all) => `Page ${n} of ${all}`,
        page_failed: 'The PDF page could not be drawn, so the lines that were read are shown instead.',
        doc_total: 'Total', doc_sum: 'Sum of the lines', not_written: 'not in this document', gap: (name) => `${name} is not in this document`,
        line_ok: 'no difference', line_marks: (list) => `difference ${list}`, line_unchecked: 'not compared', line_partial: 'not everything on this line could be checked',
        mail_title: 'Send it to your supplier', mail_hint: 'The text follows your decisions. Differences you have not decided on are asked as questions.',
        mail_back: 'Back to the documents', mail_language: 'E-mail language', mail_copy: 'Copy text', mail_text: 'E-mail text',
        mail_conflict: 'You edited the e-mail, and a decision or the language changed.',
        mail_use_new: 'Use new text', mail_keep_mine: 'Keep my text',
        copied: 'Text copied', copy_failed: 'Could not copy. Select the text and copy it.',
        decisions: 'Your decisions', decisions_hint: 'Click a difference to change it.',
        decided: { invoice: 'Invoice is right', packing: 'Packing list is right', skip: 'Not in the e-mail', fix: 'Correction will be asked', open_two: 'Will be asked as a question', open_one: 'Correction will be asked', open_match: 'Will be asked as a question', open_reading: 'Not in the e-mail' },
        foot: 'Open source under the MIT license. Results are a helper, not a customs declaration — always check the originals.',
        source: 'Source code on GitHub',
        no_file: 'No file yet.', not_in_doc: '— not in this document —', column: 'Column',
        hidden_rows: (n) => `${n} hidden rows were skipped.`,
        unreadable_cells: (n) => `${n} cells hold an Excel error or a formula without a saved result and were read as empty.`,
        no_diff: '✓ No differences found', no_diff_notices: (n) => `No differences in what could be checked — ${n} checks not possible`,
        notices_count: (n) => `${n} checks not possible`,
        errors: (n) => `${n} error${n > 1 ? 's' : ''}`, warnings: (n) => `${n} warning${n > 1 ? 's' : ''}`,
        compared: (n) => `${n} items compared`, item: 'Item',
        sev_error: 'error', sev_warning: 'warning', sev_info: 'info',
        not_on_invoice: 'Not on invoice', not_on_packing: 'Not on packing list',
        match_by: { sku: 'item number / SKU', description: 'description', order: 'line order (no shared item number or description column was found)' },
        match_note: (how) => `Lines are matched by ${how}. Each cell shows the invoice above and the packing list below.`,
        err_no_table: (name) => `Could not find a table with recognisable column names in "${name}". Check that the file has a header row such as "Item No, Description, Qty".`,
        err_read: (name, msg) => `Could not read "${name}": ${msg}`,
        err_file_too_large: (name) => `"${name}" is larger than 25 MB. Choose a smaller file.`,
        err_pdf_pages: (name) => `"${name}" has more than 50 pages. Choose a shorter PDF.`,
        err_xlsx_entry_large: (name) => `"${name}" contains spreadsheet data larger than the 100 MB safety limit and cannot be read.`,
        err_pdf_scanned: (name) => `"${name}" has no selectable text. It is probably a scanned page or a photo, which TradeDoc Diff cannot read yet. Use the Excel file or a PDF exported from your system.`,
        err_pdf_password: (name) => `"${name}" is password-protected. Open it, save a copy without a password, and try again.`,
        err_pdf_file_protocol: 'PDF files cannot be read when the page is opened directly from disk (file://). To check PDFs, use the website or a local server.',
        pdf_note: 'Rebuilt from the position of the words in the PDF. Check the columns under Settings.',
        err_empty: (names) => `No line items were found in ${names}. The table under the column headings is empty. This may be a blank template, or the items may be on another worksheet.`,
        and: 'and',
        report_issues_sheet: 'Issues', report_lines_sheet: 'Lines', report_totals_sheet: 'Totals',
        report_issue_headers: ['Severity', 'Message', 'Location'],
        report_line_headers: ['Item', 'Field', 'Invoice', 'Packing list', 'Status'],
        report_total_headers: ['Field', 'Invoice', 'Packing list', 'Invoice declared', 'Packing list declared'],
        report_missing_invoice: 'Missing from invoice', report_missing_packing: 'Missing from packing list',
        report_different: 'Different', report_not_checked: 'Not checked', report_same: 'Match',
        report_file: 'tradedoc-diff-report.xlsx',
        explain_label: 'Quantity difference',
        explain: (e, f) => `Total quantity differs by ${f(Math.abs(e.diff))} (invoice ${f(e.invoice)}, packing list ${f(e.packing)}): ${explainParts(e, f, 'not on the packing list', 'not on the invoice', 'other items')}.`,
        err_report: (msg) => `Could not create the Excel report: ${msg}`,
      },
      fields: null, // English field labels come from core
      messages: null, // English messages come from core
      details: {
        buyer: 'Buyer', consignee: 'Consignee', seller: 'Seller', shipper: 'Shipper', exporter: 'Exporter',
        delivery_term: 'Delivery', delivery_term_total: 'Total row delivery', port_of_loading: 'Loading port', port_of_discharge: 'Discharge port',
        origin: 'Origin', currency: 'Currency', invoice_number: 'Invoice no', purchase_order: 'Order no', transport_reference: 'AWB / B/L',
        lc_number: 'L/C no', contract_number: 'Contract no'
      },
      // Short form for the list: [title, values]. "name" is the item the issue is about.
      short: {
        missing_on_invoice: (p, f, L, name) => [`${name} is not on the invoice`, `Packing list: ${p.label}`],
        missing_on_packing: (p, f, L, name) => [`${name} is not on the packing list`, `Invoice: ${p.label}`],
        num_mismatch: (p, f, L, name) => [`${name}: ${L[p.field].toLowerCase()} differs`, p.converted ? `Invoice ${f(p.a)} ${p.aUnit}, packing list ${f(p.b)} ${p.bUnit} (converted)` : `Invoice ${f(p.a)}, packing list ${f(p.b)}`],
        text_mismatch: (p, f, L, name) => [`${name}: ${p.field === 'hs_code' ? 'HS code' : L[p.field].toLowerCase()} differs`, `Invoice ${p.a}, packing list ${p.b}`],
        nonpositive_value: (p, f, L, name) => [`${name}: ${L[p.field].toLowerCase()} is ${f(p.value)}`, p.doc === 'invoice' ? 'Invoice' : 'Packing list'],
        math: (p, f, L, name) => [`${name}: the amount does not add up`, `Invoice: ${f(p.qty)} × ${f(p.price)} = ${f(p.expect)}, written ${f(p.amount)}`],
        carton_math: (p, f, L, name) => [`${name}: cartons × per carton does not match quantity`, `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: ${f(p.cartons)} × ${f(p.per)} = ${f(p.expect)}, written ${f(p.qty)}`],
        net_gt_gross: (p, f, L, name) => [name ? `${name}: net is heavier than gross` : 'Net weight is heavier than gross', p.converted ? `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}${p.row == null ? ' total' : ''}: net ${f(p.net)} ${p.netUnit}, gross ${f(p.gross)} ${p.grossUnit} (converted)` : `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}${p.row == null ? ' total' : ''}: net ${f(p.net)}, gross ${f(p.gross)}`],
        hs_short: (p, f, L, name) => [`${name}: HS code is too short`, `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: ${p.value}`],
        hs_length: (p, f, L, name) => [`${name}: HS code has an unusual length`, `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: ${p.value}`],
        declared_total_mismatch: (p, f, L) => [`Total ${L[p.field].toLowerCase()} differs`, `Invoice ${f(p.a)}, packing list ${f(p.b)}`],
        declared_vs_lines: (p, f, L) => [`Total ${L[p.field].toLowerCase()} does not match the lines`, `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: written ${f(p.declared)}, lines add up to ${f(p.lines)}`],
        mixed_unit_price: (p, f, L, name) => [`${name}: several unit prices`, p.doc === 'invoice' ? 'Invoice' : 'Packing list'],
        mixed_hs_code: (p, f, L, name) => [`${name}: several HS codes`, p.values.join(', ')],
        mixed_origin: (p, f, L, name) => [`${name}: several origins`, p.values.join(', ')],
        ambiguous_number: (p) => ['Numbers like 1.234 can be read two ways', `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: read as 1.234, set the decimal style if this is wrong`],
        units_differ: (p, f, L, name) => [`${name}: ${p.field && L && L[p.field] ? L[p.field].toLowerCase() + ' ' : ''}units differ`, p.doc ? `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: ${p.aUnit} and ${p.bUnit}` : `Invoice ${p.aUnit}, packing list ${p.bUnit}`],
        reference_mismatch: (p) => [`${REFS_EN[p.field]} differs`, `Invoice ${p.a}, packing list ${p.b}`],
        amount_arithmetic: (p, f) => [p.check === 'lines' ? 'The amounts do not add up to the subtotal' : 'Subtotal and charges do not add up to the total', `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: calculated ${f(p.a)}, written ${f(p.b)}`],
        possible_match: (p, f) => [p.quantity ? 'Same product? The quantity differs' : 'Same product, different wording?', `${p.quantity ? `Quantity: invoice ${f(p.quantity[0])}, packing list ${f(p.quantity[1])}. ` : ''}Invoice "${p.a}", packing list "${p.b}"`],
        carton_overlap: (p) => [`Carton ${p.cartons} is listed twice`, `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: ${p.a} (${p.aRange}) and ${p.b} (${p.bRange})`],
        carton_gap: (p) => [`Carton ${p.cartons} is skipped`, `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: ${p.before}, then ${p.after}`],
        detail_mismatch: (p) => [`${DETAILS_EN[p.field]} differs`, `Invoice ${p.a}, packing list ${p.b}`],
        mixed_currency: (p) => ['More than one currency', `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: ${p.values.join(', ')}`],
        mixed_delivery_term: (p) => ['Two different delivery terms', `${p.doc === 'invoice' ? 'Invoice' : 'Packing list'}: ${p.a} at top, ${p.b} in total row`]
      },
      letter: {
        nothing: 'No corrections to request.',
        frame: (no, points) => `Subject: Corrections needed${no ? ', invoice ' + no : ''}\n\nHello,\n\nWe compared the invoice and the packing list for this shipment. Please look at the points below before the goods leave:\n\n${points}\n\nPlease send us the corrected documents.\n\nKind regards,`,
        confirm_which: 'Please confirm which one is correct.', confirm_same: 'Please confirm whether these are the same product.',
        correct_packing: (v) => `Please correct the packing list to ${v}.`, correct_invoice: (v) => `Please correct the invoice to ${v}.`,
        add_packing: 'Please add it to the packing list.', remove_packing: 'Please remove it from the packing list.',
        add_invoice: 'Please add it to the invoice.', remove_invoice: 'Please remove it from the invoice.',
        fix: {
          math: () => 'Please correct the amount and the invoice total.', net_gt_gross: () => 'Please check both weights and correct them.',
          carton_math: () => 'Please check the carton count, pieces per carton and quantity.',
          carton_overlap: () => 'Please correct the carton numbers, or confirm that this is a mixed carton.', carton_gap: () => 'Please confirm whether a carton is missing or correct the numbers.',
          units_differ: () => 'Please use the same unit in both documents.', hs_short: () => 'Please send the full HS code.',
          mixed_unit_price: () => 'Please confirm the unit prices.',
          mixed_currency: (p) => p && p.doc === 'packing' ? 'Please confirm the currency of the packing list.' : 'Please confirm the currency of the invoice.',
          mixed_delivery_term: (p) => p && p.doc === 'packing' ? 'Please confirm the delivery term on the packing list.' : 'Please confirm the delivery term on the invoice.',
          other: () => 'Please check and correct this.'
        },
        fact: {
          mixed_unit_price: (p) => `"${p.label}" has different unit prices on several lines in the ${p.doc === 'packing' ? 'packing list' : 'invoice'}.`,
          units_differ: (p, f, L) => `"${p.label}": ${p.field && L && L[p.field] ? L[p.field].toLowerCase() + ' ' : ''}units differ (${p.aUnit} vs ${p.bUnit}).`
        }
      }
    },

    tr: {
      name: 'Türkçe', locale: 'tr-TR',
      ui: {
        title: 'TradeDoc Diff — ticari faturayı çeki listesiyle karşılaştırın',
        local: 'Dosyalar bu bilgisayardan çıkmaz', settings: 'Ayarlar', close: 'Kapat', new_check: 'Yeni kontrol', language: 'Dil',
        head_a: 'Fatura ile çeki listesi ', head_mark: 'aynı şeyi mi', head_b: ' söylüyor?',
        intro: 'İki belgeyi bırakın. Uyuşmayan her rakam, belgenin üstünde işaretlensin.',
        invoice: 'Ticari fatura', packing: 'Çeki listesi',
        drop_invoice: 'Faturayı bırakın ya da seçin', drop_packing: 'Çeki listesini bırakın ya da seçin', drop_kind: 'PDF, Excel veya CSV',
        drop_other: 'Başka dosya seçin', file_read: (n) => `${n} satır okundu`,
        no_documents: 'Elinizde belge yok mu?', sample: 'Örnek sevkiyatı aç', sample_pdf: 'Aynı örnek, PDF olarak', to_result: 'Sonuca dön',
        checks: 'Neye bakar',
        checks_goods: 'Mal', checks_goods_text: 'Eksik kalem, miktar, birim, GTİP, menşe',
        checks_cartons: 'Koli ve ağırlık', checks_cartons_text: 'Koli sayısı, çakışan veya atlanan koli numarası, net ve brüt',
        checks_money: 'Para', checks_money_text: 'Satır hesabı, toplamlar, para birimi',
        checks_document: 'Belge', checks_document_text: 'Fatura no, alıcı, teslim şekli',
        sheet: 'Sayfa', same_sheet_warning: 'İki taraf da aynı dosyanın aynı sayfasını okuyor.',
        same_doc_warning: 'İki kutuda da aynı belge var. Sol tarafa faturayı, sağ tarafa çeki listesini bırakın.',
        same_doc_title: 'İki tarafta da aynı belge var',
        same_doc_hint: 'Bir belge kendisiyle her zaman uyuşur. Bir tarafa diğer belgeyi yükleyin.',
        swapped_warning: 'Belgeler ters kutulara konmuş görünüyor: çeki listesi fatura kutusunda veya fatura çeki listesi kutusunda.',
        swap_docs: 'Yer değiştir',
        confirm_again: 'Yeni kontrol başlatmak bu belgeler için verdiğiniz kararları silecek.',
        confirm_again_yes: 'Kararları sil ve yeni kontrol başlat',
        confirm_again_no: 'Vazgeç',
        tolerance: 'Ağırlık toleransı', number_style: 'Ondalık biçimi',
        settings_reading: 'Okuma',
        mapping_hint: 'Bir sütun yanlış eşlendiyse buradan değiştirin; kontrol hemen yeniden yapılır.',
        err_sample_pdf_load: 'Örnek PDF’ler yüklenemedi. Lütfen yeniden deneyin.',
        number_auto: 'Otomatik', number_dot: '1,234.56', number_comma: '1.234,56',
        issues: 'Bulunan farklar', totals: 'Toplamlar', lines: 'Satır satır', export: 'Raporu indir (Excel)',
        all_lines: 'Bütün satırlar ve toplamlar yan yana',
        not_ready: (n) => `Bu sevkiyat hazır değil: ${n} fark karar bekliyor`,
        all_decided: 'Her fark için karar verdiniz',
        no_diff_partial: 'Kontrol edilebilenlerde fark yok',
        clean_hint: 'Bütün kontroller yapıldı, belgeler birbirini tutuyor.',
        mail: 'Düzeltme e-postası', keys_hint: 'Farklar arasında gezmek için', show_mark: 'Belgede göster',
        show_on_invoice: 'Faturada göster', show_on_packing: 'Çeki listesinde göster', back_to_list: 'Listeye dön',
        which_right: 'Hangisi doğru?', what_to_do: 'Ne yapılsın?', same_product: 'Bunlar aynı ürün mü?',
        choice: { invoice: 'Fatura', packing: 'Çeki listesi', skip: 'Yok say', fix: 'Düzeltilsin', same: 'Aynı ürün', different: 'Farklı ürünler', settings: 'Ayarları aç' },
        decision_cleared: 'karar kaldırıldı',
        answers: 'Yanıtlarınız', answer_same: 'aynı ürün', answer_different: 'farklı ürünler', undo: 'Geri al',
        notes: (n) => `${n} kontrol yapılamadı`, notes_only: 'Notlar',
        page_view: 'PDF sayfası', lines_view: 'Okunan satırlar', view: 'Görünüm', enlarge: 'Büyüt', page_of: (n, all) => `Sayfa ${n} / ${all}`,
        page_failed: 'PDF sayfası çizilemedi; yerine okunan satırlar gösteriliyor.',
        doc_total: 'Toplam', doc_sum: 'Satırların toplamı', not_written: 'bu belgede yazmıyor', gap: (name) => `${name} bu belgede yok`,
        line_ok: 'fark yok', line_marks: (list) => `fark ${list}`, line_unchecked: 'karşılaştırılmadı', line_partial: 'bu satırda her şey kontrol edilemedi',
        mail_title: 'Tedarikçiye gönderin', mail_hint: 'Metin, verdiğiniz kararlardan yazıldı. Karar vermediğiniz farklar soru olarak soruluyor.',
        mail_back: 'Belgelere dön', mail_language: 'E-posta dili', mail_copy: 'Metni kopyala', mail_text: 'E-posta metni',
        mail_conflict: 'E-postayı düzenlediniz; ardından bir karar veya dil değişti.',
        mail_use_new: 'Yeni metni kullan', mail_keep_mine: 'Benim metnim kalsın',
        copied: 'Metin kopyalandı', copy_failed: 'Kopyalanamadı, metni seçip kopyalayın',
        decisions: 'Kararlarınız', decisions_hint: 'Değiştirmek için farka tıklayın.',
        decided: { invoice: 'Fatura doğru', packing: 'Çeki listesi doğru', skip: 'E-postada yok', fix: 'Düzeltme istenecek', open_two: 'Soru olarak sorulacak', open_one: 'Düzeltme istenecek', open_match: 'Soru olarak sorulacak', open_reading: 'E-postada yok' },
        foot: 'MIT lisanslı açık kaynak. Sonuçlar yardımcıdır, gümrük beyanı değildir — her zaman asıl belgeleri kontrol edin.',
        source: 'GitHub\'da kaynak kodu',
        no_file: 'Henüz dosya yok.', not_in_doc: '— bu belgede yok —', column: 'Sütun',
        hidden_rows: (n) => `${n} gizli satır atlandı.`,
        unreadable_cells: (n) => `${n} hücrede Excel hatası ya da sonucu kaydedilmemiş formül var; boş okundu.`,
        no_diff: '✓ Fark bulunamadı', no_diff_notices: (n) => `Kontrol edilebilenlerde fark yok — ${n} kontrol yapılamadı`,
        notices_count: (n) => `${n} kontrol yapılamadı`,
        errors: (n) => `${n} hata`, warnings: (n) => `${n} uyarı`,
        compared: (n) => `${n} kalem karşılaştırıldı`, item: 'Kalem',
        sev_error: 'hata', sev_warning: 'uyarı', sev_info: 'bilgi',
        not_on_invoice: 'Faturada yok', not_on_packing: 'Çeki listesinde yok',
        match_by: { sku: 'ürün kodu / SKU', description: 'ürün açıklaması', order: 'satır sırası (ortak ürün kodu ya da açıklama sütunu bulunamadı)' },
        match_note: (how) => `Satırlar ${how} ile eşleştirildi. Her hücrede üstte fatura, altta çeki listesi değeri var.`,
        err_no_table: (name) => `"${name}" dosyasında tanınan sütun adlarına sahip bir tablo bulunamadı. Dosyada "Item No, Description, Qty" gibi bir başlık satırı olduğundan emin olun.`,
        err_read: (name, msg) => `"${name}" okunamadı: ${msg}`,
        err_file_too_large: (name) => `"${name}" 25 MB sınırını aşıyor. Daha küçük bir dosya seçin.`,
        err_pdf_pages: (name) => `"${name}" 50 sayfadan uzun. Daha kısa bir PDF seçin.`,
        err_xlsx_entry_large: (name) => `"${name}" içindeki açılmış tablo verisi 100 MB sınırını aşıyor; dosya okunamıyor.`,
        err_pdf_scanned: (name) => `"${name}" içinde seçilebilir metin yok. Büyük olasılıkla taranmış bir sayfa ya da fotoğraf; TradeDoc Diff bunları henüz okuyamıyor. Excel dosyasını ya da sisteminizden alınmış bir PDF'i kullanın.`,
        err_pdf_password: (name) => `"${name}" şifreli. Dosyayı açıp şifresiz bir kopyasını kaydedin ve yeniden deneyin.`,
        err_pdf_file_protocol: 'Sayfa doğrudan dosyadan (file://) açıldığında PDF okunamaz. PDF için siteyi ya da yerel sunucuyu kullanın.',
        pdf_note: "PDF'teki kelimelerin yerinden yeniden kuruldu. Sütunları Ayarlar'dan kontrol edebilirsiniz.",
        err_empty: (names) => `${names} içinde ürün satırı bulunamadı. Sütun başlıklarının altındaki tablo boş. Bu boş bir şablon olabilir ya da ürünler başka bir sayfada olabilir.`,
        and: 've',
        report_issues_sheet: 'Sorunlar', report_lines_sheet: 'Satırlar', report_totals_sheet: 'Toplamlar',
        report_issue_headers: ['Önem', 'Mesaj', 'Konum'],
        report_line_headers: ['Kalem', 'Alan', 'Fatura', 'Çeki listesi', 'Durum'],
        report_total_headers: ['Alan', 'Fatura', 'Çeki listesi', 'Faturada beyan', 'Çeki listesinde beyan'],
        report_missing_invoice: 'Faturada yok', report_missing_packing: 'Çeki listesinde yok',
        report_different: 'Farklı', report_not_checked: 'Kontrol edilmedi', report_same: 'Aynı',
        report_file: 'tradedoc-diff-rapor.xlsx',
        explain_label: 'Miktar farkı',
        explain: (e, f) => `Toplam miktar farkı ${f(Math.abs(e.diff))} (fatura ${f(e.invoice)}, çeki listesi ${f(e.packing)}): ${explainParts(e, f, 'çeki listesinde yok', 'faturada yok', 'diğer kalemler')}.`,
        err_report: (msg) => `Excel raporu oluşturulamadı: ${msg}`,
      },
      fields: {
        sku: 'Ürün kodu / SKU', description: 'Açıklama', hs_code: 'GTİP / HS kodu', quantity: 'Miktar', unit: 'Birim',
        cartons: 'Koli', carton_no: 'Koli numaraları', pcs_per_carton: 'Koli içi adet', net_weight: 'Net ağırlık', gross_weight: 'Brüt ağırlık', unit_price: 'Birim fiyat',
        amount: 'Tutar', origin: 'Menşe'
      },
      messages: {
        missing_on_invoice: (p) => `"${p.label}" çeki listesinde var (${rowsTR(p.rows)}) ama faturada yok.`,
        missing_on_packing: (p) => `"${p.label}" faturada var (${rowsTR(p.rows)}) ama çeki listesinde yok.`,
        num_mismatch: (p, f, L) => p.converted
          ? `"${p.label}": ${L[p.field].toLocaleLowerCase('tr-TR')} faturada ${f(p.a)} ${p.aUnit}, çeki listesinde ${f(p.b)} ${p.bUnit} (birim çevrilerek karşılaştırıldı).`
          : `"${p.label}": ${L[p.field].toLocaleLowerCase('tr-TR')} faturada ${f(p.a)}, çeki listesinde ${f(p.b)}.`,
        text_mismatch: (p, f, L) => `"${p.label}": ${L[p.field]} faturada "${p.a}", çeki listesinde "${p.b}".`,
        nonpositive_value: (p, f, L) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${rowTR(p.row)}: ${L[p.field].toLocaleLowerCase('tr-TR')} ${f(p.value)}.`,
        math: (p, f) => `Fatura ${rowTR(p.row)}: ${f(p.qty)} × ${f(p.price)} = ${f(p.expect)}, ama tutar ${f(p.amount)} yazıyor.`,
        carton_math: (p, f) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${rowTR(p.row)}: ${f(p.cartons)} koli × ${f(p.per)} adet/koli = ${f(p.expect)}, ama miktar ${f(p.qty)} yazıyor.`,
        net_gt_gross: (p, f) => p.converted
          ? `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${p.row != null ? rowTR(p.row) : 'toplam'}: net ağırlık (${f(p.net)} ${p.netUnit}) brüt ağırlıktan (${f(p.gross)} ${p.grossUnit}) büyük (birim çevrilerek karşılaştırıldı).`
          : `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${p.row != null ? rowTR(p.row) : 'toplam'}: net ağırlık (${f(p.net)}) brüt ağırlıktan (${f(p.gross)}) büyük.`,
        hs_short: (p) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${rowTR(p.row)}: GTİP "${p.value}" 6 haneden kısa.`,
        hs_length: (p) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${rowTR(p.row)}: GTİP "${p.value}" alışılmadık uzunlukta (${p.digits} hane).`,
        declared_total_mismatch: (p, f) => `Toplam ${({ cartons: 'koli', net_weight: 'net ağırlık', gross_weight: 'brüt ağırlık', quantity: 'miktar' })[p.field]}: faturada ${f(p.a)}, çeki listesinde ${f(p.b)}.`,
        declared_vs_lines: (p, f, L) => `${p.doc === 'invoice' ? 'Faturada' : 'Çeki listesinde'} beyan edilen ${L[p.field].toLocaleLowerCase('tr-TR')} (${f(p.declared)}) satır toplamıyla (${f(p.lines)}) uyuşmuyor.`,
        total_not_found: (p, f, L) => p.doc === 'either'
          ? `${L[p.field]}: iki belgede de bulunamadı, kontrol edilmedi.`
          : `${L[p.field]}: ${p.doc === 'invoice' ? 'faturada' : 'çeki listesinde'} bulunamadı, kontrol edilmedi.`,
        field_not_checked: (p, f, L) => {
          const label = (L || LANGS.tr.fields)[p.field];
          const where = p.doc === 'either' ? 'iki belgede de' : p.doc === 'invoice' ? 'faturada' : 'çeki listesinde';
          return p.items && p.items.length
            ? `${label}: ${where} şu kalemlerde eksik (${p.items.join(', ')}), kontrol edilmedi.`
            : `${label}: ${where} bulunamadı, kontrol edilmedi.`;
        },
        charge_line: (p) => `"${p.label}" bir masraf ya da hizmet satırı gibi görünüyor; çeki listesinde aranmadı.`,
        units_differ: (p, f, L) => `"${p.label}": ${p.field ? lowTR((L || LANGS.tr.fields)[p.field]) + ' birimleri' : 'birimler'} farklı (${p.aUnit} ve ${p.bUnit}), elle kontrol edin.`,
        reference_mismatch: (p) => `${REFS_TR[p.field]} faturada "${p.a}", çeki listesinde "${p.b}".`,
        amount_arithmetic: (p, f) => p.check === 'lines'
          ? `${p.doc === 'invoice' ? 'Faturadaki' : 'Çeki listesindeki'} satır tutarlarının toplamı ${f(p.a)}, ancak ara toplam ${f(p.b)} yazıyor.`
          : `${p.doc === 'invoice' ? 'Faturada' : 'Çeki listesinde'} ara toplam, navlun ve sigorta toplamı ${f(p.a)}, ancak belge toplamı ${f(p.b)} yazıyor.`,
        mixed_unit_price: (p) => `"${p.label}" kaleminin ${p.doc === 'invoice' ? 'faturadaki' : 'çeki listesindeki'} birden fazla satırında birim fiyat farklı; ilk satırdaki fiyat kullanıldı.`,
        mixed_hs_code: (p) => `"${p.label}" ${p.doc === 'invoice' ? 'faturanın' : 'çeki listesinin'} birkaç satırında farklı GTİP ile yazılmış: ${p.values.join(', ')}.`,
        mixed_origin: (p) => `"${p.label}" ${p.doc === 'invoice' ? 'faturanın' : 'çeki listesinin'} birkaç satırında farklı menşe ile yazılmış: ${p.values.join(', ')}.`,
        ambiguous_number: (p) => `${p.doc === 'invoice' ? 'Faturadaki' : 'Çeki listesindeki'} 1.234 gibi sayılar belirsiz; 1.234 olarak okundu. Bu doğru değilse ondalık biçimini değiştirin.`,
        merged_numeric_cells: () => 'Sayı sütunlarında birleştirilmiş hücre var: bu toplamları elle kontrol edin.',
        possible_match: (p) => `Faturadaki "${p.a}" (${rowsTR(p.aRows)}) ile çeki listesindeki "${p.b}" (${rowsTR(p.bRows)}) aynı ürün olabilir.`,
        carton_overlap: (p) => `${p.doc === 'invoice' ? 'Faturada' : 'Çeki listesinde'} ${p.cartons} numaralı koli iki kez geçiyor: "${p.a}" (${p.aRange}) ve "${p.b}" (${p.bRange}).`,
        carton_gap: (p) => `${p.doc === 'invoice' ? 'Faturada' : 'Çeki listesinde'} ${p.cartons} numaralı koli yok: numaralar ${p.before} sonrasında ${p.after} ile devam ediyor.`,
        carton_shared: (p) => `${p.doc === 'invoice' ? 'Faturada' : 'Çeki listesinde'} ${p.cartons} numaralı kolide birkaç ürün var (${p.items.join(', ')}); karışık koli olarak okundu.`,
        carton_unreadable: (p) => `${p.doc === 'invoice' ? 'Faturadaki' : 'Çeki listesindeki'} koli numaraları (${rowsTR(p.rows)}) okunamadı ("${p.value}"); atlanan numara kontrolü yapılmadı.`,
        carton_not_sequential: (p) => `${p.doc === 'invoice' ? 'Faturadaki' : 'Çeki listesindeki'} koli numaraları sırayla gitmiyor; atlanan numara kontrolü yapılmadı.`,
        detail_mismatch: (p) => `${DETAILS_TR[p.field]} faturada "${p.a}", çeki listesinde "${p.b}".`,
        detail_not_found: (p) => `${DETAILS_TR[p.field]}: ${p.doc === 'either' ? 'iki belgede de' : p.doc === 'invoice' ? 'faturada' : 'çeki listesinde'} bulunamadı, kontrol edilmedi.`,
        party_roles_differ: (p) => `Faturada ${DETAILS_TR[p.aRole].toLocaleLowerCase('tr-TR')} "${p.a}", çeki listesinde ${DETAILS_TR[p.bRole].toLocaleLowerCase('tr-TR')} "${p.b}". Bunlar iki ayrı firma olabilir, bu yüzden karşılaştırılmadı.`,
        mixed_currency: (p) => `${p.doc === 'invoice' ? 'Faturada' : 'Çeki listesinde'} birden fazla para birimi var: ${p.values.join(', ')}.`,
        mixed_delivery_term: (p) => `${p.doc === 'invoice' ? 'Faturada' : 'Çeki listesinde'} teslim şekli ${p.a}, ancak toplam satırında ${p.b} yazıyor.`
      },
      details: {
        buyer: 'Alıcı', consignee: 'Gönderilen', seller: 'Satıcı', shipper: 'Gönderici', exporter: 'İhracatçı',
        delivery_term: 'Teslim', delivery_term_total: 'Toplam satırı teslim', port_of_loading: 'Yükleme limanı', port_of_discharge: 'Tahliye limanı',
        origin: 'Menşe', currency: 'Para birimi', invoice_number: 'Fatura no', purchase_order: 'Sipariş no', transport_reference: 'AWB / B/L',
        lc_number: 'Akreditif no', contract_number: 'Sözleşme no'
      },
      short: {
        missing_on_invoice: (p, f, L, name) => [`${name} faturada yok`, `Çeki listesinde: ${p.label}`],
        missing_on_packing: (p, f, L, name) => [`${name} çeki listesinde yok`, `Faturada: ${p.label}`],
        num_mismatch: (p, f, L, name) => [`${name}: ${lowTR(L[p.field])} farklı`, p.converted ? `Fatura ${f(p.a)} ${p.aUnit}, çeki listesi ${f(p.b)} ${p.bUnit} (çevrildi)` : `Fatura ${f(p.a)}, çeki listesi ${f(p.b)}`],
        text_mismatch: (p, f, L, name) => [`${name}: ${p.field === 'hs_code' ? 'GTİP kodu' : lowTR(L[p.field])} farklı`, `Fatura ${p.a}, çeki listesi ${p.b}`],
        nonpositive_value: (p, f, L, name) => [`${name}: ${lowTR(L[p.field])} ${f(p.value)}`, p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'],
        math: (p, f, L, name) => [`${name}: tutar tutmuyor`, `Fatura: ${f(p.qty)} × ${f(p.price)} = ${f(p.expect)}, yazan ${f(p.amount)}`],
        carton_math: (p, f, L, name) => [`${name}: koli × koli içi adet miktarı tutmuyor`, `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: ${f(p.cartons)} × ${f(p.per)} = ${f(p.expect)}, yazan ${f(p.qty)}`],
        net_gt_gross: (p, f, L, name) => [name ? `${name}: neti brütünden ağır` : 'Net ağırlık brütten ağır', p.converted ? `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}${p.row == null ? ' toplamı' : ''}: net ${f(p.net)} ${p.netUnit}, brüt ${f(p.gross)} ${p.grossUnit} (çevrildi)` : `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}${p.row == null ? ' toplamı' : ''}: net ${f(p.net)}, brüt ${f(p.gross)}`],
        hs_short: (p, f, L, name) => [`${name}: GTİP kodu kısa`, `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: ${p.value}`],
        hs_length: (p, f, L, name) => [`${name}: GTİP kodunun uzunluğu alışılmadık`, `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: ${p.value}`],
        declared_total_mismatch: (p, f, L) => [`Toplam ${lowTR(L[p.field])} farklı`, `Fatura ${f(p.a)}, çeki listesi ${f(p.b)}`],
        declared_vs_lines: (p, f, L) => [`Toplam ${lowTR(L[p.field])} satırları tutmuyor`, `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: yazan ${f(p.declared)}, satırların toplamı ${f(p.lines)}`],
        mixed_unit_price: (p, f, L, name) => [`${name}: birden fazla birim fiyat`, p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'],
        mixed_hs_code: (p, f, L, name) => [`${name}: birden fazla GTİP`, p.values.join(', ')],
        mixed_origin: (p, f, L, name) => [`${name}: birden fazla menşe`, p.values.join(', ')],
        ambiguous_number: (p) => ['1.234 gibi sayılar iki türlü okunabilir', `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: 1.234 olarak okundu, yanlışsa ondalık biçimini seçin`],
        units_differ: (p, f, L, name) => [`${name}: ${p.field && L && L[p.field] ? lowTR(L[p.field]) + ' birimi' : 'birim'} farklı`, p.doc ? `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: ${p.aUnit} ve ${p.bUnit}` : `Fatura ${p.aUnit}, çeki listesi ${p.bUnit}`],
        reference_mismatch: (p) => [`${p.field === 'purchase_order' ? 'Sipariş numarası' : REFS_TR[p.field]} farklı`, `Fatura ${p.a}, çeki listesi ${p.b}`],
        amount_arithmetic: (p, f) => [p.check === 'lines' ? 'Tutarlar ara toplamı tutmuyor' : 'Ara toplam ve masraflar toplamı tutmuyor', `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: hesaplanan ${f(p.a)}, yazan ${f(p.b)}`],
        possible_match: (p, f) => [p.quantity ? 'Aynı ürün mü? Miktarı farklı' : 'Aynı ürün, farklı yazım mı?', `${p.quantity ? `Miktar: fatura ${f(p.quantity[0])}, çeki listesi ${f(p.quantity[1])}. ` : ''}Fatura "${p.a}", çeki listesi "${p.b}"`],
        carton_overlap: (p) => [`${p.cartons} numaralı koli iki kez geçiyor`, `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: ${p.a} (${p.aRange}) ve ${p.b} (${p.bRange})`],
        carton_gap: (p) => [`${p.cartons} numaralı koli atlanmış`, `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: ${p.before}, sonra ${p.after}`],
        detail_mismatch: (p) => [`${DETAILS_TR[p.field]} farklı`, `Fatura ${p.a}, çeki listesi ${p.b}`],
        mixed_currency: (p) => ['Birden fazla para birimi', `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: ${p.values.join(', ')}`],
        mixed_delivery_term: (p) => ['İki farklı teslim şekli', `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'}: üstte ${p.a}, toplam satırında ${p.b}`]
      },
      letter: {
        nothing: 'İstenecek düzeltme yok.',
        frame: (no, points) => `Konu: Düzeltme gerekiyor${no ? ', fatura ' + no : ''}\n\nMerhaba,\n\nBu sevkiyatın faturasıyla çeki listesini karşılaştırdık. Mal çıkmadan önce şu noktalara bakmanızı rica ederiz:\n\n${points}\n\nDüzeltilmiş belgeleri bize gönderir misiniz?\n\nİyi çalışmalar,`,
        confirm_which: 'Hangisinin doğru olduğunu teyit eder misiniz?', confirm_same: 'Bunların aynı ürün olup olmadığını teyit eder misiniz?',
        correct_packing: (v) => `Lütfen çeki listesini ${v} olarak düzeltin.`, correct_invoice: (v) => `Lütfen faturayı ${v} olarak düzeltin.`,
        add_packing: 'Lütfen çeki listesine ekleyin.', remove_packing: 'Lütfen çeki listesinden çıkarın.',
        add_invoice: 'Lütfen faturaya ekleyin.', remove_invoice: 'Lütfen faturadan çıkarın.',
        fix: {
          math: () => 'Lütfen tutarı ve fatura toplamını düzeltin.', net_gt_gross: () => 'Lütfen iki ağırlığı da kontrol edip düzeltin.',
          carton_math: () => 'Lütfen koli sayısı, koli içi adet ve miktarı kontrol edip düzeltin.',
          carton_overlap: () => 'Lütfen koli numaralarını düzeltin ya da bunun karışık koli olduğunu teyit edin.', carton_gap: () => 'Eksik koli mi var, numara mı yanlış? Teyit eder misiniz?',
          units_differ: () => 'Lütfen iki belgede de aynı birimi kullanın.', hs_short: () => 'Lütfen GTİP kodunun tamamını gönderin.',
          mixed_unit_price: () => 'Birim fiyatları teyit eder misiniz?',
          mixed_currency: (p) => p && p.doc === 'packing' ? 'Çeki listesinin para birimini teyit eder misiniz?' : 'Faturanın para birimini teyit eder misiniz?',
          mixed_delivery_term: (p) => p && p.doc === 'packing' ? 'Çeki listesindeki teslim şeklini teyit eder misiniz?' : 'Faturadaki teslim şeklini teyit eder misiniz?',
          other: () => 'Lütfen kontrol edip düzeltin.'
        },
        fact: {
          mixed_unit_price: (p) => `"${p.label}" kaleminin ${p.doc === 'packing' ? 'çeki listesindeki' : 'faturadaki'} birden fazla satırında farklı birim fiyatlar yazılmış.`,
          units_differ: (p, f, L) => `"${p.label}": ${p.field ? lowTR((L || LANGS.tr.fields)[p.field]) + ' birimleri' : 'birimler'} farklı (${p.aUnit} ve ${p.bUnit}).`
        }
      }
    }
  };

  function pick() {
    try { const saved = localStorage.getItem('tradedoc-lang'); if (saved && LANGS[saved]) return saved; } catch (e) { /* storage may be blocked */ }
    const nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    const short = nav.toLowerCase().split('-')[0];
    return LANGS[short] ? short : 'en';
  }

  root.TradeDocI18n = { LANGS, pick };
})(globalThis);
