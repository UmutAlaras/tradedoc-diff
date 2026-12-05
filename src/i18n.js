// TradeDoc Diff — interface languages. To add a language, copy the "tr" block and translate it.
(function (root) {
  'use strict';

  const LANGS = {
    en: {
      name: 'English', locale: 'en-US',
      ui: {
        title: 'TradeDoc Diff — check a commercial invoice against its packing list',
        tag: 'Check a commercial invoice against its packing list before the shipment does it for you.',
        privacy: '🔒 Runs entirely in your browser. Your files are never uploaded anywhere.',
        invoice: 'Commercial invoice', packing: 'Packing list',
        drop_hint: 'Drop an .xlsx, .xls or .csv file, or click to choose',
        sample: 'Try with sample documents', tolerance: 'Weight tolerance',
        mapping: 'Columns detected — click to check or change',
        issues: 'Issues', totals: 'Totals', lines: 'Line by line', export: 'Download report (.csv)',
        foot: 'Open source under the MIT license. Results are a helper, not a customs declaration — always check the originals.',
        source: 'Source code on GitHub',
        no_file: 'No file yet.', not_in_doc: '— not in this document —', column: 'Column',
        no_diff: '✓ No differences found', errors: (n) => `${n} error${n > 1 ? 's' : ''}`, warnings: (n) => `${n} warning${n > 1 ? 's' : ''}`,
        compared: (n) => `${n} items compared`, nothing: 'Nothing to report.', item: 'Item',
        sev_error: 'error', sev_warning: 'warning',
        not_on_invoice: 'Not on invoice', not_on_packing: 'Not on packing list',
        match_by: { sku: 'item number / SKU', description: 'description', order: 'line order (no shared item number or description column was found)' },
        match_note: (how) => `Lines are matched by ${how}. Each cell shows invoice / packing list.`,
        err_no_table: (name) => `Could not find a table with recognisable column names in "${name}". Check that the file has a header row such as "Item No, Description, Qty".`,
        err_read: (name, msg) => `Could not read "${name}": ${msg}`,
        err_empty: (names) => `No line items were found in ${names}. The table under the column headings is empty. This may be a blank template, or the items may be on another worksheet.`,
        and: 'and',
        csv_head: ['Severity', 'Type', 'Message'], csv_lines: ['Item', 'Field', 'Invoice', 'Packing list'], csv_name: 'tradedoc-diff-report.csv'
      },
      fields: null, // English field labels come from core
      messages: null // English messages come from core
    },

    tr: {
      name: 'Türkçe', locale: 'tr-TR',
      ui: {
        title: 'TradeDoc Diff — ticari faturayı çeki listesiyle karşılaştırın',
        tag: 'Ticari faturayı çeki listesiyle (packing list) karşılaştırın; hatayı gümrükten önce siz bulun.',
        privacy: '🔒 Tamamen tarayıcınızda çalışır. Dosyalarınız hiçbir yere yüklenmez.',
        invoice: 'Ticari fatura', packing: 'Çeki listesi (packing list)',
        drop_hint: '.xlsx, .xls ya da .csv dosyasını sürükleyin veya tıklayıp seçin',
        sample: 'Örnek belgelerle dene', tolerance: 'Ağırlık toleransı',
        mapping: 'Algılanan sütunlar — kontrol etmek ya da değiştirmek için tıklayın',
        issues: 'Sorunlar', totals: 'Toplamlar', lines: 'Satır satır', export: 'Raporu indir (.csv)',
        foot: 'MIT lisanslı açık kaynak. Sonuçlar yardımcıdır, gümrük beyanı değildir — her zaman asıl belgeleri kontrol edin.',
        source: 'GitHub\'da kaynak kodu',
        no_file: 'Henüz dosya yok.', not_in_doc: '— bu belgede yok —', column: 'Sütun',
        no_diff: '✓ Fark bulunamadı', errors: (n) => `${n} hata`, warnings: (n) => `${n} uyarı`,
        compared: (n) => `${n} kalem karşılaştırıldı`, nothing: 'Bildirilecek bir şey yok.', item: 'Kalem',
        sev_error: 'hata', sev_warning: 'uyarı',
        not_on_invoice: 'Faturada yok', not_on_packing: 'Çeki listesinde yok',
        match_by: { sku: 'ürün kodu / SKU', description: 'ürün açıklaması', order: 'satır sırası (ortak ürün kodu ya da açıklama sütunu bulunamadı)' },
        match_note: (how) => `Satırlar ${how} ile eşleştirildi. Her hücrede üstte fatura, altta çeki listesi değeri var.`,
        err_no_table: (name) => `"${name}" dosyasında tanınan sütun adlarına sahip bir tablo bulunamadı. Dosyada "Item No, Description, Qty" gibi bir başlık satırı olduğundan emin olun.`,
        err_read: (name, msg) => `"${name}" okunamadı: ${msg}`,
        err_empty: (names) => `${names} içinde ürün satırı bulunamadı. Sütun başlıklarının altındaki tablo boş. Bu boş bir şablon olabilir ya da ürünler başka bir sayfada olabilir.`,
        and: 've',
        csv_head: ['Önem', 'Tür', 'Mesaj'], csv_lines: ['Kalem', 'Alan', 'Fatura', 'Çeki listesi'], csv_name: 'tradedoc-diff-rapor.csv'
      },
      fields: {
        sku: 'Ürün kodu / SKU', description: 'Açıklama', hs_code: 'GTİP / HS kodu', quantity: 'Miktar', unit: 'Birim',
        cartons: 'Koli', net_weight: 'Net ağırlık', gross_weight: 'Brüt ağırlık', unit_price: 'Birim fiyat',
        amount: 'Tutar', origin: 'Menşe'
      },
      messages: {
        missing_on_invoice: (p) => `"${p.label}" çeki listesinde var (satır ${p.rows.join(', ')}) ama faturada yok.`,
        missing_on_packing: (p) => `"${p.label}" faturada var (satır ${p.rows.join(', ')}) ama çeki listesinde yok.`,
        num_mismatch: (p, f, L) => `"${p.label}": ${L[p.field].toLocaleLowerCase('tr-TR')} faturada ${f(p.a)}, çeki listesinde ${f(p.b)}.`,
        text_mismatch: (p, f, L) => `"${p.label}": ${L[p.field]} faturada "${p.a}", çeki listesinde "${p.b}".`,
        math: (p, f) => `Fatura satır ${p.row}: ${f(p.qty)} × ${f(p.price)} = ${f(p.expect)}, ama tutar ${f(p.amount)} yazıyor.`,
        net_gt_gross: (p, f) => `Çeki listesi satır ${p.row}: net ağırlık (${f(p.net)}) brüt ağırlıktan (${f(p.gross)}) büyük.`,
        hs_short: (p) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} satır ${p.row}: GTİP "${p.value}" 6 haneden kısa.`,
        hs_length: (p) => `${p.doc === 'invoice' ? 'Fatura' : 'Çeki listesi'} satır ${p.row}: GTİP "${p.value}" alışılmadık uzunlukta (${p.digits} hane).`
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
