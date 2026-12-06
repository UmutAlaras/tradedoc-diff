// Embeds the sample PDFs so they can be loaded when the page is opened from disk.
// Run: node tools/build-sample-pdf-js.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const here = (p) => new URL('../' + p, import.meta.url);
const samples = {
  invoice: {
    name: 'commercial-invoice.pdf',
    base64: readFileSync(here('samples/commercial-invoice.pdf')).toString('base64')
  },
  packing: {
    name: 'packing-list.pdf',
    base64: readFileSync(here('samples/packing-list.pdf')).toString('base64')
  }
};

writeFileSync(here('src/samples-pdf.js'), `// Generated from samples/*.pdf so the demo works when the page is opened from disk.\nglobalThis.TradeDocSamplePdfs = ${JSON.stringify(samples)};\n`);
console.log('Embedded sample PDFs written');
