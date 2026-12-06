// Every equation the player reads is TeX: the prose in missions, hints, suggested
// solutions, the Inspector's "Equations & sources" and field labels writes its
// equations and math symbols between $...$, and each one typesets with KaTeX.
// (Code-check warnings are checked the same way in codes.test.js.)  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkProse } = require('./prose.js');
const R = require('../src/reference.js');
const C = require('../src/components.js');
const M = require('../src/missions.js');
const S = require('../src/solutions.js');
const Gas = require('../src/gas.js');

const TYPES = Object.keys(C.CATALOG).concat(['pipe']);

test('missions: briefs, physics, hints and objectives', () => {
  for (const m of M.MISSIONS) {
    checkProse(m.id + ' brief', m.brief);
    checkProse(m.id + ' concept', m.concept);
    (m.hints || []).forEach((x, i) => checkProse(`${m.id} hint ${i + 1}`, x));
    M.objectivesFor(m, M.startingDesign(m)).forEach(o => checkProse(m.id + ' objective', o.label));
  }
});

test('suggested solutions', () => {
  for (const m of M.MISSIONS) {
    const w = S.walkthrough(m);
    if (!w) continue;
    checkProse(m.id + ' summary', w.summary);
    checkProse(m.id + ' result', w.result);
    w.steps.forEach((s, i) => { checkProse(`${m.id} step ${i + 1} title`, s.title); checkProse(`${m.id} step ${i + 1}`, s.text); });
    (w.alternatives || []).forEach(a => { checkProse(m.id + ' option', a.title); checkProse(m.id + ' option', a.text); });
    S.buildList(m).forEach(x => checkProse(m.id + ' build list', x.text));
  }
});

test('Equations & sources: notes, values, reasons and sources', () => {
  const src = (where, list) => (list || []).forEach(s => s && checkProse(where + ' source', s.text));
  for (const type of TYPES) {
    for (const d of R.defaults(type)) {
      checkProse(`${type} ${d.name}`, d.name); checkProse(`${type} ${d.name} value`, d.value); checkProse(`${type} ${d.name} why`, d.why);
      src(type, d.sources);
    }
    for (const b of R.equations(type, C.defaults(type), null, 'air')) {
      checkProse(`${type} ${b.title}`, b.title); checkProse(`${type} ${b.title} note`, b.note); checkProse(`${type} ${b.title} lag`, b.lag);
      src(type, b.src);
    }
  }
  for (const id of Gas.GAS_IDS) {
    const info = R.gasInfo(id);
    for (const x of info.rows) { checkProse(`${id} ${x.name}`, x.name); checkProse(`${id} ${x.name} value`, x.value); checkProse(`${id} ${x.name} note`, x.note); src(id, x.sources); }
    for (const b of info.equations) { checkProse(`${id} ${b.title}`, b.title); checkProse(`${id} ${b.title} note`, b.note); src(id, b.src); }
  }
});

test('Inspector field labels and part descriptions', () => {
  for (const type of TYPES) {
    for (const p of C.paramList(type)) checkProse(`${type} field`, p.label);
    if (C.CATALOG[type]) checkProse(`${type} description`, C.CATALOG[type].desc);
  }
});

test('inline math reads as plain text without KaTeX', () => {
  assert.equal(R.tex.inline('so $p_2 = 0.5\\,p_1$ here'), 'so p₂ = 0.5 p₁ here');
  assert.deepEqual(R.tex.parts('a $x$ b'), [{ text: 'a ' }, { tex: 'x' }, { text: ' b' }]);
});
