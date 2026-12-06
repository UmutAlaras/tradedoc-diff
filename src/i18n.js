// TradeDoc Diff — interface languages. To add a language, copy the "tr" block and translate it.
(function (root) {
  'use strict';
  const W_TR = { row: 'satır', page: 'sayfa', line: 'satır' };
  const core = () => root.TradeDocCore || (typeof require !== 'undefined' ? require('./core.js') : null);
  const rowTR = (r) => core().rowRef(r, W_TR), rowsTR = (rs) => core().rowsRef(rs, W_TR);

  const LANGS = {
    en: {
      name: 'English', locale: 'en-US',
      ui: {
        title: 'TradeDoc Diff — check a commercial invoice against its packing list',
        tag: 'Check a commercial invoice against its packing list before shipment.',
        privacy: '🔒 Runs entirely in your browser. Your files are never uploaded anywhere.',
        invoice: 'Commercial invoice', packing: 'Packing list',
        sheet: 'Sheet', same_sheet_warning: 'Both sides read the same sheet of the same file.',
        drop_hint: 'Drop an Excel, CSV or PDF file, or click to choose',
        sample: 'Try with sample documents', sample_pdf: 'Try with sample PDFs', tolerance: 'Weight tolerance', number_style: 'Decimal style',
        mapping_hint: 'If a column was matched wrongly, change it here; the check runs again at once.',
        notices_hint: 'Some totals were not in one of the documents, so they could not be compared. See the notes below.',
        err_sample_pdf_load: 'Could not load the sample PDFs. Please try again.',
        number_auto: 'Auto', number_dot: '1,234.56', number_comma: '1.234,56',
        mapping: 'Columns detected — click to check or change',
        issues: 'Issues', totals: 'Totals', lines: 'Line by line', export: 'Download report (Excel)',
        foot: 'Open source under the MIT license. Results are a helper, not a customs declaration — always check the originals.',
        source: 'Source code on GitHub',
        no_file: 'No file yet.', not_in_doc: '— not in this document —', column: 'Column',
        hidden_rows: (n) => `${n} hidden rows were skipped.`,
        no_diff: '✓ No differences found', no_diff_notices: (n) => `No differences in what could be checked — ${n} checks not possible`,
        notices_count: (n) => `${n} checks not possible`,
        errors: (n) => `${n} error${n > 1 ? 's' : ''}`, warnings: (n) => `${n} warning${n > 1 ? 's' : ''}`,
        compared: (n) => `${n} items compared`, nothing: 'No issues found.', item: 'Item',
        sev_error: 'error', sev_warning: 'warning', sev_info: 'info',
        not_on_invoice: 'Not on invoice', not_on_packing: 'Not on packing list',
        match_by: { sku: 'item number / SKU', description: 'description', order: 'line order (no shared item number or description column was found)' },
        match_note: (how) => `Lines are matched by ${how}. Each cell shows invoice / packing list.`,
        err_no_table: (name) => `Could not find a table with recognisable column names in "${name}". Check that the file has a header row such as "Item No, Description, Qty".`,
        err_read: (name, msg) => `Could not read "${name}": ${msg}`,
        err_file_too_large: (name) => `"${name}" is larger than 25 MB. Choose a smaller file.`,
        err_pdf_pages: (name) => `"${name}" has more than 50 pages. Choose a shorter PDF.`,
        err_xlsx_entry_large: (name) => `"${name}" contains spreadsheet data larger than the 100 MB safety limit and cannot be read.`,
        err_pdf_scanned: (name) => `"${name}" has no selectable text. It is probably a scanned page or a photo, which TradeDoc Diff cannot read yet. Use the Excel file or a PDF exported from your system.`,
        err_pdf_password: (name) => `"${name}" is password-protected. Open it, save a copy without a password, and try again.`,
        pdf_note: 'PDF tables are rebuilt from the position of the words. Open "Columns detected" to check them.',
        err_empty: (names) => `No line items were found in ${names}. The table under the column headings is empty. This may be a blank template, or the items may be on another worksheet.`,
        and: 'and',
        report_issues_sheet: 'Issues', report_lines_sheet: 'Lines', report_totals_sheet: 'Totals',
        report_issue_headers: ['Severity', 'Message', 'Location'],
        report_line_headers: ['Item', 'Field', 'Invoice', 'Packing list', 'Status'],
        report_total_headers: ['Field', 'Invoice', 'Packing list', 'Invoice declared', 'Packing list declared'],
        report_missing_invoice: 'Missing from invoice', report_missing_packing: 'Missing from packing list',
        report_different: 'Different', report_not_checked: 'Not checked', report_same: 'Match',
        report_file: 'tradedoc-diff-report.xlsx',
        err_report: (msg) => `Could not create the Excel report: ${msg}`,
      },
      fields: null, // English field labels come from core
      messages: null // English messages come from core
    },

    tr: {
      name: 'Türkçe', locale: 'tr-TR',
      ui: {
        title: 'TradeDoc Diff — ticari faturayı çeki listesiyle karşılaştırın',
        tag: 'Sevkiyat çıkmadan önce ticari faturayı çeki listesiyle karşılaştırın, olası hataları erkenden görün.',
        privacy: '🔒 Tamamen tarayıcınızda çalışır. Dosyalarınız hiçbir yere yüklenmez.',
        invoice: 'Ticari fatura', packing: 'Çeki listesi (packing list)',
        sheet: 'Sayfa', same_sheet_warning: 'İki taraf da aynı dosyanın aynı sayfasını okuyor.',
        drop_hint: 'Excel, CSV ya da PDF dosyasını sürükleyin veya tıklayıp seçin',
        sample: 'Örnek belgelerle dene', sample_pdf: "Örnek PDF'lerle dene", tolerance: 'Ağırlık toleransı', number_style: 'Ondalık biçimi',
        mapping_hint: 'Bir sütun yanlış eşlendiyse buradan değiştirin; kontrol hemen yeniden yapılır.',
        notices_hint: 'Bazı toplamlar belgelerden birinde yok, bu yüzden karşılaştırılamadı. Ayrıntı aşağıdaki notlarda.',
        err_sample_pdf_load: 'Örnek PDF’ler yüklenemedi. Lütfen yeniden deneyin.',
        number_auto: 'Otomatik', number_dot: '1,234.56', number_comma: '1.234,56',
        mapping: 'Algılanan sütunlar — kontrol etmek ya da değiştirmek için tıklayın',
        issues: 'Sorunlar', totals: 'Toplamlar', lines: 'Satır satır', export: 'Raporu indir (Excel)',
        foot: 'MIT lisanslı açık kaynak. Sonuçlar yardımcıdır, gümrük beyanı değildir — her zaman asıl belgeleri kontrol edin.',
        source: 'GitHub\'da kaynak kodu',
        no_file: 'Henüz dosya yok.', not_in_doc: '— bu belgede yok —', column: 'Sütun',
        hidden_rows: (n) => `${n} gizli satır atlandı.`,
        no_diff: '✓ Fark bulunamadı', no_diff_notices: (n) => `Kontrol edilebilenlerde fark yok — ${n} kontrol yapılamadı`,
        notices_count: (n) => `${n} kontrol yapılamadı`,
        errors: (n) => `${n} hata`, warnings: (n) => `${n} uyarı`,
        compared: (n) => `${n} kalem karşılaştırıldı`, nothing: 'Sorun bulunamadı.', item: 'Kalem',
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
        pdf_note: 'PDF tabloları kelimelerin sayfadaki yerinden yeniden kuruluyor. Kontrol için "Algılanan sütunlar" bölümünü açın.',
        err_empty: (names) => `${names} içinde ürün satırı bulunamadı. Sütun başlıklarının altındaki tablo boş. Bu boş bir şablon olabilir ya da ürünler başka bir sayfada olabilir.`,
        and: 've',
        report_issues_sheet: 'Sorunlar', report_lines_sheet: 'Satırlar', report_totals_sheet: 'Toplamlar',
        report_issue_headers: ['Önem', 'Mesaj', 'Konum'],
        report_line_headers: ['Kalem', 'Alan', 'Fatura', 'Çeki listesi', 'Durum'],
        report_total_headers: ['Alan', 'Fatura', 'Çeki listesi', 'Faturada beyan', 'Çeki listesinde beyan'],
        report_missing_invoice: 'Faturada yok', report_missing_packing: 'Çeki listesinde yok',
        report_different: 'Farklı', report_not_checked: 'Kontrol edilmedi', report_same: 'Aynı',
        report_file: 'tradedoc-diff-rapor.xlsx',
        err_report: (msg) => `Excel raporu oluşturulamadı: ${msg}`,
      },
      fields: {
        sku: 'Ürün kodu / SKU', description: 'Açıklama', hs_code: 'GTİP / HS kodu', quantity: 'Miktar', unit: 'Birim',
        cartons: 'Koli', net_weight: 'Net ağırlık', gross_weight: 'Brüt ağırlık', unit_price: 'Birim fiyat',
        amount: 'Tutar', origin: 'Menşe'
      },
      messages: {
        missing_on_invoice: (p) => `"${p.label}" çeki listesinde var (${rowsTR(p.rows)}) ama faturada yok.`,
        missing_on_packing: (p) => `"${p.label}" faturada var (${rowsTR(p.rows)}) ama çeki listesinde yok.`,
        num_mismatch: (p, f, L) => `"${p.label}": ${L[p.field].toLocaleLowerCase('tr-TR')} faturada ${f(p.a)}, çeki listesinde ${f(p.b)}.`,
        text_mismatch: (p, f, L) => `"${p.label}": ${L[p.field]} faturada "${p.a}", çeki listesinde "${p.b}".`,
        nonpositive_value: (p, f, L) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${rowTR(p.row)}: ${L[p.field].toLocaleLowerCase('tr-TR')} ${f(p.value)}.`,
        math: (p, f) => `Fatura ${rowTR(p.row)}: ${f(p.qty)} × ${f(p.price)} = ${f(p.expect)}, ama tutar ${f(p.amount)} yazıyor.`,
        net_gt_gross: (p, f) => `Çeki listesi ${rowTR(p.row)}: net ağırlık (${f(p.net)}) brüt ağırlıktan (${f(p.gross)}) büyük.`,
        hs_short: (p) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${rowTR(p.row)}: GTİP "${p.value}" 6 haneden kısa.`,
        hs_length: (p) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ${rowTR(p.row)}: GTİP "${p.value}" alışılmadık uzunlukta (${p.digits} hane).`,
        declared_total_mismatch: (p, f) => `Toplam ${({ cartons: 'koli', net_weight: 'net ağırlık', gross_weight: 'brüt ağırlık', quantity: 'miktar' })[p.field]}: faturada ${f(p.a)}, çeki listesinde ${f(p.b)}.`,
        declared_vs_lines: (p, f, L) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} beyan edilen ${L[p.field].toLocaleLowerCase('tr-TR')} (${f(p.declared)}) satır toplamıyla (${f(p.lines)}) uyuşmuyor.`,
        total_not_found: (p, f, L) => p.doc === 'either'
          ? `${L[p.field]}: iki belgede de bulunamadı, kontrol edilmedi.`
          : `${L[p.field]}: ${p.doc === 'invoice' ? 'faturada' : 'çeki listesinde'} bulunamadı, kontrol edilmedi.`,
        charge_line: (p) => `"${p.label}" bir masraf ya da hizmet satırı gibi görünüyor; çeki listesinde aranmadı.`,
        units_differ: (p) => `"${p.label}": birimler farklı (${p.aUnit} ve ${p.bUnit}), elle kontrol edin.`,
        reference_mismatch: (p) => `${p.field === 'invoice_number' ? 'Fatura numarası' : p.field === 'purchase_order' ? 'Satın alma siparişi' : 'AWB / B/L numarası'} faturada "${p.a}", çeki listesinde "${p.b}".`,
        amount_arithmetic: (p, f) => p.check === 'lines'
          ? `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} satır tutarları ${f(p.a)}, ancak ara toplam ${f(p.b)}.`
          : `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} ara toplamı, navlun ve sigorta ${f(p.a)}, ancak belge toplamı ${f(p.b)}.`,
        mixed_unit_price: (p) => `"${p.label}" kaleminin ${p.doc === 'invoice' ? 'faturada' : 'çeki listesinde'} birden fazla satırında birim fiyat farklı; ilk satırdaki fiyat kullanıldı.`,
        mixed_hs_code: (p) => `"${p.label}" ${p.doc === 'invoice' ? 'faturanın' : 'çeki listesinin'} birkaç satırında farklı GTİP ile yazılmış: ${p.values.join(', ')}.`,
        mixed_origin: (p) => `"${p.label}" ${p.doc === 'invoice' ? 'faturanın' : 'çeki listesinin'} birkaç satırında farklı menşe ile yazılmış: ${p.values.join(', ')}.`,
        ambiguous_number: (p) => `${p.doc === 'invoice' ? 'Faturadaki' : 'Çeki listesindeki'} 1.234 gibi sayılar belirsiz; 1.234 olarak okundu. Bu doğru değilse ondalık biçimini değiştirin.`,
        merged_numeric_cells: () => 'Sayı sütunlarında birleştirilmiş hücre var: bu toplamları elle kontrol edin.'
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
