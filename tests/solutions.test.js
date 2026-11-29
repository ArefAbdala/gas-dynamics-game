// Suggested solutions: every mission has one, its equations render, the figures it
// quotes from a test run match the solver, the reference design still earns 3 stars
// and each alternative scores what the explanation says.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const katex = require('../vendor/katex/katex.min.js');
const { Network } = require('../src/network.js');
const M = require('../src/missions.js');
const C = require('../src/components.js');
const S = require('../src/solutions.js');
const R = require('../src/reference.js');

function run(m, d) {
  const net = new Network(d);
  net.advance(m.duration, m.duration / 300);
  const res = M.objectivesFor(m, d).map(o => M.evaluate(o, net, true));
  return { net, res, stars: M.stars(m, res, M.designCost(d, C)) };
}

function stat(net, chk) {
  const v = M.probeSeries(net, chk.probe), t = net.history.t;
  assert.ok(v, `probe ${chk.probe.id} ${chk.probe.qty}`);
  if (chk.at === 'end') return v[v.length - 1];
  if (chk.at === 'max') return Math.max(...v);
  if (chk.at === 'peak') { const ex = M.probeExtremes(net, chk.probe); return Math.max(...v, ex && ex.max !== null ? ex.max : -Infinity); } // every solver step, as the limit objective reads it
  if (chk.at === 'reach') { const i = v.findIndex(x => x >= chk.value); return i < 0 ? Infinity : t[i]; }
  throw new Error('unknown check ' + chk.at);
}

for (const m of M.MISSIONS) {
  test(`"${m.title}": suggested solution is complete and its equations render`, () => {
    const w = S.walkthrough(m);
    assert.ok(w, 'has a walkthrough');
    assert.ok(w.summary && w.result && w.steps.length >= 2);
    for (const s of w.steps) {
      assert.ok(s.title && s.text, 'step has a title and text');
      assert.ok(!/NaN|undefined|Infinity/.test(s.text + (s.tex || '')), `${s.title}: no broken numbers`);
      if (s.tex) {
        katex.renderToString(s.tex, { throwOnError: true, displayMode: true });
        const txt = R.tex.toText(s.tex);
        assert.ok(txt && !/[\\{}&]/.test(txt), `${s.title} plain text: ${txt}`);
      }
    }
  });

  test(`"${m.title}": reference design earns 3 stars and matches what the explanation quotes`, () => {
    const w = S.walkthrough(m), r = run(m, M.solvedDesign(m));
    assert.equal(r.stars, 3);
    for (const c of w.checks) {
      const got = stat(r.net, c);
      assert.ok(Math.abs(got / c.approx - 1) <= c.tol, `${c.probe.id} ${c.probe.qty} ${c.at}: quoted ${c.approx}, solver ${got}`);
    }
  });

  for (const alt of (S.walkthrough(m).alternatives || [])) {
    test(`"${m.title}": alternative "${alt.title}" scores ${alt.stars} stars`, () => {
      assert.equal(run(m, S.altDesign(m, alt)).stars, alt.stars);
    });
  }
}
