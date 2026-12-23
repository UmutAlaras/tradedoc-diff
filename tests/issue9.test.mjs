// Issue #9: old .xls files count unreadable cells (errors and formulas without a result) and format dates & percentages like .xlsx.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const XLSX = require('../vendor/sheetjs/xlsx.full.min.js');
const X = require('../src/xlsx.js');

// 1. Must be found: error cells (#REF!) and formulas without a cached value are counted in unreadableCells,
//    while dates become YYYY-MM-DD and percentages become "15%".
{
  const ws = XLSX.utils.aoa_to_sheet([
    ['Item No', 'Date', 'Discount', 'Qty', 'Total'],
    ['A-1', 45658, 0.15, 10, 100],
    ['A-2', 45659, 0.05, 20, 200]
  ]);
  // Date format on B2, percentage format on C2.
  ws.B2.z = 'yyyy-mm-dd';
  ws.C2.z = '0%';
  // Error cell (#REF!) on D3 and formula without result on E3.
  ws.D3 = { t: 'e', v: 0x17, w: '#REF!' };
  ws.E3 = { t: 'z', f: 'C3*D3' };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Invoice');

  const rows = X.readXlsWorkbook(wb, XLSX);
  assert.equal(rows.unreadableCells, 2);
  assert.equal(rows[1][1], '2025-01-01');
  assert.equal(rows[1][2], '15%');
  assert.equal(rows[2][3], '');
  assert.equal(rows[2][4], '');

  // Round-trip through SheetJS BIFF8 (.xls) writer & reader with cellNF: true.
  const biff = XLSX.write(wb, { type: 'array', bookType: 'biff8' });
  const reread = XLSX.read(new Uint8Array(biff), { type: 'array', cellNF: true });
  const rowsRoundTrip = X.readXlsWorkbook(reread, XLSX);
  assert.ok(rowsRoundTrip.unreadableCells >= 1, 'error cell survives .xls round-trip and is counted');
  assert.equal(rowsRoundTrip[1][1], '2025-01-01');
  assert.equal(rowsRoundTrip[1][2], '15%');
}

// 2. Must not raise an alarm: clean workbook with cached formula result and normal numbers has unreadableCells === 0.
{
  const ws = XLSX.utils.aoa_to_sheet([
    ['Item No', 'Description', 'Qty', 'Amount'],
    ['A-1', 'Valve', 10, 250]
  ]);
  ws.D2 = { t: 'n', v: 250, f: 'C2*25' };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Invoice');

  const rows = X.readXlsWorkbook(wb, XLSX);
  assert.equal(rows.unreadableCells, 0);
  assert.equal(rows[1][3], 250);
}

console.log('issue #9 tests passed');
