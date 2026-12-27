// Valves and regulators by Cv (ISA-75.01.01 / IEC 60534-2-1), relief valves by rated
// capacity, the ratings check, and the one-time conversion of designs saved in mm and L.
// Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Network } = require('../src/network.js');
const Flow = require('../src/flow.js');
const C = require('../src/components.js');
const Gas = require('../src/gas.js');
const U = require('../src/units.js');
const M = require('../src/missions.js');

// ISA-75.01 by hand in US units: W (lb/h) = 63.3 Cv Y sqrt(x p1 rho1), p in psia, rho in lbm/ft3.
function isaLbh(gasId, p1, p2, T, Cv, xT) {
  const g = Gas.gas(gasId), P = p1 * U.PSI, K = T / 1.8, rho = g.density(P, K) / U.LBM * U.FT3;
  const Fg = Flow.kappaEff(g, P, K) / 1.4, x = Math.min((p1 - p2) / p1, Fg * xT), Y = 1 - x / (3 * Fg * xT);
  return 63.3 * Cv * Y * Math.sqrt(x * p1 * rho);
}
function props(gasId, p, T) {
  const g = Gas.gas(gasId), K = T / 1.8, rho = g.density(p * U.PSI, K);
  return { zrt: p * U.PSI / rho, kappa: Flow.kappaEff(g, p * U.PSI, K), mu: 0 };
}

test('Cv flow matches ISA-75.01 worked by hand, unchoked and choked', () => {
  for (const [p1, p2] of [[100, 80], [100, 30], [600, 14.696]]) {
    const A = props('n2', p1, 528), B = props('n2', p2, 528);
    const W = Flow.cvFlow(p1 * U.PSI, p2 * U.PSI, A, B, 0.72) / U.LBM * 3600;   // lb/h per unit Cv
    const want = isaLbh('n2', p1, p2, 528, 1, 0.72);
    assert.ok(Math.abs(W / want - 1) < 1e-3, `${p1} -> ${p2} psia: ${W} vs ${want} lb/h`);
  }
  // past F_gamma x_T the flow no longer grows as the outlet falls: Y = 2/3
  const A = props('air', 200, 528);
  const f = p2 => Flow.cvFlow(200 * U.PSI, p2 * U.PSI, A, props('air', p2, 528), 0.72);
  assert.ok(Math.abs(f(30) / f(14.696) - 1) < 1e-9, 'choked');
  assert.ok(f(150) < f(100) && f(100) < f(50), 'unchoked flow rises with the drop');
});

test('one Cv is a 0.0307 in² nozzle (Ø 0.221 in at Cd 0.8) for air at x_T 0.72', () => {
  const eq = C.cvEquivalent(1, 0.72);
  assert.ok(Math.abs(eq.CdA - 0.03073) < 2e-4, `CdA ${eq.CdA}`);
  assert.ok(Math.abs(eq.d - 0.2212) < 1e-3, `d ${eq.d}`);
  assert.ok(Math.abs(Flow.areaToCv(Flow.cvToArea(2.5, 0.6), 0.6) - 2.5) < 1e-12);
});

test('a relief valve rated Q scfm passes exactly Q scfm of air at 110 % of set', () => {
  for (const [qr, set] of [[150, 175], [600, 192], [2000, 500]]) {
    const p1 = 1.1 * set, A = props('air', p1, 519.67);
    const W = C.reliefCdA(qr, set) * Flow.orificeFlux(p1 * U.PSI, 14.696 * U.PSI, A, A);
    // ideal gas at 60 F and the real-gas standard density differ by Z (under 0.5 % here)
    assert.ok(Math.abs(U.kgsToScfm(W, 'air') / qr - 1) < 0.005, `${qr} scfm at ${set} psia: ${U.kgsToScfm(W, 'air')}`);
    assert.ok(Math.abs(C.reliefCapacity(C.reliefCdA(qr, set), set) / qr - 1) < 1e-12);
  }
});

function rig(type, params, supplyP) {
  return { gas: 'n2', units: 'us', sizes: 'in-ft3', components: [
    { id: 's', type: 'supply', params: { p: supplyP, T: 528 } },
    { id: 'x', type, params },
    { id: 'o', type: 'orifice', params: { d: 0.25, mfg: 'sharp' } },
    { id: 'v', type: 'vent', params: { p: 14.696 } }],
    pipes: [{ id: 'p1', a: { c: 's', p: 'out' }, b: { c: 'x', p: 'in' }, params: { L: 0.3, D: 0.5 } },
      { id: 'p2', a: { c: 'x', p: 'out' }, b: { c: 'o', p: 'in' }, params: { L: 0.3, D: 0.5 } },
      { id: 'p3', a: { c: 'o', p: 'out' }, b: { c: 'v', p: 'in' }, params: { L: 0.3, D: 0.5 } }] };
}
const RATINGS = { type: 'ratings', label: 'ratings', probe: {} };

test('a regulator has no rated flow: it never fails the ratings objective, and its inputs are Cv and set only', () => {
  assert.deepEqual(C.CATALOG.regulator.params.map(p => p.key), ['set', 'Cv']);
  const net = new Network(rig('regulator', { set: 100, Cv: 1 }, 500)); net.advance(5, 0.05);
  assert.equal(net.events.filter(e => e.kind === 'overrated').length, 0);
  assert.ok(U.kgsToScfm(net.links[net.compLink.x].F, 'n2') > 40);
  assert.equal(net.links[net.compLink.x].xT, C.REG_XT);
  assert.equal(net.links[net.compLink.x].droopF, C.REG_DROOP);
  assert.ok(M.evaluate(RATINGS, net, true).pass);
});

test('a design saved with regulator x_T, droop and rated flow drops them once', () => {
  const d = { components: [{ id: 'r', type: 'regulator', params: { set: 100, Cv: 1, xT: 0.5, droop: 12, qr: 30 } }], pipes: [] };
  assert.equal(C.regulatorsToCv(d), true);
  assert.deepEqual(d.components[0].params, { set: 100, Cv: 1 });
  assert.equal(d.regulators, 'cv');
  assert.equal(C.regulatorsToCv(d), false);
});

test('a relief valve is past its capacity once its inlet stays above 110 % of set', () => {
  const run = p => { const net = new Network(rig('relief', { set: 100, orf: 'rated', qr: 300 }, p)); net.advance(3, 0.03); return net; };
  assert.equal(run(105).events.filter(e => e.kind === 'overrated').length, 0);
  const net = run(125), e = net.events.filter(x => x.kind === 'overrated');
  assert.equal(e.length, 1);
  assert.ok(/110 %/.test(M.evaluate(RATINGS, net, true).detail));
});

test('a design saved in mm and litres converts once to inches, ft³, Cv and rated capacity', () => {
  const d = { gas: 'n2', units: 'us', components: [
    { id: 'o', type: 'orifice', params: { d: 2.54, mfg: 'sharp' } },
    { id: 'va', type: 'valve', params: { d: 6, Cd: 0.8, init: 'open' } },
    { id: 'rg', type: 'regulator', params: { set: 120, d: 4, droop: 5 } },
    { id: 'rv', type: 'relief', params: { set: 130, d: 7.112 } },
    { id: 't', type: 'tank', params: { V: 100, p0: 14.696, T0: 528, mawp: 150 } }],
    pipes: [{ id: 'p', a: { c: 'o', p: 'out' }, b: { c: 'va', p: 'in' }, params: { L: 1, D: 10, eps: 45 } }] };
  assert.equal(C.toInches(d), true);
  const P = id => d.components.find(c => c.id === id).params;
  assert.equal(P('o').d, 0.1);
  assert.ok(Math.abs(P('va').Cv - 1.14) < 0.01 && P('va').d === undefined && P('va').Cd === undefined, JSON.stringify(P('va')));
  assert.ok(Math.abs(P('rg').Cv - 0.507) < 0.002, JSON.stringify(P('rg')));
  assert.ok(Math.abs(P('rv').qr - 130) < 1.5 && P('rv').d === undefined, JSON.stringify(P('rv')));
  assert.ok(Math.abs(P('t').V - 3.531) < 0.001, `V ${P('t').V}`);
  assert.ok(Math.abs(d.pipes[0].params.D - 0.3937) < 1e-4 && Math.abs(d.pipes[0].params.eps - 0.001772) < 1e-6);
  const again = JSON.stringify(d);
  assert.equal(C.toInches(d), false);
  assert.equal(JSON.stringify(d), again, 'never converted twice');
});

test('a regulator\'s rated flow follows from Cv and set: linear in Cv, and larger for a higher set', () => {
  const q1 = C.regulatorCapacity(0.5, 150, 'air'), q2 = C.regulatorCapacity(1, 150, 'air');
  assert.ok(q1 > 50 && Math.abs(q2 / q1 - 2) < 1e-9, `${q1} ${q2}`);
  assert.ok(C.regulatorCapacity(0.5, 300, 'air') > q1);
  assert.ok(C.regulatorCapacity(0.5, 150, 'he') > 0);
});
