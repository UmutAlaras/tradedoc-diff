# Contributing

Thank you for helping. You do not have to write code.

## Send a document it reads wrongly

Real documents are the best help. Open an [issue](https://github.com/UmutAlaras/tradedoc-diff/issues) and attach the invoice and the packing list, or only the part that goes wrong.

**Issues are public.** First replace company names, people, addresses, bank details, prices and document numbers with made-up ones. Keep the layout, the column headings and the way numbers are written.

Tell us what you expected and what you got.

## Add words or a language

- **Column headings and labels** that it does not know go in [`src/words.js`](src/words.js). Write them in lower case and without accents, unless the note above the list says otherwise.
- **A new interface language:** copy the `tr` block in [`src/i18n.js`](src/i18n.js), translate it, and add its button next to EN and TR in [`index.html`](index.html). To offer the e-mail in that language as well, add a button next to English and Türkçe.

## Change the code

```bash
npm install   # only for the PDF tests
npm test
```

Please keep these rules:

- **Files stay on the user's computer.** No server, analytics, outside requests or fonts from the internet. Do not loosen the Content Security Policy in `index.html`.
- **No build step.** Plain HTML, CSS and JavaScript.
- **Never show a check as passed when it could not be done.** Say so instead.
- **When it is not certain, ask or warn.** Do not guess silently.
- **Every new check has a test** in `tests/`, with a case that must be found and a case that must not raise an alarm.
- Texts for the user exist in every language in `src/i18n.js`.

`npm run samples` rebuilds the sample PDFs.
