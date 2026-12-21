# TradeDoc Diff

**Check a commercial invoice against its packing list, in your browser. Every difference is marked on the documents themselves.**

**[▶ Open TradeDoc Diff](https://umutalaras.github.io/tradedoc-diff/)**: no sign-up, no install, and your files never leave your computer.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/result-dark.png">
  <img src="docs/result.png" alt="An invoice and a packing list side by side. The quantity 400 on the invoice and 380 on the packing list are circled in red on a highlighted line, with a list of six differences next to them.">
</picture>

One wrong quantity or HS code between the invoice and the packing list can hold a shipment at customs or start a week of e-mails with the supplier. TradeDoc Diff finds it before the goods leave.

## Watch it in half a minute

<a href="https://umutalaras.github.io/tradedoc-diff/docs/video-en.mp4"><img src="docs/video.jpg" width="560" alt="Play the video: the quantities 400 and 380 marked on an invoice and a packing list"></a>

With sound and subtitles: [English](https://umutalaras.github.io/tradedoc-diff/docs/video-en.mp4) (34 s) · [Türkçe](https://umutalaras.github.io/tradedoc-diff/docs/video-tr.mp4) (32 s). Voice: elevenlabs.io.

## How it works

1. **Drop** the invoice and the packing list. PDF, Excel and CSV can be mixed.
2. **See** what does not match, marked on both documents.
3. **Decide** which document is right.
4. **Send** the correction e-mail it writes for you, in English or Turkish, or download an Excel report.

![The steps: opening the sample shipment, going through the differences, choosing which document is right and getting the correction e-mail.](docs/demo.gif)

No documents at hand? Click **Open the sample shipment** on the first screen. It has six mistakes in it.

## What it checks

| | Example |
|---|---|
| **Missing items** | `D-400` is on the invoice but not on the packing list |
| **Quantities and cartons** | 400 on the invoice, 380 on the packing list |
| **HS codes** | `6203.42` against `6204.62`, or a code with fewer than 6 digits |
| **Weights** | Net or gross weight differs by more than the tolerance you set; net is heavier than gross |
| **Carton numbers** | `1-5` and `5-8` overlap, or a number is skipped |
| **Invoice arithmetic** | 150 × 4.00 = 600, but the line says 620 |
| **Totals** | The written total against the lines, and against the other document |
| **Buyer, delivery term, currency** | FOB on one document, CIF on the other |
| **References** | Invoice number, purchase order, AWB or B/L number |

When the total quantities differ, it also says which items the difference comes from.

**It does not pretend.** If something is missing in a document, the result says that the check could not be done instead of showing a green tick.

## It reads documents the way people make them

- **Finds the table on its own** and skips titles, addresses, subtotals, page headers and hidden rows.
- **Knows column headings** in English, German, Spanish, French, Chinese and Turkish. If one is matched wrongly, change it under *Settings*.
- **Matches items** by item number, or by description when there is none. "Cotton T-shirt white" and "T-shirt cotton white" are the same product; when it is not certain, it asks you.
- **Understands number formats** such as `1,234.50` and `1.234,50`, and warns when a number can be read both ways.
- **Avoids false alarms:** `Adet` and `PCS`, or `TR` and `Türkiye`, count as the same, and freight or insurance lines are not missing goods.
- **Repairs HS codes** that Excel has shortened, such as `6109.1` for `6109.10`.

## Privacy

There is no server, account or analytics, and the code has no way to upload a file. The page's Content Security Policy (`connect-src 'none'`) also blocks its scripts from opening connections.

## Limits

- Scanned PDFs and photos cannot be read, and the page says so. Use the Excel file or a PDF exported from your system.
- PDF tables are rebuilt from the position of the words. For an unusual layout, look at *Lines as read* and correct the columns under *Settings*.
- PDFs with Chinese text have not been tested. Chinese CSV files work.
- Files can be up to 25 MB and PDFs up to 50 pages.
- This is a checking aid, not a customs declaration. Always confirm against the original documents.

## Run it yourself

There is no build step. Download the repository, start any static server in the folder and open the address it shows:

```bash
python -m http.server
```

Opening `index.html` directly also works for Excel and CSV files. PDFs need the server, because browsers do not load the PDF reader from a local file.

Tests need Node.js:

```bash
npm install
npm test
```

The comparison is in [`src/core.js`](src/core.js), PDF reading in [`src/pdf.js`](src/pdf.js), and the words it knows in other languages in [`src/words.js`](src/words.js). [PDF.js](https://mozilla.github.io/pdf.js/) and [SheetJS](https://sheetjs.com) (both Apache-2.0) are included in `vendor/`.

## Planned

- **Customs declaration as a third document.** Quantity, net weight and value compared per HS code, because a declaration often groups several invoice lines into one. Also total gross weight, packages, currency, delivery term and invoice number.
- **Bill of lading and certificate of origin** after that.

None of this is in the tool yet. If you work with declarations, [tell us](https://github.com/UmutAlaras/tradedoc-diff/issues) what you check by hand and which country's form you use.

## Contributing

The most useful contribution is a real invoice and packing list with the names removed. See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in the [CHANGELOG](CHANGELOG.md).

## License

[MIT](LICENSE)
