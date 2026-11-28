// "Equations & sources": every value the game fills in is explained, every equation
// renders, and the numbers put into the equations agree with the solver.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const katex = require('../vendor/katex/katex.min.js');
const R = require('../src/reference.js');
const C = require('../src/components.js');
const M = require('../src/missions.js');
const U = require('../src/units.js');
const Gas = require('../src/gas.js');
const { Network } = require('../src/network.js');

const TYPES = Object.keys(C.CATALOG).concat(['pipe']);
// Each equation must typeset, and read cleanly as plain text if KaTeX cannot load.
const render = tex => {
  katex.renderToString(tex, { throwOnError: true, displayMode: true });
  const txt = R.tex.toText(tex);
  assert.ok(txt && !/[\\{}&]|\^\{|_\{/.test(txt), `plain text of ${tex}: ${txt}`);
};
// the number just before "\ \mathrm{lbm/s}" at the end of a substituted line
const lbmsOf = sub => Number(/=([-\d.]+)(?:\\times10\^\{(-?\d+)\})?\\ \\mathrm\{lbm\/s\}/.exec(sub).slice(1, 3).map((x, i) => i ? (x ? 'e' + x : '') : x).join(''));

test('every parameter of every part says where its value comes from', () => {
  for (const type of TYPES) {
    const listed = new Set((R.DEFAULTS[type] || []).filter(d => d.key).map(d => d.key));
    for (const p of C.paramList(type)) assert.ok(listed.has(p.key), `${type}.${p.key} has no explanation`);
    for (const d of R.defaults(type)) {
      assert.ok(d.name && d.value && d.why, `${type}: ${JSON.stringify(d)}`);
      assert.ok(R.LABELS[d.check], `${type} ${d.name}: check ${d.check}`);
      for (const s of d.sources) assert.ok(s && s.text, `${type} ${d.name}: missing source`);
    }
  }
});

test('values marked as checked against a source carry that source', () => {
  for (const type of TYPES) for (const d of R.defaults(type)) {
    if (d.check === 'source' || d.check === 'book') assert.ok(d.sources.length || /textbook|code/.test(d.why), `${type} ${d.name}`);
  }
});

test('every equation renders with KaTeX, with and without live numbers', () => {
  for (const type of TYPES) for (const b of R.equations(type, {}, null, 'air')) render(b.tex);
  for (const m of M.MISSIONS) {
    const d = M.solvedDesign(m), net = new Network(d);
    net.advance(m.duration, m.duration / 300);
    const i = Math.floor(net.history.t.length * 0.7);
    for (const c of d.components) {
      if (C.isSensor(c.type)) continue;
      for (const b of R.equations(c.type, c.params, R.liveFor(net, i, 'comp', c.id), net.gas.id)) {
        render(b.tex); if (b.sub) { assert.ok(!/NaN|undefined|Infinity/.test(b.sub), `${m.id} ${c.id}: ${b.sub}`); render(b.sub); }
      }
    }
    for (const p of d.pipes) for (const b of R.equations('pipe', p.params, R.liveFor(net, i, 'pipe', p.id), net.gas.id)) {
      if (b.sub) { assert.ok(!/NaN|undefined|Infinity/.test(b.sub), `${m.id} ${p.id}`); render(b.sub); }
    }
  }
  for (const id of Gas.GAS_IDS) for (const b of R.gasInfo(id).equations) render(b.tex);
});

test('equations are written in psia, degR and scfm with g_c shown', () => {
  const all = TYPES.flatMap(t => R.equations(t, {}, null, 'air')).map(b => b.tex + ' ' + (b.note || '') + ' ' + (b.sub || '')).join(' ');
  assert.ok(/psia/.test(all) && /°R/.test(all) && /scfm/.test(all) && /g_c/.test(all));
  assert.ok(!/\bbar\b|°C|kg\/s/.test(all), 'no SI display units in the equations');
});

function steadyFirstFlow() {
  const m = M.MISSIONS.find(x => x.id === 'first-flow'), d = M.solvedDesign(m), net = new Network(d);
  net.advance(m.duration, m.duration / 300);
  return { d, net, i: net.history.t.length - 1 };
}

test('the orifice equation with live numbers gives the solver flow in steady flow', () => {
  const { d, net, i } = steadyFirstFlow();
  const o = d.components.find(c => c.id === 'o1');
  const lv = R.liveFor(net, i, 'comp', 'o1');
  const b = R.equations('orifice', o.params, lv, 'air').find(x => x.title.startsWith('Flow function'));
  const mdot = lbmsOf(b.sub) * U.LBM;
  assert.ok(Math.abs(mdot / lv.mdot - 1) < 0.01, `${mdot} vs ${lv.mdot}`);
  assert.ok(!b.lag, 'no lag note in steady flow');
  const q = R.equations('orifice', o.params, lv, 'air').find(x => x.title === 'Standard flow').sub;
  const scfm = Number(/=([\d.]+)\\ \\mathrm\{scfm\}/.exec(q)[1]);
  assert.ok(Math.abs(scfm / U.kgsToScfm(lv.mdot, 'air') - 1) < 0.002);
});

test('the pipe friction equation balances with live numbers in steady flow', () => {
  const { d, net, i } = steadyFirstFlow();
  for (const p of d.pipes) {
    const b = R.equations('pipe', p.params, R.liveFor(net, i, 'pipe', p.id), 'air').find(x => x.title.startsWith('Isothermal'));
    assert.ok(!b.lag, `${p.id}: ${b.sub}`);
  }
});

test('the B31.8 design pressure line matches the component rating, in psig and psia', () => {
  const P = Object.assign(C.defaults('pipe'), { D: 609.6 - 2 * 9.525, t: 9.525, grade: 'x60', F: '0.6' });
  const b = R.equations('pipe', P, null, 'n2').find(x => x.title.startsWith('ASME B31.8'));
  assert.ok(/=1125\\ \\mathrm\{psig\}/.test(b.sub), b.sub);
  assert.ok(/1140\\ \\mathrm\{psia\}/.test(b.sub), b.sub);
});

test('unverified helium viscosity is flagged in the gas model', () => {
  const row = R.gasInfo('he').rows.find(r => /Sutherland/.test(r.name));
  assert.ok(row.note && /could not be traced/.test(row.note));
});
