// Off-the-shelf sizes (src/stock.js): every mission is built from, and solved with, stock parts,
// with room for ordinary tolerances.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Network } = require('../src/network.js');
const M = require('../src/missions.js');
const C = require('../src/components.js');
const Sh = require('../src/share.js');
const Rt = require('../src/retune.js');
const S = C.Stock;

// Vessels that are the thing being tested or the customer's own, not a part you pick.
const NOT_STOCK = { 'pneumatic-test': ['spool'], 'h2-fuel': ['car'] };

function offList(m, d) {
  const bad = [];
  d.components.forEach(c => {
    if (((NOT_STOCK[m.id] || []).includes(c.id))) return;
    const P = Object.assign(C.defaults(c.type), c.params);
    Object.keys(S.LISTS[c.type] || {}).forEach(k => { if (!S.find(c.type, k, P[k])) bad.push(`${c.id}.${k} = ${P[k]}`); });
    if (c.type === 'line' && !S.findPipe(P)) bad.push(`${c.id} bore ${P.D}, wall ${P.t}`);
    if (c.type === 'relief' && !S.RELIEF[P.orf]) bad.push(`${c.id} orifice ${P.orf}`);
    if (c.type === 'valve' && P.xT !== C.XT_DEF) bad.push(`${c.id}.xT = ${P.xT}`);
  });
  d.pipes.forEach(p => { const P = Object.assign(C.defaults('pipe'), p.params); if (!S.findPipe(P)) bad.push(`${p.id} bore ${P.D}, wall ${P.t}`); });
  return bad;
}
function stars(m, d) {
  const net = new Network(d);
  net.advance(m.duration, m.duration / 300);
  const res = M.objectivesFor(m, d).map(o => M.evaluate(o, net, true));
  return { stars: M.stars(m, res, M.designCost(d, C)), text: res.map(r => r.detail).join('; ') };
}

for (const m of M.MISSIONS) {
  test(`"${m.title}": every part, given or suggested, is a stock size`, () => {
    assert.deepEqual(offList(m, M.startingDesign(m)), [], 'starting diagram');
    assert.deepEqual(offList(m, M.solvedDesign(m)), [], 'suggested design');
    if (m.altSolution) assert.deepEqual(offList(m, M.solvedDesign(m, true)), [], 'second design');
  });

  // No mission may hang on an exact value: a bore 2 % off and a regulator set 1 % off still pass.
  for (const s of [-1, 1]) {
    test(`"${m.title}": still solved with bores ${s * 2} % and set pressures ${s} % off`, () => {
      const d = M.solvedDesign(m), mine = new Set(m.solution.components.map(c => c.id).concat(Object.keys(m.solution.edits || {})));
      d.components.forEach(c => {
        if (!mine.has(c.id)) return;
        if (c.type === 'orifice') c.params.d *= 1 + 0.02 * s;
        if (c.type === 'regulator') c.params.set *= 1 + 0.01 * s;
      });
      const r = stars(m, d);
      assert.equal(r.stars, 3, r.text);
    });
  }
}

test('what a new part starts with is a stock size', () => {
  C.PALETTE.concat('pipe').forEach(type => {
    const P = C.defaults(type);
    Object.keys(S.LISTS[type] || {}).forEach(k => assert.ok(S.find(type, k, P[k]), `${type}.${k} = ${P[k]}`));
    if (type === 'pipe' || type === 'line') assert.ok(S.findPipe(P));
  });
});

test('the lists hold sizes inside the inspector limits, in order, with no repeats', () => {
  Object.keys(S.LISTS).forEach(type => Object.keys(S.LISTS[type]).forEach(k => {
    const l = S.list(type, k), q = C.paramList(type).find(x => x.key === k);
    l.forEach((o, i) => {
      assert.ok(o.v >= q.min && o.v <= q.max, `${type}.${k} ${o.label}`);
      if (i) assert.ok(o.v > l[i - 1].v, `${type}.${k} ${o.label} after ${l[i - 1].label}`);
    });
  }));
  S.PIPES.forEach(p => assert.ok(Math.abs(p.D + 2 * p.t - p.OD) < 1e-9, p.label));
  assert.equal(new Set(S.PIPES.map(p => p.short)).size, S.PIPES.length);
  // check valve ports are the C_d 0.8 port with the same choked flow as the catalog Cv
  S.list('check', 'd').forEach(o => assert.ok(Math.abs(C.cvEquivalent(+/Cv ([\d.]+)/.exec(o.label)[1], C.XT_DEF).d - o.v) < 0.001, o.label));
});

test('a relief valve\'s capacity follows from its letter and set pressure', () => {
  const q = (orf, set) => C.reliefQr({ orf, set, qr: 1 });
  assert.ok(q('E', 150) / q('D', 150) > 1.78 && q('E', 150) / q('D', 150) < 1.79);
  assert.ok(q('D', 300) > 1.9 * q('D', 150));
  assert.equal(q('rated', 150), 1);
  // hand calculation: 0.8775 x 0.110 in2 at 165 psia, ideal air at 519.67 degR (C = 356)
  const w = 0.8775 * 0.110 * 165 * 356 * Math.sqrt(28.97 / 519.67);
  assert.ok(Math.abs(q('D', 150) / (w / 60 / 0.07639) - 1) < 0.02, `${q('D', 150)} scfm`);
});

const old = () => ({ units: 'us', sizes: 'in-ft3', lengths: 'ft', orifices: 'mfg', regulators: 'cv', gas: 'n2',
  components: [{ id: 'o', type: 'orifice', x: 0, y: 0, params: { d: 0.0295, mfg: 'sharp' } }, { id: 'g', type: 'regulator', x: 0, y: 0, params: { set: 120, Cv: 1.1 } },
    { id: 'rv', type: 'relief', x: 0, y: 0, params: { set: 130, qr: 130 } }, { id: 'k', type: 'check', x: 0, y: 0, params: {} }],
  pipes: [{ id: 'p', a: { c: 'o', p: 'out' }, b: { c: 'g', p: 'in' }, params: { L: 3, D: 0.4 } }] });

test('a mission design saved with typed sizes moves to the nearest stock sizes once', () => {
  const d = old();
  assert.equal(C.toStock(d, true), true);
  const P = id => d.components.find(c => c.id === id).params;
  assert.equal(P('o').d, 0.03125);
  assert.equal(P('g').Cv, 1);
  assert.equal(P('g').set, 120, 'a set pressure is a setting, not a size');
  assert.equal(P('rv').orf, 'D');
  assert.equal(S.findPipe(d.pipes[0].params).short, '1/2 in × 0.049 tube');
  const again = JSON.stringify(d);
  assert.equal(C.toStock(d, true), false);
  assert.equal(JSON.stringify(d), again);
});

test('a free build saved with typed sizes keeps them, and the older defaults it relied on', () => {
  const d = M.restoreDesign(M.SANDBOX, { sig: 'old', design: old() });
  const P = id => d.components.find(c => c.id === id).params;
  assert.equal(P('o').d, 0.0295);
  assert.equal(C.reliefQr(P('rv')), 130);
  assert.equal(P('k').d, 0.25);
  assert.deepEqual([d.pipes[0].params.D, d.pipes[0].params.eps], [0.4, 0.0018]);
});

test('a shared design with odd sizes takes stock sizes in a mission', () => {
  const m = M.MISSIONS[0], d = M.solvedDesign(m);
  d.components.find(c => c.id === 'o1').params.d = 0.226;
  d.pipes.find(p => p.id === 'p1').params.D = 0.4;
  assert.deepEqual(offList(m, Sh.adopt(m, Sh.parseHash(Sh.hashFor(m.id, d)).design)), []);
  delete d.stock; // a link made before stock sizes
  assert.deepEqual(offList(m, Sh.adopt(m, Sh.parseHash(Sh.hashFor(m.id, d)).design)), []);
});

test('a player\'s settings on a mission\'s fixed parts survive the move to stock sizes', () => {
  const m = M.MISSIONS[0], d = M.solvedDesign(m);
  delete d.stock;
  d.components.find(c => c.id === 'o1').params.d = 0.226;
  const r = M.restoreDesign(m, { sig: 'old', design: d });
  assert.equal(r.components.find(c => c.id === 'o1').params.d, 0.21875);
  assert.equal(r.moved, 1);
});

// Designs that passed before stock sizes, each just outside a target once its sizes move.
const PASSED = [
  ['steady-feed', d => { d.components.find(c => c.id === 'o1').params.d = 0.142; }],
  ['purge-cart', d => { d.components.find(c => c.id === 'noz').params.d = 0.165; d.components.find(c => c.id === 'r1').params.set = 118; }],
  ['pneumatic-test', d => { Object.assign(d.components.find(c => c.id === 'bd').params, { d: 0.8, dp: 188 }); d.components.find(c => c.id === 'reg').params.set = 189; }]
];
for (const [id, change] of PASSED) {
  test(`a saved "${id}" design that passed is retuned to stock sizes that pass`, () => {
    const m = M.MISSIONS.find(q => q.id === id), d = M.solvedDesign(m);
    delete d.stock;
    change(d);
    const moved = M.restoreDesign(m, { sig: 'old', design: d });
    assert.equal(stars(m, moved).stars, 0, 'the nearest sizes alone do not pass');
    const before = JSON.stringify(moved), job = Rt.start(m, moved, 3);
    while (!job.step());
    assert.equal(JSON.stringify(moved), before, 'the design it was given is left alone');
    assert.ok(job.design && job.changed, `${job.runs} runs`);
    assert.deepEqual(offList(m, job.design), []);
    const r = stars(m, job.design);
    assert.equal(r.stars, 3, r.text);
  });
}

test('a converted design that still passes is not changed, and one with no way to pass is left', () => {
  const m = M.MISSIONS[0], ok = Rt.start(m, M.solvedDesign(m), 3);
  while (!ok.step());
  assert.deepEqual([ok.runs, ok.changed], [1, false]);
  const none = Rt.start(m, M.startingDesign(m), 1);
  while (!none.step(5));
  assert.equal(none.design, null);
});
