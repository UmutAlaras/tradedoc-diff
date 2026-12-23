// Issue #10: self-hosted open-licensed heading font with Turkish support, small size, font-display: swap, strict CSP.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fontDir = path.join(root, 'vendor', 'fonts');
const latinPath = path.join(fontDir, 'barlow-semi-condensed-latin-600-normal.woff2');
const latinExtPath = path.join(fontDir, 'barlow-semi-condensed-latin-ext-600-normal.woff2');
const licensePath = path.join(fontDir, 'OFL.txt');

const latin = fs.readFileSync(latinPath);
const latinExt = fs.readFileSync(latinExtPath);
assert.equal(latin.subarray(0, 4).toString('ascii'), 'wOF2', 'latin font must be valid WOFF2');
assert.equal(latinExt.subarray(0, 4).toString('ascii'), 'wOF2', 'latin-ext font must be valid WOFF2');
assert.ok(latin.byteLength + latinExt.byteLength < 60 * 1024, `combined WOFF2 size (${latin.byteLength + latinExt.byteLength}) must be under 60 KB`);

const license = fs.readFileSync(licensePath, 'utf8');
assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/);

const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
assert.match(css, /@font-face\s*\{[^}]*Barlow Semi Condensed[^}]*font-display:\s*swap/s);
assert.match(css, /barlow-semi-condensed-latin-600-normal\.woff2/);
assert.match(css, /barlow-semi-condensed-latin-ext-600-normal\.woff2/);
assert.match(css, /--head:\s*"Barlow Semi Condensed"/);
// Turkish letters (ğ U+011F, ş U+015F, İ U+0130, ı U+0131, ç ö ü in U+0000-00FF) are covered by latin + latin-ext unicode-ranges.
assert.match(css, /U\+0100-02BA/);
assert.match(css, /U\+0000-00FF,U\+0131/);

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.match(html, /default-src 'self'; script-src 'self'; worker-src 'self' blob:; style-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; object-src 'none'/);

console.log('issue #10 tests passed');
