// Display units (psia, degR, scfm), the conversion of old saved designs, and the
// Mission 1 layout.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../src/units.js');
const Gas = require('../src/gas.js');
const C = require('../src/components.js');
const M = require('../src/missions.js');
const { Network } = require('../src/network.js');

const near = (a, b, rel, msg) => assert.ok(Math.abs(a / b - 1) < rel, `${msg || ''} ${a} vs ${b}`);

test('one standard atmosphere is 14.696 psia and pressures round-trip', () => {
  near(U.psiaToPa(14.696), 101325, 1e-5);
  near(U.P_ATM_PSIA, 14.6959, 1e-5);
  assert.equal(U.paToPsia(U.psiaToPa(1234.5)), 1234.5);
});

test('Rankine: 459.67 offset from Fahrenheit, 1.8 times Kelvin', () => {
  near(U.rToF(519.67), 60, 1e-12);
  near(U.rToK(528), 293.333, 1e-5);
  near(U.kToR(273.15), 491.67, 1e-12);
});

test('scfm uses 14.696 psia and 60 degF, and matches the ideal-gas standard density', () => {
  for (const id of Gas.GAS_IDS) {
    const M_ = Gas.GAS_DATA[id].M; // lb/lbmol
    const ideal = 144 * 14.696 * M_ / (U.RU_US * 519.67); // lbm/ft3
    near(U.rhoStd(id) / U.LBM * U.FT3, ideal, 0.002, id);
  }
  // standard air: about 0.0764 lbm/ft3, so 100 scfm is about 0.127 lbm/s
  near(U.rhoStd('air') / U.LBM * U.FT3, 0.0763, 0.003);
  near(U.scfmToKgs(100, 'air') / U.LBM, 0.1272, 0.003);
  near(U.kgsToScfm(U.scfmToKgs(42, 'n2'), 'n2'), 42, 1e-12);
});

test('display conversion of each probe quantity', () => {
  assert.equal(U.toDisplay('p', U.PSI * 300), 300);
  assert.equal(U.toDisplay('dp', U.PSI * 5), 5);
  near(U.toDisplay('T', 300), 540, 1e-12);
  near(U.toDisplay('mdot', U.scfmToKgs(50, 'air'), 'air'), 50, 1e-12);
});

test('a design saved in bar and degC converts to psia, psi and degR once', () => {
  const d = { gas: 'air', components: [
    { id: 's', type: 'supply', params: { p: 10, T: 20 } },
    { id: 'v', type: 'vent', params: { p: 1.01325 } },
    { id: 't', type: 'tank', params: { p0: 1.01325, T0: 20, mawp: 250, V: 50 } },
    { id: 'c', type: 'check', params: { crack: 0.35, d: 4 } },
    { id: 'r', type: 'relief', params: { set: 12, d: 6 } },
    { id: 'x', type: 'cooler', params: { Tout: -20 } }
  ], pipes: [] };
  U.migrateDesign(d);
  const P = id => d.components.find(c => c.id === id).params;
  assert.equal(P('s').p, 145);
  assert.equal(P('s').T, 527.7);
  assert.equal(P('v').p, 14.696);
  assert.equal(P('t').mawp, 3625.9);
  assert.equal(P('t').V, 50, 'volume is not a pressure');
  assert.equal(P('c').crack, 5.1);
  assert.equal(P('r').set, 174);
  assert.equal(P('x').Tout, 455.7);
  assert.equal(d.units, 'us');
  const again = JSON.stringify(d);
  U.migrateDesign(d);
  assert.equal(JSON.stringify(d), again, 'converting twice changes nothing');
});

test('every pressure and temperature default is in psia, psi or degR', () => {
  const units = new Set();
  for (const type of Object.keys(C.CATALOG).concat(['pipe'])) for (const p of C.paramList(type)) if (p.unit) units.add(p.unit);
  for (const u of units) assert.ok(!/bar|°C|K\b|g\/s/.test(u), `old unit ${u}`);
  assert.ok(units.has('psia') && units.has('°R'));
  assert.equal(C.defaults('vent').p, 14.696);
});

test('Mission 1: FM-1 sits on the discharge line to atmosphere, not on a vessel', () => {
  const m = M.MISSIONS[0];
  assert.equal(m.id, 'first-flow');
  const d = M.startingDesign(m);
  const fm = d.components.find(c => c.id === 'FM-1');
  const host = d.components.find(c => c.id === fm.at.c);
  assert.equal(host.type, 'line');
  assert.ok(!d.components.some(c => c.type === 'tank'), 'no storage bottle in Mission 1');
  const tail = d.pipes.find(p => p.a.c === host.id);
  assert.equal(d.components.find(c => c.id === tail.b.c).type, 'vent');
  const o = m.objectives[0];
  assert.equal(o.probe.id, 'FM-1');
  assert.equal(o.probe.qty, 'mdot');
  assert.ok(o.min <= 50 && o.max >= 50 && /scfm/.test(o.label));
});

test('Mission 1: the reference orifice gives about 50 scfm and is choked', () => {
  const m = M.MISSIONS[0], d = M.solvedDesign(m), net = new Network(d);
  net.advance(m.duration, m.duration / 300);
  const q = M.probeSeries(net, { id: 'FM-1', qty: 'mdot' }), n = q.length - 1;
  near(q[n], 50, 0.05);
  const L = net.links[net.compLink.o1];
  assert.ok(net.history.p[L.b][n] / net.history.p[L.a][n] < 0.528, 'orifice choked');
});
