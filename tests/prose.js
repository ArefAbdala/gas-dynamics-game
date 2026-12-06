// Shared check for text the player reads: any equation, relation or math symbol in it
// must be written as inline TeX between $...$, so it is typeset by KaTeX like the
// "Equations & sources" blocks (and reads as plain text if KaTeX cannot load).
'use strict';
const assert = require('node:assert/strict');
const katex = require('../vendor/katex/katex.min.js');
const R = require('../src/reference.js');

// Outside $...$ these mean an equation or a math symbol was left as plain text.
const BARE = [
  [/[=≈≤≥∝]/, 'a relation'], [/√|ṁ|∂|Σ/, 'a math symbol'], [/[α-ωΔΓΘΛΞΠΦΨΩ]/, 'a Greek symbol'],
  [/\b[A-Za-z]{1,2}_[A-Za-z0-9{(]/, 'a subscripted symbol'], [/\^/, 'a power'], [/\br\*|ψ\*/, 'r*'],
  [/<su[bp]>/, 'HTML sub/superscript']
];

function checkProse(where, str) {
  if (typeof str !== 'string' || !str) return;
  assert.ok((str.match(/\$/g) || []).length % 2 === 0, `${where}: unbalanced $ in "${str}"`);
  for (const x of R.tex.parts(str)) {
    if (x.tex !== undefined) {
      try { katex.renderToString(x.tex, { throwOnError: true, displayMode: false }); }
      catch (e) { assert.fail(`${where}: $${x.tex}$ does not typeset: ${e.message}`); }
      const txt = R.tex.toText(x.tex);
      assert.ok(txt && !/[\\{}&]/.test(txt), `${where}: plain text of $${x.tex}$ is "${txt}"`);
    } else {
      for (const [re, what] of BARE) {
        const m = re.exec(x.text);
        assert.ok(!m, `${where}: ${what} "${m && x.text.slice(Math.max(0, m.index - 30), m.index + 30)}" is not in $...$ TeX`);
      }
    }
  }
  assert.ok(!/[\\{}]/.test(R.tex.inline(str)), `${where}: plain reading "${R.tex.inline(str)}"`);
}

module.exports = { checkProse };
