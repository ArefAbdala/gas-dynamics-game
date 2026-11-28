// The Pages workflow copies a fixed list of paths into the site. Every local file the
// page loads, including the vendored KaTeX that app.js fetches on demand and its fonts,
// has to be inside that list, or the live site falls back to raw TeX.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

function staged() {
  const line = read('.github/workflows/pages.yml').split('\n').find(l => /cp -r .* _site\//.test(l));
  assert.ok(line, 'workflow has a cp -r ... _site/ step');
  return line.trim().replace(/^cp -r /, '').replace(/ _site\/$/, '').split(/\s+/);
}

function covered(list, file) {
  return list.some(p => file === p || file.startsWith(p.replace(/\/$/, '') + '/'));
}

test('every local file the page loads is copied into the Pages site', () => {
  const list = staged();
  const refs = new Set();
  for (const m of read('index.html').matchAll(/(?:src|href)="([^"#:]+)"/g)) refs.add(m[1]);
  const local = /KATEX_FROM = \['([^']+)'/.exec(read('src/app.js'));
  assert.ok(local, 'app.js names where its KaTeX copy lives');
  for (const f of ['katex.min.js', 'katex.min.css']) refs.add(local[1] + f);
  assert.ok(refs.has('vendor/katex/katex.min.js'), 'app.js loads the vendored KaTeX');
  for (const f of refs) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} exists`);
    assert.ok(covered(list, f), `${f} is copied into the site (workflow copies: ${list.join(' ')})`);
  }
});

test('KaTeX fonts referenced by its stylesheet ship with it', () => {
  const css = read('vendor/katex/katex.min.css');
  const fonts = [...new Set([...css.matchAll(/url\((fonts\/[^)]+\.woff2)\)/g)].map(m => m[1]))];
  assert.ok(fonts.length > 10, 'stylesheet lists its fonts');
  for (const f of fonts) assert.ok(fs.existsSync(path.join(ROOT, 'vendor/katex', f)), f);
});
