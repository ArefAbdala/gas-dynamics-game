// Two regulators in parallel feeding one header, one leg behind a timed valve, and
// saved designs surviving a reload unchanged.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../src/units.js');
const M = require('../src/missions.js');
const { Network } = require('../src/network.js');

// supply -> tee -> [leg A: valve? -> reg A] and [leg B: valve? -> reg B] -> tee -> orifice -> vent
function parallel(setA, setB, valveOn, tAct) {
  const legs = [['a', setA], ['b', setB]];
  const comps = [{ id: 's', type: 'supply', params: { p: 300 } }, { id: 't1', type: 'junction' }, { id: 't2', type: 'junction' },
    { id: 'o', type: 'orifice', params: { d: 1 / 25.4 } }, { id: 'e', type: 'vent' }];
  const pipes = [{ id: 'p0', a: { c: 's' }, b: { c: 't1', p: 'w' } }, { id: 'p6', a: { c: 't2', p: 'e' }, b: { c: 'o', p: 'in' } },
    { id: 'p7', a: { c: 'o', p: 'out' }, b: { c: 'e' } }];
  legs.forEach(([k, set], i) => {
    const port = i ? 's' : 'n';
    comps.push({ id: 'r' + k, type: 'regulator', params: { set } });
    let from = { c: 't1', p: port };
    if (valveOn === k) {
      comps.push({ id: 'v', type: 'valve', params: { init: 'closed', tAct, stroke: 0.2 } });
      pipes.push({ id: 'pv' + k, a: from, b: { c: 'v', p: 'in' } });
      from = { c: 'v', p: 'out' };
    }
    pipes.push({ id: 'pi' + k, a: from, b: { c: 'r' + k, p: 'in' } }, { id: 'po' + k, a: { c: 'r' + k, p: 'out' }, b: { c: 't2', p: port } });
  });
  const net = new Network({ gas: 'n2', components: comps, pipes });
  net.advance(8, 0.25);
  const k = net.compNodes.t2.main, H = net.history;
  return t => H.p[k][H.t.findIndex(x => x >= t - 1e-9)] / U.PSI; // header pressure, psia
}

test('a closed valve keeps the higher-set leg out until it opens', () => {
  const p = parallel(100, 170, 'b', 3);
  for (const t of [1, 2, 2.75]) assert.ok(Math.abs(p(t) - 97) < 5, `before opening, ${t} s: ${p(t)} psia`);
  for (const t of [7, 8]) assert.ok(p(t) > 160 && p(t) <= 171, `after opening, ${t} s: ${p(t)} psia`);
});

test('the higher-set leg holds the header; opening the lower-set leg changes nothing', () => {
  const p = parallel(100, 170, 'a', 3);
  for (const t of [2, 2.75, 5, 8]) assert.ok(p(t) > 160 && p(t) <= 171, `${t} s: ${p(t)} psia`);
});

test('a saved design keeps its psia and degR values across reloads', () => {
  const m = M.SANDBOX, d = M.startingDesign(m);
  d.components.push({ id: 'reg1', type: 'regulator', params: { set: 100, Cv: 0.5, droop: 5 } },
    { id: 'sup1', type: 'supply', params: { p: 300, T: 528 } });
  let stored = JSON.parse(JSON.stringify({ sig: M.signature(m), design: d }));
  for (let i = 0; i < 3; i++) {
    const r = M.restoreDesign(m, stored, null);
    assert.equal(r.components.find(c => c.id === 'reg1').params.set, 100, `reload ${i + 1}`);
    assert.equal(r.components.find(c => c.id === 'sup1').params.T, 528, `reload ${i + 1}`);
    stored = JSON.parse(JSON.stringify({ sig: M.signature(m), design: r }));
  }
  // a design saved before designs were marked (no units field) is already in psia
  delete d.units;
  const r = M.restoreDesign(m, { sig: M.signature(m), design: JSON.parse(JSON.stringify(d)) }, null);
  assert.equal(r.components.find(c => c.id === 'reg1').params.set, 100);
  // a design from the old bar / degC store is still converted once
  const old = { design: { gas: 'n2', components: [{ id: 'reg1', type: 'regulator', params: { set: 10 } }], pipes: [] } };
  const o = M.restoreDesign(m, null, old);
  assert.equal(o.components.find(c => c.id === 'reg1').params.set, 145, 'bar(a) to psia');
  assert.equal(o.units, 'us');
});

test('a design already converted twice by the old reload bug is put back', () => {
  const m = M.SANDBOX, d = M.startingDesign(m);
  delete d.units;
  d.components.push({ id: 'r', type: 'regulator', params: { set: 170 } }, { id: 's', type: 'supply', params: { p: 300, T: 528 } },
    { id: 'v', type: 'vent', params: { p: 14.696 } }, { id: 'k', type: 'check', params: { crack: 5 } });
  U.migrateDesign(d); // what a reload did before the fix
  assert.equal(d.components[1].params.T > 1000, true);
  const r = M.restoreDesign(m, { sig: M.signature(m), design: d }, null);
  assert.deepEqual(r.components.map(c => c.params), [{ set: 170 }, { p: 300, T: 528 }, { p: 14.696 }, { crack: 5 }]);
  // a design with sane temperatures is left alone
  const again = M.restoreDesign(m, { sig: M.signature(m), design: JSON.parse(JSON.stringify(r)) }, null);
  assert.deepEqual(again.components.map(c => c.params), r.components.map(c => c.params));
});

test('a mission design hit by the reload bug gets its fixed parts back from the mission', () => {
  for (const m of M.MISSIONS) {
    const d = M.startingDesign(m);
    delete d.units;
    U.migrateDesign(d);
    const r = M.restoreDesign(m, { sig: M.signature(m), design: d }, null);
    assert.deepEqual(r.components, M.startingDesign(m).components, m.id);
  }
});
