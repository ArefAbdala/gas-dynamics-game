// Instruments (pressure transducers, thermocouples, flow meters) read the solver
// without changing it.  Run: npm test
'use strict';
const U = require('../src/units.js');
// Part parameters are in psia and degR; these tests were written in bar and deg C.
const bar = x => x * 1e5 / U.PSI, degC = x => (x + 273.15) * 1.8;
const test = require('node:test');
const assert = require('node:assert/strict');
const { Network } = require('../src/network.js');
const M = require('../src/missions.js');
const C = require('../src/components.js');

function rig(extra) {
  return {
    gas: 'n2', duration: 10,
    components: [
      { id: 'sup', type: 'supply', x: 0, y: 0, params: { p: bar(12), T: degC(20) } },
      { id: 'o1', type: 'orifice', x: 200, y: 0, params: { d: 3 / 25.4, mfg: 'sharp' } },
      { id: 'tk', type: 'tank', x: 400, y: 0, params: { V: 50 / 28.316846592, p0: bar(1.013), T0: degC(20), mawp: bar(20), heat: 'natural' } }
    ].concat(extra || []),
    pipes: [
      { id: 'p1', a: { c: 'sup', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 20, D: 6 / 25.4 } },
      { id: 'p2', a: { c: 'o1', p: 'out' }, b: { c: 'tk', p: 'w' }, params: { L: 1, D: 10 / 25.4 } }
    ]
  };
}
const S = (type, id, at) => ({ id, type, name: id, x: 0, y: 0, params: {}, at });

test('instruments do not change the solution', () => {
  const a = new Network(rig()), b = new Network(rig([S('pt', 'PT-1', { c: 'tk' }), S('fm', 'FM-1', { pipe: 'p1' })]));
  a.advance(10, 0.1); b.advance(10, 0.1);
  assert.deepEqual(b.history.p, a.history.p);
  assert.equal(b.nodes.length, a.nodes.length);
});

test('each instrument reads the same value as the point it is attached to', () => {
  const net = new Network(rig([
    S('pt', 'PT-1', { c: 'tk' }), S('tc', 'TC-1', { c: 'tk' }), S('fm', 'FM-1', { c: 'tk' }),
    S('pt', 'PT-2', { c: 'o1', p: 'in' }), S('pt', 'PT-3', { c: 'o1', p: 'out' }),
    S('fm', 'FM-2', { c: 'o1' }), S('fm', 'FM-3', { pipe: 'p1' }), S('fm', 'FM-4', { c: 'sup' })
  ]));
  net.advance(10, 0.1);
  assert.deepEqual(net.series('PT-1'), net.series('tk', 'p'));
  assert.deepEqual(net.series('TC-1'), net.series('tk', 'T'));
  assert.deepEqual(net.series('PT-2'), net.series('o1', 'pin'));
  assert.deepEqual(net.series('PT-3'), net.series('o1', 'pout'));
  assert.deepEqual(net.series('FM-2'), net.series('o1', 'mdot'));
  const n = net.history.t.length - 1;
  // series flow: orifice, upstream pipe, supply outflow and tank net inflow agree once steady
  for (const id of ['FM-2', 'FM-3', 'FM-4']) assert.ok(Math.abs(net.series(id)[n] / net.series('FM-1')[n] - 1) < 1e-3, id);
});

test('a transducer on a pipe reads between its end pressures (isothermal profile)', () => {
  const net = new Network(rig([S('pt', 'PT-1', { pipe: 'p1' })]));
  net.advance(10, 0.1);
  const n = net.history.t.length - 1, L = net.links[net.pipeLink.p1];
  const pa = net.history.p[L.a][n], pb = net.history.p[L.b][n], pm = net.series('PT-1')[n];
  assert.ok(pa - pb > 1e4, 'pipe has a real pressure drop');
  assert.ok(pm < pa && pm > pb && pm > 0.5 * (pa + pb), `${pa} ${pm} ${pb}`);
});

test('an instrument that is not attached, or on an invalid point, reads nothing', () => {
  const net = new Network(rig([S('pt', 'PT-1', null), S('fm', 'FM-1', { c: 'o1', p: 'in' }), S('pt', 'PT-2', { pipe: 'gone' })]));
  net.advance(1, 0.1);
  for (const id of ['PT-1', 'FM-1', 'PT-2']) assert.equal(net.series(id), null, id);
  assert.equal(C.canAttach('fm', { c: 'jx' }, { components: [{ id: 'jx', type: 'junction' }], pipes: [] }), false);
});

test('every mission objective reads a fixed, attached instrument of the right kind', () => {
  for (const m of M.MISSIONS) {
    const d = M.startingDesign(m);
    for (const o of m.objectives) {
      if (o.type === 'rated') { assert.ok(d.pipes.some(p => p.id === o.probe.id), `${m.id}: rated pipe`); continue; }
      if (o.type === 'ratings') continue; // reads the parts themselves, not an instrument
      if (o.type === 'choked') { assert.ok(d.components.some(c => c.id === o.probe.id && c.locked), `${m.id}: choked part is fixed`); continue; }
      const s = d.components.find(c => c.id === o.probe.id);
      assert.ok(s && C.isSensor(s.type) && s.locked, `${m.id}: ${o.label}`);
      assert.equal(C.CATALOG[s.type].qty, o.probe.qty, `${m.id}: ${o.label}`);
      assert.ok(C.canAttach(s.type, s.at, d), `${m.id}: ${s.id} attached`);
      assert.ok(o.label.startsWith(s.name + ' ('), `${m.id}: label names ${s.name}`);
    }
  }
});

test('a design saved before a mission changed keeps the player parts', () => {
  const m = M.MISSIONS.find(x => x.id === 'steady-feed');
  const old = { gas: 'n2', components: m.components.filter(c => !C.isSensor(c.type)).concat([{ id: 'ori1', type: 'orifice', x: 380, y: 240, params: { d: 0.15 } }]),
    pipes: [{ id: 'p1', a: { c: 'header', p: 'out' }, b: { c: 'ori1', p: 'in' }, params: {} }, { id: 'p2', a: { c: 'ori1', p: 'out' }, b: { c: 'ghost', p: 'in' }, params: {} }] };
  const d = M.mergeDesign(m, old);
  assert.ok(d.components.some(c => c.id === 'ori1'));
  assert.ok(d.components.some(c => c.id === 'PT-1') && d.components.some(c => c.id === 'FM-1'));
  assert.deepEqual(d.pipes.map(p => p.id), ['p1']);
});
