# Changelog

## Unreleased

- Warns when a document's labelled delivery term differs from the delivery term written in its total row (unless the document has a freight/insurance price breakdown).
- Bundled Barlow Semi Condensed (SIL OFL) in `vendor/fonts/` so headings look the same on every operating system without external font requests.
- Old `.xls` files now count error cells and formulas without a result, and format dates and percentages the same way as `.xlsx` files.
- Reads and compares `Country of Origin` written above or below the table (including against a single-origin column on the other document), without false alarms when several origins are listed.
- Asks whether two unmatched item numbers that differ only by O/0 or I/l/1 (with similar descriptions or the same quantity) are the same product, instead of reporting both as missing.
- Reads `PCS/CTN` / `Qty per carton` columns and warns when cartons × pieces per carton does not match the quantity (allowing a partly filled last carton and shared cartons).
- Converts weights between kg, g, t and lb before comparing them (and when checking net > gross), showing both original values when they differ.
- Warns with a *Swap* button when the invoice and packing list appear to be loaded in the wrong boxes.
- Fixed: when an item has different units on several fields (such as quantity, net weight and gross weight), each difference now names the field and keeps its own decision.
- Fixed: in a PDF where the unit wraps under the quantity ("12,000" over "meters"), the item name was cut off, so a quantity difference was not listed.
- When the page asks whether two lines are the same product, it now also shows that their quantities differ.

## 3.1.0 — 2026-12-23

**Differences it used to miss**
- Cartons and weights are compared when one document has them on the lines and the other only as a written total.
- Units in a column heading count: `Net Weight (kg)` against `Net Weight (lbs)`, `Qty (DOZ)` against `Qty (PCS)`. Different units of one item are no longer added up.
- Net weight above gross weight is also checked on the invoice and on the totals.
- New: seller, shipper, exporter, ports of loading and discharge, L/C number and contract number, when both documents have them.
- Empty units, origins, prices and amounts are reported as not checked when both documents have that column.
- The same document on both sides gets a warning instead of a clean result.

**Reading**
- `0,850` is 0.85, not 850. Also reads `1'234.50`, `(150.00)` as negative, and `50 m2` as 50.
- A product called "Total Care Cream" no longer ends the table.
- Knows headings such as `H.S. Code` and `G.T.İ.P.`, and headings on two rows.
- CSV files with a title above the table, `|` separators or inch signs. Rotated PDF pages.
- Excel cells with an error or a formula without a result are counted and shown. Dates and percentages keep their meaning.
- Fixed: false alarms on correct invoices with a subtotal, freight and insurance.

**Using it**
- The page can be printed. On a phone, *Show* goes to either document and back to the list.
- Asks before a new check deletes your decisions, and never overwrites an e-mail you have edited.
- Decisions and changes are announced to screen readers.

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
