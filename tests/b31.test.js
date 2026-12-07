// B31 pipe rating and the Code Line mission.  Run: npm test
'use strict';
const U = require('../src/units.js');
// Part parameters are in psia and degR; these tests were written in bar and deg C.
const bar = x => x * 1e5 / U.PSI, degC = x => (x + 273.15) * 1.8;
const mm = x => x / 25.4; // sizes are entered in inches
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
  // OD 24.0 in., wall 0.375 in.; expected 2 (60,000)(0.375)/24 (0.6) = 1,125 psig
  const P = C.designPressure(pipe({ D: 24 - 2 * 0.375, t: 0.375, grade: 'x60', F: '0.6' }));
  assert.ok(Math.abs(P - 1125) < 1e-9, `got ${P} psig`);
});

test('design pressure scales with the design factor and is null when unrated', () => {
  const base = { D: 4.26, t: 0.12, grade: 'b' };
  const p72 = C.designPressure(pipe(Object.assign({ F: '0.72' }, base)));
  const p50 = C.designPressure(pipe(Object.assign({ F: '0.5' }, base)));
  assert.ok(Math.abs(p50 / p72 - 0.5 / 0.72) < 1e-12);
  assert.ok(Math.abs(p50 - 2 * 35000 * 0.12 / 4.5 * 0.5) < 1e-9);
  assert.equal(C.designPressure(pipe({ D: 4.26, t: 0.12 })), null);
});

test('unrated pipe cost is unchanged and a heavier wall costs more', () => {
  // lengths are in ft; costs were set per metre, so 80 m (262.47 ft) costs what it always did
  assert.equal(C.cost('pipe', pipe({ L: 80 / 0.3048, D: mm(14) })), Math.round(2 + 80 * (0.4 + 0.08 * 14)));
  const thin = C.cost('pipe', pipe({ L: 200, D: 4.26, grade: 'b', t: 0.12 }));
  const thick = C.cost('pipe', pipe({ L: 200, D: 4.26, grade: 'b', t: 0.157 }));
  assert.ok(thick > thin);
});

test('an existing pipe is free until the player changes it', () => {
  const d = M.startingDesign(line);
  const before = M.designCost(d, C);
  d.pipes.find(p => p.id === 'seg2').params.t = 0.157;
  assert.ok(M.designCost(d, C) > before + 1000);
});

test('Code Line: the station regulator left at 1145 psia overpressures the Class 3 section', () => {
  const d = M.startingDesign(line);
  d.pipes.push({ id: 'p1', a: { c: 'sreg', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 2, D: 2 } });
  const { net, res } = run(line, d);
  assert.ok(res[0].pass, 'flow should be met');
  assert.ok(res[1].pass, 'Class 1 section is fine at station pressure');
  assert.ok(!res[2].pass, 'Class 3 section must fail');
  assert.ok(net.events.some(e => e.comp === 'seg2' && e.kind === 'overpressure'));
});

test('Code Line: a low set point with no protection fails once the regulator fails open', () => {
  const d = M.startingDesign(line);
  d.components.find(c => c.id === 'sreg').params.set = 925;
  d.pipes.push({ id: 'p1', a: { c: 'sreg', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 2, D: 2 } });
  const { net, res } = run(line, d);
  assert.ok(res[0].pass, 'flow should be met');
  assert.ok(!res[2].pass, res[2].detail);
  assert.match(res[2].detail, /after the regulator failed/);
  const ev = net.events.find(e => e.comp === 'seg2');
  assert.ok(ev && ev.t >= 240, 'overpressure comes after the regulator fails');
});

test('Code Line: the reference relief valve passes with three stars', () => {
  const d = M.solvedDesign(line);
  const { res } = run(line, d);
  res.forEach((r, i) => assert.ok(r.pass, `${line.objectives[i].label}: ${r.detail}`));
  assert.equal(M.stars(line, res, M.designCost(d, C)), 3);
});

test('allowed buildup follows B31.8 para. 845.4.1', () => {
  const base = { D: 4.26, t: 0.12, grade: 'b' };
  const P50 = C.designPressure(pipe(Object.assign({ F: '0.5' }, base)));
  assert.ok(Math.abs(C.allowedBuildup(pipe(Object.assign({ F: '0.5' }, base))) - 1.1 * P50) < 1e-9);
  const P72 = C.designPressure(pipe(Object.assign({ F: '0.72' }, base)));
  assert.ok(Math.abs(C.allowedBuildup(pipe(Object.assign({ F: '0.72' }, base))) - 0.75 / 0.72 * P72) < 1e-9);
  const P80 = C.designPressure(pipe(Object.assign({ F: '0.8' }, base)));
  assert.ok(Math.abs(C.allowedBuildup(pipe(Object.assign({ F: '0.8' }, base))) - 1.04 * P80) < 1e-9);
  assert.equal(C.allowedBuildup(pipe({ D: 4.26, t: 0.12 })), null);
});

test('Code Line: relaying the Class 3 section with a heavier wall passes but costs more than par', () => {
  const d = M.solvedDesign(line, true);
  const { res } = run(line, d);
  res.forEach((r, i) => assert.ok(r.pass, `${line.objectives[i].label}: ${r.detail}`));
  assert.equal(M.stars(line, res, M.designCost(d, C)), 2);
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
  assert.ok(net.events.some(e => e.comp === 'spool' && e.kind === 'overpressure' && e.t > 780));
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
  const { res } = ptVariant(d => { part(d, 'bd').params.d = mm(4); });
  assert.ok(!res[2].pass);
});

test('a standalone Pipe part can be rated and is checked like a drawn pipe', () => {
  const design = { gas: 'n2', components: [
    { id: 'sup', type: 'supply', params: { p: bar(80), T: degC(15) } },
    { id: 'ln', type: 'line', params: { L: 50, D: 4.26, grade: 'b', t: 0.12, F: '0.5' } },
    { id: 'v', type: 'valve', params: { Cv: 3, init: 'closed', tAct: 100 } }
  ], pipes: [
    { id: 'a', a: { c: 'sup', p: 'out' }, b: { c: 'ln', p: 'in' }, params: { L: 1, D: 2 } },
    { id: 'b', a: { c: 'ln', p: 'out' }, b: { c: 'v', p: 'in' }, params: { L: 1, D: 2 } }
  ] };
  const net = new Network(design);
  net.advance(20, 0.1);
  const r = M.evaluate({ type: 'rated', probe: { id: 'ln' } }, net, true);
  assert.equal(r.status, 'fail', r.detail);
  assert.ok(net.events.some(e => e.comp === 'ln' && e.kind === 'overpressure'));
  assert.ok(C.cost('line', Object.assign(C.defaults('line'), { L: 50, D: 4.26, grade: 'b', t: 0.157 })) >
    C.cost('line', Object.assign(C.defaults('line'), { L: 50, D: 4.26, grade: 'b', t: 0.12 })));
});
