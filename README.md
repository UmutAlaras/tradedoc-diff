# TradeDoc Diff

**Check a commercial invoice against its packing list — in your browser, without uploading anything.**

**[▶ Try it now](https://umutalaras.github.io/tradedoc-diff/)** — no sign-up, no install. Click *Try with sample documents* to see it find six mistakes.

> **New in v2.2:** Safer repeated-item totals, ambiguous-number warnings, file limits and an Excel report. See [CHANGELOG](CHANGELOG.md).

One wrong quantity or HS code between the invoice and the packing list can hold a shipment at customs, trigger a fine, or start a week of emails with the supplier. TradeDoc Diff compares the two documents line by line and tells you exactly where they disagree, before anyone else finds it.

## What it checks

| Check | Example |
|---|---|
| Items missing from one document | `D-400` is on the invoice but not on the packing list |
| Quantity and carton mismatches | Quantity is 400 on the invoice but 380 on the packing list |
| HS code mismatches | `6203.42` on the invoice, `6204.62` on the packing list |
| Weight mismatches (with a tolerance you set) | Net weight differs by more than 0.5% |
| Net weight higher than gross weight | Net 30 kg, gross 28.5 kg |
| Invoice arithmetic | 150 × 4.00 = 600, but the line says 620 |
| Declared totals | Total cartons, net and gross weights, quantity and invoice value, including summaries below the table |
| Document references | Invoice number, purchase order and AWB / B/L references |
| Unit differences | Flags different quantity or weight units for a manual check |
| Suspicious HS codes | Fewer than 6 digits |
| Totals | Line sums and declared quantity, cartons, net and gross weight, plus invoice amounts |
| Repeated items | Adds quantities, cartons, weights and amounts; flags different unit prices |

## How to use it

1. Open the [live page](https://umutalaras.github.io/tradedoc-diff/), or download this repository and open `index.html` in any modern browser (Chrome, Edge, Firefox, Safari). No installation.
2. Drop the commercial invoice and the packing list (`.pdf`, `.xlsx`, `.xls` or `.csv`) into the two boxes. You can mix them: a PDF invoice against an Excel packing list works.
3. Read the issues, check the line-by-line table, and download the Excel report if you need to send it to the supplier.

Not sure what to expect? Click **Try with sample documents**: the samples contain six deliberate mistakes.

## It adapts to your documents

- **Finds the table on its own.** Title blocks, addresses and invoice numbers above the table are skipped.
- **Understands common column names.** `Qty`, `Quantity`, `Pcs`; `N.W. (kg)`, `Net weight`; `HS Code`, `HTS`, `Tariff code`, and many more. If a column is detected wrong, fix it under *Columns detected*.
- **Matches lines sensibly.** By item number / SKU when both documents have one, otherwise by description, otherwise by line order. Repeated SKUs have additive fields combined; differing unit prices are flagged.
- **Reads common number formats.** `1,234.50`, `1.234,50`, `12,5`, `12.5 kg`, `$1,000`. If a value such as `1.234` is ambiguous, it is flagged and the decimal style can be selected.
- **Reads text PDFs.** PDFs exported from Excel, an ERP or an invoicing system are rebuilt into a table from the position of the words: columns are placed under their headings, headings and descriptions that wrap onto two lines are joined, and repeated page headers and "Page 1 of 2" lines are skipped. Issues point to the page and line.
- **Handles real spreadsheets.** Subtotal and page-total rows are skipped instead of ending the table, hidden rows are ignored, merged item cells are filled down, and a sheet picker appears for workbooks with several sheets (the invoice and the packing list can be two sheets of one file).
- **Avoids false alarms.** Units and countries written differently (`Adet` / `PCS`, `TR` / `Türkiye` / `Made in Turkey`) count as the same; freight, insurance and discount lines are noted as charges instead of missing goods.
- **Repairs HS codes that Excel damaged.** Excel turns `6109.10` into `6109.1` and `0101.21` into `101.21`; TradeDoc Diff restores them.

## Languages

The interface is available in English and Turkish, chosen from your browser's language (switch with the EN / TR buttons). Adding a language means copying one block in [`src/i18n.js`](src/i18n.js) and translating it — contributions are welcome.

## Privacy

The code has no upload path: files are read locally in your browser. There is no server or analytics. The page's Content Security Policy includes `connect-src 'none'`, which blocks the page's own connection APIs; this directive does not claim to block every possible network request made by a browser.

## Limitations

- Scanned PDFs and photos (no selectable text) cannot be read; the page says so instead of guessing. Use the Excel file or a PDF exported from your system.
- PDF tables are rebuilt from word positions. Unusual layouts (several tables side by side, rotated pages) may need the columns fixed by hand under *Columns detected*.
- Files over 25 MB, PDFs over 50 pages, and individual expanded `.xlsx` entries over 100 MB are rejected.
- This is a checking aid, not a customs declaration. Always confirm against the original documents.

## Development

No build step. `.xlsx` and `.csv` are read by our own code. The bundled [SheetJS](https://sheetjs.com) library is loaded locally when an old `.xls` file is opened or an Excel report is created; PDFs use Mozilla's [PDF.js](https://mozilla.github.io/pdf.js/) (both Apache-2.0), bundled in `vendor/` and loaded only when a PDF is opened. The comparison logic lives in [`src/core.js`](src/core.js), PDF table rebuilding in [`src/pdf.js`](src/pdf.js); both run in the browser and in Node.

```bash
npm install   # only for the PDF tests (installs PDF.js for Node)
npm test
```

`node tools/build-sample-pdfs.mjs` rebuilds the sample and test PDFs.

To serve it locally: `python -m http.server` in this folder, then open http://localhost:8000.

## Roadmap

- Bill of lading and certificate of origin checks
- Scanned PDFs (text recognition), if it can be done without slowing the page down

Ideas and bug reports are welcome in [Issues](../../issues). Sample documents with real-world layouts (with names removed) are especially useful.

## License

[MIT](LICENSE)
