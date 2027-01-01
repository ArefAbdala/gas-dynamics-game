// ASME B31 code checks (src/codes.js): for each rule a design that breaks it gets a
// warning naming the code and paragraph, logged when it happened, and fails the mission;
// a compliant design passes. The free build warns but has nothing to fail.  Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const katex = require('../vendor/katex/katex.min.js');
const { Network } = require('../src/network.js');
const M = require('../src/missions.js');
const C = require('../src/components.js');
const R = require('../src/reference.js');
const Codes = require('../src/codes.js');
const { checkProse } = require('./prose.js');

const mission = id => M.MISSIONS.find(m => m.id === id);
const line = mission('code-line'), ptest = mission('pneumatic-test'), haul = mission('long-haul'), stest = mission('strength-test');

function run(m, d, dur) {
  const net = new Network(d);
  const T = dur || m.duration;
  net.advance(T, T / 300);
  const objs = M.objectivesFor(m, d);
  const res = objs.map(o => M.evaluate(o, net, true));
  return { net, res, objs, vs: Codes.violations(net), stars: M.stars(m, res, M.designCost(d, C)) };
}
const codeResult = r => r.res[r.objs.findIndex(o => o.type === 'code')];
const rulesOf = r => r.vs.map(v => v.rule);

// Every warning names the code and paragraph, says by how much, explains the rule
// without links, and its equation typesets and reads as plain text.
function wellFormed(v) {
  assert.ok(/^ASME B31\.\d$/.test(v.code), v.code);
  assert.ok(v.para && v.title && v.name, 'para, title and part name');
  assert.ok(v.over > 0 && isFinite(v.peak) && isFinite(v.limit), `by how much: ${v.over}`);
  assert.ok(/ at [\d.]+ s\.$/.test(v.what), `when it happened: ${v.what}`);
  assert.ok(!/https?:|www\.|<a /.test(v.what + v.explain), 'no links');
  assert.ok(!/NaN|undefined|Infinity/.test(v.what + v.explain + v.tex), 'no broken numbers');
  katex.renderToString(v.tex, { throwOnError: true, displayMode: true });
  const txt = R.tex.toText(v.tex);
  assert.ok(txt && !/[\\{}&]/.test(txt), `plain text: ${txt}`);
  checkProse(v.rule + ' what', v.what); // any equation in the text is TeX
  checkProse(v.rule + ' explain', v.explain);
}

test('the rules cite only the paragraphs the B31 study guide gives', () => {
  // B31.8 study page: para. 841.1.1 (design formula), Table 841.1.8-1 (T is 1.000 at 250 degF and below).
  // B31.3 study page: para. 345.5.4 (pneumatic leak test 1.1 to 1.33 x design pressure).
  // B31.8 para. 845.4.1 (allowed pressure buildup when pressure control fails).
  // B31.3 para. 345.5.2 (relief device set on a pneumatic test).
  // B31.8 Table 841.3.2-1 (strength test by location class: 1.25 x MOP to 1.25 x design pressure with air).
  const cited = Object.values(Codes.RULES).map(r => r.code + ' ' + r.para);
  assert.deepEqual([...new Set(cited)].sort(), ['ASME B31.3 para. 345.5.2', 'ASME B31.3 para. 345.5.4', 'ASME B31.8 Table 841.1.8-1', 'ASME B31.8 Table 841.3.2-1', 'ASME B31.8 para. 841.1.1', 'ASME B31.8 para. 845.4.1']);
});

/* ---------- B31.8 para. 841.1.1: design pressure ---------- */

test('B31.8 841.1.1: the station regulator left at its 1145 psia set breaks the Class 3 design pressure and fails', () => {
  const d = M.startingDesign(line);
  d.pipes.push({ id: 'p1', a: { c: 'sreg', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 2, D: 2 } });
  const r = run(line, d);
  assert.deepEqual(rulesOf(r), ['b31.8-design', 'b31.8-buildup'], 'over MAOP in normal running, then over the buildup limit once the regulator fails');
  r.vs.forEach(wellFormed);
  const v = r.vs[0];
  wellFormed(v);
  assert.equal(v.comp, 'seg2');
  assert.match(v.name, /Estate boundary to Customer valve/);
  // logged the step it happened: the pressure was below the rating just before, above just after
  const L = r.net.links[r.net.pipeLink.seg2], H = r.net.history;
  const gauge = i => (Math.max(H.p[L.a][i], H.p[L.b][i]) - r.net.pamb) / 6894.757293168361;
  const before = H.t.findIndex(t => t >= v.t) - 1;
  assert.ok(gauge(before) <= v.limit + 1e-6, 'below the rating before');
  assert.ok(Math.abs(v.limit - C.designPressure(Object.assign(C.defaults('pipe'), d.pipes.find(p => p.id === 'seg2').params))) < 1e-9);
  assert.ok(Math.abs(v.over - (v.peak - v.limit)) < 1e-9 && v.peak > 1100, `peak ${v.peak} psig`);
  assert.equal(codeResult(r).status, 'fail');
  assert.equal(r.stars, 0);
});

test('B31.8 841.1.1: the Code Line reference design (lock-up plus relief) has no violation', () => {
  const r = run(line, M.solvedDesign(line));
  assert.deepEqual(r.vs, []);
  assert.equal(codeResult(r).status, 'pass');
  assert.equal(r.stars, 3);
});

/* ---------- B31.8 para. 845.4.1: allowed buildup after a regulator failure ---------- */

const lowSetNoRelief = () => {
  const d = M.startingDesign(line);
  d.components.find(c => c.id === 'sreg').params.set = 925;
  d.pipes.push({ id: 'p1', a: { c: 'sreg', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 2, D: 2 } });
  return d;
};

test('B31.8 845.4.1: a low set point with no relief passes until the regulator fails open, then breaks the allowed buildup', () => {
  const d = lowSetNoRelief();
  const r = run(line, d);
  assert.deepEqual(rulesOf(r), ['b31.8-buildup']);
  const v = r.vs[0];
  wellFormed(v);
  assert.equal(v.comp, 'seg2');
  assert.ok(v.t >= 240, `after the failure, at ${v.t} s`);
  const seg2 = Object.assign(C.defaults('pipe'), d.pipes.find(p => p.id === 'seg2').params);
  assert.ok(Math.abs(v.limit - C.allowedBuildup(seg2)) < 1e-9);
  assert.ok(v.limit > C.designPressure(seg2), 'the buildup limit is above MAOP');
  assert.match(v.explain, /845\.1/);
  assert.equal(codeResult(r).status, 'fail');
});

test('B31.8 845.4.1: a relief valve or a monitor regulator keeps the buildup inside the limit', () => {
  const relief = run(line, M.solvedDesign(line));
  assert.deepEqual(relief.vs, []);
  const d = lowSetNoRelief();
  d.pipes = d.pipes.filter(p => p.id !== 'p1');
  d.components.push({ id: 'mon', type: 'regulator', x: 265, y: 240, params: { set: 945, Cv: 58.5 } });
  d.pipes.push({ id: 'p1', a: { c: 'sreg', p: 'out' }, b: { c: 'mon', p: 'in' }, params: { L: 1, D: 2 } },
    { id: 'p2', a: { c: 'mon', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 1, D: 2 } });
  const mon = run(line, d);
  assert.deepEqual(mon.vs, []);
  mon.res.forEach((r, i) => assert.ok(r.pass, `${mon.objs[i].label}: ${r.detail}`));
});

test('B31.8 841.1.1: rating a pipe in a mission that is not a B31 mission brings the check in', () => {
  const d = M.solvedDesign(haul);
  assert.ok(!M.objectivesFor(haul, d).some(o => o.type === 'code'), 'unrated: no code objective');
  // Long Haul's 130 psia compressor line as 6 in. API 5L Grade B with a 0.02 in. wall in
  // Class 4 is good for only about 93 psig, so 115 psig at the compressor end breaks it
  const thin = d.pipes.find(p => p.id === 'line');
  Object.assign(thin.params, { D: 6, grade: 'b', t: 0.02, F: '0.4' });
  assert.ok(C.designPressure(Object.assign(C.defaults('pipe'), thin.params)) < 115);
  const r = run(haul, d);
  assert.deepEqual(rulesOf(r), ['b31.8-design']);
  assert.equal(codeResult(r).status, 'fail');
  assert.equal(r.stars, 0);
  // a wall that carries it passes, with the code objective still listed
  thin.params.t = 0.08;
  const ok = run(haul, d);
  assert.deepEqual(ok.vs, []);
  assert.equal(codeResult(ok).status, 'pass');
});

/* ---------- B31.8 Table 841.1.8-1: temperature ---------- */

function hotLine(T, extra) {
  const d = { gas: 'n2', components: [
    { id: 's', type: 'supply', name: 'Hot supply', params: { p: 300, T } },
    { id: 'o', type: 'orifice', params: { d: 0.12, mfg: 'sharp' } },
    { id: 'v', type: 'vent', params: { p: 14.696 } }
  ], pipes: [
    { id: 'a', a: { c: 's', p: 'out' }, b: { c: 'o', p: 'in' }, params: { L: 5, D: 0.8, grade: 'b', t: 0.12, F: '0.72' } },
    { id: 'b', a: { c: 'o', p: 'out' }, b: { c: 'v', p: 'in' }, params: { L: 1, D: 0.8 } }
  ] };
  if (extra) extra(d);
  return d;
}
const SANDBOX = M.SANDBOX;

test('B31.8 Table 841.1.8-1: the T factor is 1 at 250 °F, 0.867 at 450 °F, interpolated, and none past the table', () => {
  assert.equal(C.tempFactor(70), 1);
  assert.equal(C.tempFactor(250), 1);
  assert.ok(Math.abs(C.tempFactor(300) - 0.967) < 1e-12);
  assert.ok(Math.abs(C.tempFactor(375) - (0.933 + 0.9) / 2) < 1e-12);
  assert.ok(Math.abs(C.tempFactor(450) - 0.867) < 1e-12);
  assert.equal(C.tempFactor(451), null);
  const base = Object.assign(C.defaults('pipe'), { D: 4.26, t: 0.12, grade: 'b', F: '0.5' });
  assert.ok(Math.abs(C.designPressure(base, 0.9) - 0.9 * C.designPressure(base)) < 1e-9);
});

test('B31.8 Table 841.1.8-1: gas between 250 and 450 °F derates a rated pipe instead of breaking a rule', () => {
  const hot = run(SANDBOX, hotLine(760), 5); // 300.3 °F
  assert.deepEqual(hot.vs, []);
  const L = hot.net.links[hot.net.pipeLink.a];
  assert.ok(Math.abs(L.Tfac - C.tempFactor(760 - 459.67)) < 1e-12);
  const P = Object.assign(C.defaults('pipe'), hotLine(760).pipes[0].params);
  assert.ok(Math.abs(L.pDesign / 6894.757293168361 - C.designPressure(P, L.Tfac)) < 1e-6);
  const cool = run(SANDBOX, hotLine(709.67), 5).net;
  assert.equal(cool.links[cool.pipeLink.a].Tfac, 1);
});

test('B31.8 Table 841.1.8-1: gas above 450 °F in a rated pipe is a violation; at 450 °F it is not', () => {
  const hot = run(SANDBOX, hotLine(950), 5);
  assert.deepEqual(rulesOf(hot), ['b31.8-temp']);
  wellFormed(hot.vs[0]);
  assert.equal(hot.vs[0].source, 's');
  assert.ok(Math.abs(hot.vs[0].over - (950 - 909.67)) < 1e-9);
  assert.match(hot.vs[0].what, /Hot supply at 950 °R/);
  assert.deepEqual(run(SANDBOX, hotLine(909.67), 5).vs, []);
});

test('B31.8 841.1.1 with Table 841.1.8-1: a pipe that holds the pressure at 250 °F breaks its derated rating at 400 °F', () => {
  const line = T => hotLine(T, d => {
    d.components[0].params.p = 1150; // 1135 psig against 1200 psig at T = 1 and 1080 psig at T = 0.900
    d.pipes[0].params.t = 0.02;
  });
  assert.deepEqual(run(SANDBOX, line(709.67), 5).vs, []);
  const r = run(SANDBOX, line(859.67), 5); // 400 °F
  assert.deepEqual(rulesOf(r), ['b31.8-design']);
  wellFormed(r.vs[0]);
  assert.ok(Math.abs(r.vs[0].limit - 0.9 * C.designPressure(Object.assign(C.defaults('pipe'), line(859.67).pipes[0].params))) < 1e-6);
  assert.match(r.vs[0].explain, /\$T=0\.9/);
  assert.match(r.vs[0].tex, /\\times0\.9/);
});

test('B31.8 Table 841.1.8-1: a heat exchanger between the hot supply and the rated pipe clears it; a hot one does not', () => {
  const withHx = Tout => hotLine(950, d => {
    d.components.push({ id: 'hx', type: 'cooler', params: { Tout, d: 0.8 } });
    d.pipes[0] = { id: 'h1', a: { c: 's', p: 'out' }, b: { c: 'hx', p: 'in' }, params: { L: 1, D: 0.8 } };
    d.pipes.push({ id: 'a', a: { c: 'hx', p: 'out' }, b: { c: 'o', p: 'in' }, params: { L: 5, D: 0.8, grade: 'b', t: 0.12, F: '0.72' } });
  });
  const cool = run(SANDBOX, withHx(600), 5);
  assert.deepEqual(cool.vs, []);
  assert.equal(cool.net.links[cool.net.pipeLink.a].Tfac, 1);
  const r = run(SANDBOX, withHx(940), 5);
  assert.deepEqual(rulesOf(r), ['b31.8-temp']);
  assert.equal(r.vs[0].source, 'hx');
});

test('B31.8 Table 841.1.8-1: only logged once gas flows; a closed valve keeps a rated pipe clear until it opens', () => {
  const d = hotLine(950, d => {
    d.components.push({ id: 'vv', type: 'valve', params: { Cv: 10, init: 'closed', tAct: 3, stroke: 0.2 } });
    d.pipes[0] = { id: 'h1', a: { c: 's', p: 'out' }, b: { c: 'vv', p: 'in' }, params: { L: 1, D: 0.8 } };
    d.pipes.push({ id: 'a', a: { c: 'vv', p: 'out' }, b: { c: 'o', p: 'in' }, params: { L: 5, D: 0.8, grade: 'b', t: 0.12, F: '0.72' } });
  });
  const r = run(SANDBOX, d, 6);
  assert.deepEqual(rulesOf(r), ['b31.8-temp']);
  assert.ok(r.vs[0].t >= 3, `logged at ${r.vs[0].t} s, when the valve opens`);
});

/* ---------- B31.3 para. 345.5.4: pneumatic leak test window ---------- */

const dropDisc = d => {
  d.components = d.components.filter(c => c.id !== 'bd' && c.id !== 'v1');
  d.pipes = d.pipes.filter(p => p.id !== 'p1' && p.id !== 'p2');
};

test('B31.3 345.5.4: without overpressure protection the failed regulator takes the test above 1.33 × design', () => {
  const d = M.solvedDesign(ptest);
  dropDisc(d);
  const r = run(ptest, d);
  assert.deepEqual(rulesOf(r), ['b31.3-test-max']);
  const v = r.vs[0];
  wellFormed(v);
  assert.ok(v.t > 780, `logged at ${v.t} s, after the regulator fails`);
  assert.ok(Math.abs(v.limit - 199.5) < 1e-9, 'upper limit 1.33 × 150 psig');
  assert.match(v.what, /199\.5 psig upper limit/);
  assert.equal(codeResult(r).status, 'fail');
  assert.equal(r.stars, 0);
});

test('B31.3 345.5.4: a test held below 1.1 × design is a violation logged when the hold starts', () => {
  const r = run(ptest, M.startingDesign(ptest)); // regulator at 115 psia: about 100 psig
  assert.ok(rulesOf(r).includes('b31.3-test-min'));
  const v = r.vs.find(x => x.rule === 'b31.3-test-min');
  wellFormed(v);
  assert.ok(Math.abs(v.t - 120) < 0.5, `logged at ${v.t} s`);
  assert.ok(Math.abs(v.limit - 165) < 1e-9 && v.peak < 110, `fell to ${v.peak} psig against 165`);
  assert.match(v.what, /short/);
});

test('B31.3 345.5.4: the Pneumatic Test reference design stays inside the window', () => {
  const r = run(ptest, M.solvedDesign(ptest));
  assert.deepEqual(r.vs, []);
  assert.equal(codeResult(r).status, 'pass');
  assert.equal(r.stars, 3);
});

test('B31.3 345.2.2(a): the Pneumatic Test holds for at least 10 minutes before the regulator fails', () => {
  const band = ptest.objectives.find(o => o.type === 'band');
  assert.ok(band.to - band.from >= 600, `hold ${band.to - band.from} s`);
  assert.equal(ptest.test.from, band.from);
  assert.equal(ptest.test.to, band.to);
  const reg = ptest.components.find(c => c.id === 'reg');
  assert.ok(reg.params.failOpenAt > band.to, 'the regulator fails after the hold');
  assert.ok(ptest.duration > reg.params.failOpenAt + 60, 'time to see the disc work');
});

/* ---------- B31.3 para. 345.5.2: relief device set on a pneumatic test ---------- */

test('B31.3 345.5.2: a burst disc rated above the test pressure plus 10 % is a violation logged when the hold ends', () => {
  const d = M.solvedDesign(ptest);
  d.components.find(c => c.id === 'bd').params.dp = 195; // still under 199.5, but over 174.3 + 17.4
  const r = run(ptest, d);
  assert.deepEqual(rulesOf(r), ['b31.3-relief-set']);
  const v = r.vs[0];
  wellFormed(v);
  assert.equal(v.comp, 'bd');
  assert.ok(Math.abs(v.t - 720) < 0.5, `logged at ${v.t} s`);
  const tp = r.net.codeTest.tp / 6894.757293168361;
  assert.ok(Math.abs(v.limit - (tp + Math.min(50, 0.1 * tp))) < 1e-9, `limit ${v.limit} for TP ${tp}`);
  assert.ok(Math.abs(v.peak - 195) < 1e-9);
  assert.match(v.what, /195 psid/);
  assert.equal(codeResult(r).status, 'fail');
  assert.ok(r.res.filter(x => x !== codeResult(r)).every(x => x.pass), 'the other objectives still pass');
  assert.equal(r.stars, 0);
});

test('B31.3 345.5.2: the margin is 50 psi once 10 % of the test pressure is more than 50 psi', () => {
  const sys = { gas: 'n2', test: { c: 'tk', code: 'B31.3', design: 600, lo: 1.1, hi: 1.33, from: 5, to: 10 },
    components: [{ id: 'src', type: 'supply', params: { p: 3000, T: 528 } },
      { id: 'rg', type: 'regulator', params: { set: 700, Cv: 0.5, droop: 5 } },
      { id: 'tk', type: 'tank', params: { V: 1, p0: 690, T0: 528 } },
      { id: 'rv', type: 'relief', params: { set: 760, orf: 'rated', qr: 500 } }, { id: 'vt', type: 'vent', params: { p: 14.696 } }],
    pipes: [{ id: 'a', a: { c: 'src', p: 'out' }, b: { c: 'rg', p: 'in' }, params: { L: 1, D: 0.5 } },
      { id: 'b', a: { c: 'rg', p: 'out' }, b: { c: 'tk', p: 'w' }, params: { L: 1, D: 0.5 } },
      { id: 'c', a: { c: 'tk', p: 'n' }, b: { c: 'rv', p: 'in' }, params: { L: 1, D: 1 } },
      { id: 'd', a: { c: 'rv', p: 'out' }, b: { c: 'vt', p: 'in' }, params: { L: 1, D: 1 } }] };
  const net = new Network(sys);
  net.advance(12, 0.1);
  const tp = net.codeTest.tp / 6894.757293168361;
  assert.ok(tp > 600, `TP ${tp} psig`);
  assert.ok(Math.abs(net.codeTest.reliefMax / 6894.757293168361 - (tp + 50)) < 1e-6);
  const vs = Codes.violations(net).filter(v => v.rule === 'b31.3-relief-set');
  assert.equal(vs.length, 1);
  wellFormed(vs[0]);
  assert.match(vs[0].what, /psia/);
});

test('B31.3 345.5.2: a relief on the regulator inlet does not protect the spool and is not checked', () => {
  const d = M.solvedDesign(ptest);
  d.components.push({ id: 'hp', type: 'relief', x: 190, y: 100, params: { set: 3200, orf: 'rated', qr: 600 } }, { id: 'v2', type: 'vent', x: 190, y: 40, params: { p: 14.696 } });
  d.pipes = d.pipes.filter(p => p.id !== 't1');
  d.components.push({ id: 'j1', type: 'junction', x: 190, y: 240, params: {} });
  d.pipes.push({ id: 't1', a: { c: 'cart', p: 'out' }, b: { c: 'j1', p: 'w' }, locked: true, params: { L: 1, D: 0.25 } },
    { id: 't1b', a: { c: 'j1', p: 'e' }, b: { c: 'reg', p: 'in' }, params: { L: 1, D: 0.25 } },
    { id: 'h1', a: { c: 'j1', p: 'n' }, b: { c: 'hp', p: 'in' }, params: { L: 0.5, D: 0.5 } },
    { id: 'h2', a: { c: 'hp', p: 'out' }, b: { c: 'v2', p: 'in' }, params: { L: 0.5, D: 0.5 } });
  const r = run(ptest, d);
  assert.deepEqual(r.net.codeTest.devices.map(x => x.id), ['bd']);
  assert.deepEqual(rulesOf(r), []);
});

/* ---------- where the checks apply ---------- */

/* ---------- B31.8 Table 841.3.2-1: strength test ---------- */

const setReg = (d, params) => Object.assign(d.components.find(c => c.id === 'reg').params, params);

test('B31.8 Table 841.3.2-1: the Strength Test reference design passes, never breaks the section\'s design pressure rule, and sets its MAOP', () => {
  const r = run(stest, M.solvedDesign(stest));
  assert.deepEqual(r.vs, [], 'the tested section is above its design pressure on purpose; that is not a b31.8-design violation');
  assert.equal(r.stars, 3);
  const P = C.designPressure(Object.assign(C.defaults('line'), stest.components.find(c => c.id === 'sec').params));
  assert.ok(Math.abs(P - 1186.78) < 0.05, `design pressure ${P} psig`);
  const ct = r.net.codeTest, maop = ct.maop / 6894.757293;
  assert.ok(maop > 1100 && maop < 1150 && maop <= P, `MAOP ${maop} psig: lesser of the held test pressure / 1.25 and the design pressure`);
  assert.match(codeResult(r).detail, /MAOP of 11\d\d psig/);
});

test('B31.8 Table 841.3.2-1: a regulator set above 1.25 × design pressure is a violation during the hold', () => {
  const d = M.solvedDesign(stest);
  setReg(d, { set: 1520 });
  const r = run(stest, d);
  assert.deepEqual(rulesOf(r), ['b31.8-test-max']);
  const v = r.vs[0];
  wellFormed(v);
  assert.equal(v.code, 'ASME B31.8');
  assert.equal(v.para, 'Table 841.3.2-1');
  assert.ok(Math.abs(v.limit - 1.25 * 1186.78) < 0.1, `limit ${v.limit} psig`);
  assert.equal(r.stars, 0);
});

test('B31.8 Table 841.3.2-1: a test held below 1.25 × MOP is a violation logged when the hold starts', () => {
  const d = M.solvedDesign(stest);
  setReg(d, { set: 1385 });
  const r = run(stest, d);
  assert.deepEqual(rulesOf(r), ['b31.8-test-min']);
  const v = r.vs[0];
  wellFormed(v);
  assert.ok(v.t >= 1800 && v.t <= 1800 + stest.duration / 300 + 1e-6, `logged at ${v.t} s, the first check after the hold starts`);
  assert.ok(Math.abs(v.limit - 1375) < 1e-9, 'lower limit 1.25 × 1100 psig');
  assert.equal(r.stars, 0);
});

test('Strength Test: a regulator too small to fill the section in 30 minutes fails the reach and the hold', () => {
  const d = M.solvedDesign(stest);
  setReg(d, { Cv: 0.8 });
  const r = run(stest, d);
  assert.equal(r.res[0].pass, false, 'far end short of 1389.7 psia at 1800 s');
  assert.deepEqual(rulesOf(r), ['b31.8-test-min']);
  assert.equal(r.stars, 0);
});

test('Strength Test: the steel wall brings the fill heat back out, so the section ends at ambient', () => {
  const r = run(stest, M.solvedDesign(stest));
  const n = r.net.nodes[r.net.compNodes.sec.out];
  assert.ok(Math.abs(n.T * 1.8 - 528) < 1, `far end at ${n.T * 1.8} °R`);
  const adiabatic = M.solvedDesign(stest);
  adiabatic.components.find(c => c.id === 'sec').params.heat = 'adiabatic';
  const ra = run(stest, adiabatic);
  assert.ok(ra.net.nodes[ra.net.compNodes.sec.out].T * 1.8 > 700, 'an adiabatic line stays hot from the fill');
});

test('the free build warns but has no code objective to fail', () => {
  const d = hotLine(950);
  assert.ok(Codes.applies(d));
  assert.deepEqual(M.objectivesFor(SANDBOX, d), []);
  assert.equal(run(SANDBOX, d, 5).vs.length, 1);
});

test('the code objective is listed in every mission whose design is rated or under a code test, and only there', () => {
  for (const m of M.MISSIONS) {
    const listed = M.objectivesFor(m, M.startingDesign(m)).some(o => o.type === 'code');
    assert.equal(listed, ['code-line', 'pneumatic-test', 'strength-test'].includes(m.id), m.id);
  }
});

test('every mission under a code check carries a code tag naming that code and the paragraphs it checks, and only those', () => {
  const cited = Object.values(Codes.RULES);
  for (const m of M.MISSIONS) {
    const listed = M.objectivesFor(m, M.startingDesign(m)).some(o => o.type === 'code');
    assert.equal(!!m.codeTag, listed, m.id);
    if (!m.codeTag) continue;
    assert.ok(cited.some(r => r.code === m.codeTag.code), `${m.id}: ${m.codeTag.code} has rules`);
    for (const para of m.codeTag.paras.match(/\d{3}(\.\d+)+(-\d)?(\(\w\))?/g)) {
      assert.ok(cited.some(r => r.code === m.codeTag.code && r.para.includes(para.replace(/\(\w\)$/, ''))) || new RegExp(para.replace(/[.()]/g, '\\$&')).test(m.concept + m.brief),
        `${m.id}: ${para} is a rule or is explained in the mission`);
    }
  }
});

test('a saved Pneumatic Test design from before the code checks gets the test window back', () => {
  const d = M.solvedDesign(ptest);
  delete d.test;
  const back = M.restoreDesign(ptest, { sig: M.signature(ptest), design: d });
  assert.deepEqual(back.test, ptest.test);
  const sb = M.restoreDesign(SANDBOX, { sig: M.signature(SANDBOX), design: Object.assign(hotLine(700), { test: ptest.test }) });
  assert.equal(sb.test, undefined, 'a test spec never comes from a saved copy');
});
