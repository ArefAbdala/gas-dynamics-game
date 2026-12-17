#!/usr/bin/env node
// Stamps every local script and stylesheet link in a copy of index.html with a version,
// for example src="src/app.js?v=1754b8c". The Pages workflow runs it on the staged site
// with the commit's short hash, so after each deploy a browser asks for fresh copies of
// every file instead of mixing cached old scripts with new ones. index.html in the repo
// is never changed, so opening it locally works as before.
//   node scripts/stamp-version.js _site/index.html 1754b8c
'use strict';
const fs = require('node:fs');

// A local .js or .css path in a src or href attribute, with no scheme, query or fragment.
const LINK = /\b(src|href)="([^"?#:]+\.(?:js|css))"/g;

function stamp(html, version) {
  if (!/^[A-Za-z0-9._-]+$/.test(version || '')) throw new Error('Bad version: ' + JSON.stringify(version));
  let n = 0;
  const out = html.replace(LINK, (m, attr, file) => { n++; return attr + '="' + file + '?v=' + version + '"'; });
  return { html: out, count: n };
}

module.exports = { stamp };

if (require.main === module) {
  const [file, version] = process.argv.slice(2);
  if (!file || !version) {
    console.error('Usage: node scripts/stamp-version.js <index.html> <version>');
    process.exit(1);
  }
  try {
    const { html, count } = stamp(fs.readFileSync(file, 'utf8'), version);
    if (!count) throw new Error('No script or stylesheet links found in ' + file);
    fs.writeFileSync(file, html);
    console.log('Stamped ' + count + ' links in ' + file + ' with ?v=' + version);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
