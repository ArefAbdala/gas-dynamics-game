// B31 pipe rating and the Code Line mission.  Run: npm test
'use strict';
const U = require('../src/units.js');
// Part parameters are in psia and degR; these tests were written in bar and deg C.
const bar = x => x * 1e5 / U.PSI, degC = x => (x + 273.15) * 1.8;
const test = require('node:test');
const assert = require('node:assert/strict');
const { Network } = require('../src/network.js');
const M = require('../src/missions.js');
const C = require('../src/components.js');

const pipe = p => Object.assign(C.defaults('pipe'), p);
const line = M.MISSIONS.find(m => m.id === 'code-line');

function run(m, design) {
  const net = new Network(design);
  net.advance(m.duration, m.duration / 300);
  return { net, res: m.objectives.map(o => M.evaluate(o, net, true)) };
}

test('design pressure matches the B31.8 worked example (NPS 24, X60, 0.375 in. wall, Class 2)', () => {
  // OD 24.0 in. = 609.6 mm, wall 0.375 in. = 9.525 mm; expected 2 (60,000)(0.375)/24 (0.6) = 1,125 psig
  const P = C.designPressure(pipe({ D: 609.6 - 2 * 9.525, t: 9.525, grade: 'x60', F: '0.6' }));
  assert.ok(Math.abs(P - 1125) < 1e-9, `got ${P} psig`);
});

test('design pressure scales with the design factor and is null when unrated', () => {
  const base = { D: 108.2, t: 3.05, grade: 'b' };
  const p72 = C.designPressure(pipe(Object.assign({ F: '0.72' }, base)));
  const p50 = C.designPressure(pipe(Object.assign({ F: '0.5' }, base)));
  assert.ok(Math.abs(p50 / p72 - 0.5 / 0.72) < 1e-12);
  assert.ok(Math.abs(p50 - 2 * 35000 * 3.05 / 114.3 * 0.5) < 1e-9);
  assert.equal(C.designPressure(pipe({ D: 108.2, t: 3.05 })), null);
});

test('unrated pipe cost is unchanged and a heavier wall costs more', () => {
  assert.equal(C.cost('pipe', pipe({ L: 80, D: 14 })), Math.round(2 + 80 * (0.4 + 0.08 * 14)));
  const thin = C.cost('pipe', pipe({ L: 200, D: 108.2, grade: 'b', t: 3.05 }));
  const thick = C.cost('pipe', pipe({ L: 200, D: 108.2, grade: 'b', t: 4 }));
  assert.ok(thick > thin);
});

test('an existing pipe is free until the player changes it', () => {
  const d = M.startingDesign(line);
  const before = M.designCost(d, C);
  d.pipes.find(p => p.id === 'seg2').params.t = 4;
  assert.ok(M.designCost(d, C) > before + 1000);
});

test('Code Line: a straight connection overpressures the Class 3 section', () => {
  const d = M.startingDesign(line);
  d.pipes.push({ id: 'p1', a: { c: 'cs', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 5, D: 50 } });
  const { net, res } = run(line, d);
  assert.ok(res[0].pass, 'flow should be met');
  assert.ok(res[1].pass, 'Class 1 section is fine at station pressure');
  assert.ok(!res[2].pass, 'Class 3 section must fail');
  assert.ok(net.events.some(e => e.comp === 'seg2' && e.kind === 'overpressure'));
});

test('Code Line: a fixed orifice fails once the customer shuts in', () => {
  const d = M.startingDesign(line);
  d.components.push({ id: 'o1', type: 'orifice', x: 210, y: 240, params: { d: 17, Cd: 0.62 } });
  d.pipes.push({ id: 'p1', a: { c: 'cs', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 2, D: 50 } },
    { id: 'p2', a: { c: 'o1', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 2, D: 50 } });
  const { net, res } = run(line, d);
  assert.ok(!res[2].pass, 'line packs to station pressure with no flow');
  const ev = net.events.find(e => e.comp === 'seg2');
  assert.ok(ev && ev.t > 200, 'overpressure comes after the customer valve shuts');
});

test('Code Line: relaying the Class 3 section with a heavier wall passes within budget but costs more than the regulator', () => {
  const d = M.solvedDesign(line, true);
  const { res } = run(line, d);
  res.forEach((r, i) => assert.ok(r.pass, `${line.objectives[i].label}: ${r.detail}`));
  const cost = M.designCost(d, C);
  assert.equal(M.stars(line, res, cost), M.MAX_STARS);
  assert.ok(cost > M.designCost(M.solvedDesign(line), C), 'relay costs more than the reference design');
});

const ptest = M.MISSIONS.find(m => m.id === 'pneumatic-test');
function ptVariant(mod) {
  const d = M.solvedDesign(ptest);
  mod(d);
  return run(ptest, d);
}
const dropDisc = d => {
  d.components = d.components.filter(c => c.id !== 'bd' && c.id !== 'v1');
  d.pipes = d.pipes.filter(p => p.id !== 'p1' && p.id !== 'p2');
};
const part = (d, id) => d.components.find(c => c.id === id);

test('Pneumatic Test: without a burst disc the failed regulator overpressures the spool', () => {
  const { net, res } = ptVariant(dropDisc);
  assert.ok(res[0].pass && res[1].pass, 'the fill and hold are fine');
  assert.ok(!res[2].pass, 'the 1.33 limit must fail');
  assert.ok(net.events.some(e => e.comp === 'spool' && e.kind === 'overpressure' && e.t > 240));
});

test('Pneumatic Test: setting the regulator to the gauge value misses the 1.1 floor', () => {
  const { res } = ptVariant(d => { part(d, 'reg').params.set = 174; }); // 174 psig typed as psia
  assert.ok(!res[0].pass && !res[1].pass);
});

test('Pneumatic Test: a disc rated below the hold pressure ruptures during the test', () => {
  const { net, res } = ptVariant(d => { part(d, 'bd').params.dp = 165; });
  assert.ok(!res[1].pass);
  assert.ok(net.events.find(e => e.comp === 'bd').t < 120);
});

test('Pneumatic Test: an undersized disc cannot keep up with the failed regulator', () => {
  const { res } = ptVariant(d => { part(d, 'bd').params.d = 4; });
  assert.ok(!res[2].pass);
});

test('a standalone Pipe part can be rated and is checked like a drawn pipe', () => {
  const design = { gas: 'n2', components: [
    { id: 'sup', type: 'supply', params: { p: bar(80), T: degC(15) } },
    { id: 'ln', type: 'line', params: { L: 50, D: 108.2, grade: 'b', t: 3.05, F: '0.5' } },
    { id: 'v', type: 'valve', params: { d: 10, init: 'closed', tAct: 100 } }
  ], pipes: [
    { id: 'a', a: { c: 'sup', p: 'out' }, b: { c: 'ln', p: 'in' }, params: { L: 1, D: 50 } },
    { id: 'b', a: { c: 'ln', p: 'out' }, b: { c: 'v', p: 'in' }, params: { L: 1, D: 50 } }
  ] };
  const net = new Network(design);
  net.advance(20, 0.1);
  const r = M.evaluate({ type: 'rated', probe: { id: 'ln' } }, net, true);
  assert.equal(r.status, 'fail', r.detail);
  assert.ok(net.events.some(e => e.comp === 'ln' && e.kind === 'overpressure'));
  assert.ok(C.cost('line', Object.assign(C.defaults('line'), { L: 50, D: 108.2, grade: 'b', t: 4 })) >
    C.cost('line', Object.assign(C.defaults('line'), { L: 50, D: 108.2, grade: 'b', t: 3.05 })));
});
