# Changelog

## 3.0.1 — 2026-12-23

- Fixed: when quantities or HS codes were missing from a document, or a single cell was empty, the result still said that every check was done. It now says what could not be checked, and such a line no longer gets a tick.
- Fixed: a freight or insurance line without an item number made the app match all items by description, so items with the same number could be reported as missing.
- When an item is on several lines, its HS code is read from the first line that has one.

## 3.0.0 — 2026-12-22

- **New look and flow.** The two documents are drawn side by side and every difference is marked on them. Decide which one is right, then copy a correction e-mail in English or Turkish.
- PDFs are shown as their own pages, with the marks on top. One click shows the lines that were read instead.
- Items without an item number are matched by similar descriptions. When it is not certain, the app asks whether they are the same product.
- Reads column headings in German, Spanish, French, Chinese and Turkish.
- New checks: overlapping, skipped and shared carton numbers, buyer, delivery term (Incoterms) and currency. What is missing in a document is reported as not checked.
- Explains the total quantity difference item by item.
- Fixed: the invoice number was not compared when its label stood in a cell of its own ("Invoice No.").
- Column mapping, sheet picker, weight tolerance and decimal style moved to Settings.

## 2.3.0 — 2026-12-06

- Reads documents the way real companies make them: subtotal and page-total rows no longer cut the table, hidden Excel rows are skipped, merged cells are filled for item columns, and workbooks with several sheets get a sheet picker.
- Fewer false alarms: unit and country synonyms (`Adet`/`PCS`, `TR`/`Türkiye`), freight, insurance and discount lines treated as charges, line-numbered columns of any length.
- New checks: different HS codes or origins for the same item inside one document, and zero or negative quantities, weights and prices.
- Clearer notes when a check could not be done, and a one-click PDF sample.

## 2.2.0 — 2026-12-05

- Correctly combines repeated items, flags ambiguous numbers and incomplete checks, and exports a text-safe Excel report.
- Adds file-size and PDF-page limits, keyboard access, and clearer file errors.

## 2.1.0 — 2026-12-05

- Checks declared package, weight and invoice totals, document references, number formats and item units.
- Matches line-numbered item columns by description and reports totals that cannot be checked.

## 2.0.0 — 2026-12-05

- **PDF support.** Commercial invoices and packing lists can now be dropped as PDFs. Text PDFs (exported from Excel, an ERP or an invoicing system) are rebuilt into a table from the position of the words. Two-line headings and wrapped descriptions are joined; tables over several pages, repeated page headers and page numbers are handled.
- Scanned PDFs are recognised and reported clearly instead of giving wrong results.
- Issues from PDFs point to the page and line ("page 1, line 12").
- PDF and spreadsheet can be mixed: a PDF invoice against an Excel packing list.
- Rows without any number (notes such as "Country of origin: Turkey" under a table) are no longer read as items. This removes false "missing item" alarms in spreadsheets too.
- Sample documents are also available as PDF in `samples/`.
- New look: graphite and yellow.

## 1.0.0 — 2026-12-05

First release: compare a commercial invoice with its packing list (`.xlsx`, `.xls`, `.csv`) in the browser. Missing items, quantity, carton, weight and HS code mismatches, net above gross weight, invoice arithmetic and suspicious HS codes. English and Turkish interface.
