// K-bottle rack: real-gas inventory in scf, usable gas, and the moments a regulator
// goes wide open or a restriction unchokes as the rack runs down.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Network } = require('../src/network.js');
const M = require('../src/missions.js');
const C = require('../src/components.js');
const Gas = require('../src/gas.js');
const U = require('../src/units.js');
const R = require('../src/reference.js');

const K = { n: 1, Vw: 1.55, p0: 2279.7, T0: 529.67, heat: 'natural' };
const scfPerBottle = id => Gas.gas(id).density(K.p0 * U.PSI, K.T0 / 1.8) * K.Vw * U.FT3 / U.rhoStd(id) / U.FT3;
const mission = id => M.MISSIONS.find(m => m.id === id);
function run(m, d) { const net = new Network(d); net.advance(m.duration, m.duration / 300); return net; }
const events = (net, kind) => net.events.filter(e => e.kind === kind);

test('a full K bottle holds about 235 scf of nitrogen and 220 scf of helium', () => {
  const n2 = scfPerBottle('n2'), he = scfPerBottle('he');
  assert.ok(Math.abs(n2 - 235.4) < 1, `N2 ${n2}`);
  assert.ok(Math.abs(he - 219.7) < 1, `He ${he}`);
  // ideal gas would give p V Ts / (ps T): helium (Z = 1.07) holds less, nitrogen (Z = 1.00) about the same
  const ideal = K.p0 / 14.696 * K.Vw * 519.67 / K.T0;
  assert.ok(he < 0.95 * ideal && Math.abs(n2 / ideal - 1) < 0.02, `ideal ${ideal}`);
});

test('a rack starts with n bottles of gas and loses exactly what flows out', () => {
  const d = { gas: 'n2', units: 'us', sizes: 'in-ft3', components: [
    { id: 'r', type: 'rack', params: Object.assign({}, K, { n: 3 }) },
    { id: 'o', type: 'orifice', params: { d: 0.118, mfg: 'sharp' } },
    { id: 'v', type: 'vent', params: { p: 14.696 } }],
    pipes: [{ id: 'p1', a: { c: 'r', p: 'out' }, b: { c: 'o', p: 'in' }, params: { L: 0.5, D: 0.315 } },
      { id: 'p2', a: { c: 'o', p: 'out' }, b: { c: 'v', p: 'in' }, params: { L: 0.5, D: 0.315 } }] };
  const net = new Network(d);
  const r0 = net.reserve('r', 0);
  assert.ok(Math.abs(r0.m / U.rhoStd('n2') / U.FT3 - 3 * scfPerBottle('n2')) < 1, 'three bottles');
  net.advance(300, 1);
  const H = net.history, q = net.series('r', 'mdot');
  let out = 0;
  for (let i = 1; i < H.t.length; i++) out += q[i] * (H.t[i] - H.t[i - 1]);
  const r1 = net.reserve('r');
  assert.ok(Math.abs((r0.m - r1.m) / out - 1) < 0.01, `${r0.m - r1.m} vs ${out}`);
  assert.ok(r1.T < r0.T - 20, 'the rack cools as it blows down');
  // a choked orifice strands what is below p_out / r* (its outlet sits above atmosphere: the discharge pipe has losses)
  const L = net.links[net.compLink.o], last = H.t.length - 1, pOut = H.p[L.b][last], pIn = H.p[L.a][last];
  const want = pOut / 0.528 + (r1.p - pIn);
  assert.ok(Math.abs(r1.pNeed / want - 1) < 0.01 && r1.pNeed < r1.p, `need ${r1.pNeed / U.PSI} vs ${want / U.PSI}`);
  assert.ok(r1.usable > 0 && r1.usable < r1.m);
  assert.equal(r1.by, 'o');
});

test('Pressurant: two bottles run the regulator wide open near 221 s; three do not', () => {
  const m = mission('pressurant');
  const two = M.solvedDesign(m); two.components.find(c => c.id === 'btl').params.n = 2;
  const net2 = run(m, two), w = events(net2, 'wideopen');
  assert.equal(w.length, 1);
  assert.equal(w[0].comp, 'r1');
  assert.ok(w[0].t > 208 && w[0].t < 233, `wide open at ${w[0].t}`);
  assert.ok(w[0].p / U.PSI > 290 && w[0].p / U.PSI < 320, `inlet ${w[0].p / U.PSI}`);
  assert.ok(!m.objectives.map(o => M.evaluate(o, net2, true)).every(r => r.pass), 'two bottles fail');
  const net3 = run(m, M.solvedDesign(m));
  assert.equal(events(net3, 'wideopen').length, 0);
  const rv = net3.reserve('btl');
  assert.ok(rv.usable > 0 && rv.pNeed / U.PSI > 300 && rv.pNeed / U.PSI < 320, `need ${rv.pNeed / U.PSI}`);
  assert.equal(rv.by, 'r1');
});

test('Purge Cart: three bottles lose the purge and unchoke the nozzle; four hold it', () => {
  const m = mission('purge-cart');
  const three = M.solvedDesign(m); three.components.find(c => c.id === 'rack').params.n = 3;
  const net3 = run(m, three), res3 = m.objectives.map(o => M.evaluate(o, net3, true));
  const w = events(net3, 'wideopen');
  assert.ok(w.length === 1 && w[0].t > 800 && w[0].t < 900, `wide open ${w.map(e => e.t)}`);
  assert.ok(!res3[0].pass, 'purge flow leaves the band');
  const net4 = run(m, M.solvedDesign(m)), res4 = m.objectives.map(o => M.evaluate(o, net4, true));
  assert.ok(res4.every(r => r.pass), res4.map(r => r.detail).join('; '));
  assert.equal(events(net4, 'wideopen').length + events(net4, 'unchoke').length, 0);
});

test('an orifice is reported unchoked once when its back pressure catches up', () => {
  const d = { gas: 'n2', units: 'us', sizes: 'in-ft3', components: [
    { id: 'r', type: 'rack', params: Object.assign({}, K, { n: 1, p0: 200 }) },
    { id: 'o', type: 'orifice', params: { d: 0.0787, mfg: 'sharp' } },
    { id: 'v', type: 'vent', params: { p: 60 } }],
    pipes: [{ id: 'p1', a: { c: 'r', p: 'out' }, b: { c: 'o', p: 'in' }, params: { L: 0.5, D: 0.315 } },
      { id: 'p2', a: { c: 'o', p: 'out' }, b: { c: 'v', p: 'in' }, params: { L: 0.5, D: 0.315 } }] };
  const net = new Network(d);
  net.advance(900, 2);
  const u = events(net, 'unchoke');
  assert.equal(u.length, 1);
  const pin = u[0].p / U.PSI;
  assert.ok(pin > 100 && pin < 125, `unchoked with ${pin} psia upstream of a 60 psia vent`);
  const obj = { type: 'choked', label: 'x', probe: { id: 'o' }, from: 1, to: 900 };
  const r = M.evaluate(obj, net, true);
  assert.ok(!r.pass && /unchoked at/.test(r.detail), r.detail);
});

test('a fixed rack the mission has paid for counts toward the cost once you change it', () => {
  const m = mission('pressurant'), d = M.startingDesign(m), base = M.designCost(d, C);
  d.components.find(c => c.id === 'btl').params.n = 3;
  assert.equal(M.designCost(d, C), base + 25);
});

test('the rack equations show inventory, usable gas and the dropout moments with live numbers', () => {
  const m = mission('pressurant'), d = M.solvedDesign(m); d.components.find(c => c.id === 'btl').params.n = 2;
  const net = run(m, d), i = net.history.t.length - 1, lv = R.liveFor(net, i, 'comp', 'btl');
  const blocks = R.equations('rack', d.components.find(c => c.id === 'btl').params, lv, 'he');
  const fill = blocks.find(b => /at fill/.test(b.title)), use = blocks.find(b => /Usable/.test(b.title));
  assert.ok(/439\.4\\ \\mathrm\{scf\}/.test(fill.sub), fill.sub);
  assert.ok(/m_\{use\}/.test(use.sub), use.sub);
  assert.ok(blocks.some(b => /What happened/.test(b.title) && /r1 wide open/.test(b.tex)));
});

test('a rack saved in the old units and converted twice is put back', () => {
  const m = mission('purge-cart'), d = M.startingDesign(m);
  delete d.units; U.migrateDesign(d);
  assert.ok(d.components.find(c => c.id === 'rack').params.T0 > 1000);
  const r = M.restoreDesign(m, { sig: M.signature(m), design: d }, null);
  assert.deepEqual(r.components.find(c => c.id === 'rack').params, M.startingDesign(m).components.find(c => c.id === 'rack').params);
});
