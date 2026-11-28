// Verification of the analytic relations and the numerical solver.
// Run: npm test   (node --test)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/analytic.js');
const { Solver } = require('../src/solver.js');
const L = require('../src/levels.js');

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);

test('isentropic and area-Mach relations match tables', () => {
  close(A.areaMachRatio(1), 1, 1e-12, 'A/A* at M=1');
  close(A.areaMachRatio(2), 1.6875, 1e-4, 'A/A* at M=2');
  close(A.pRatio(2), 0.12780, 1e-5, 'p/p0 at M=2');
  close(A.machFromAreaRatio(1.6875, true), 2, 1e-6, 'supersonic inverse');
  close(A.machFromAreaRatio(1.6875, false), 0.3722, 1e-3, 'subsonic inverse');
  close(A.machFromPressureRatio(A.pRatio(0.7)), 0.7, 1e-9, 'Mach from p/p0');
});

test('normal shock relations (M1 = 2)', () => {
  const s = A.normalShock(2);
  close(s.M2, 0.57735, 1e-4, 'M2');
  close(s.p2p1, 4.5, 1e-9, 'p2/p1');
  close(s.rho2rho1, 2.6667, 1e-4, 'rho2/rho1');
  close(s.p02p01, 0.72087, 1e-4, 'p02/p01');
});

test('exact Riemann solver reproduces Sod (Toro test 1)', () => {
  const ex = A.exactRiemann({ rho: 1, u: 0, p: 1 }, { rho: 0.125, u: 0, p: 0.1 });
  close(ex.pStar, 0.30313, 1e-5, 'p*');
  close(ex.uStar, 0.92745, 1e-5, 'u*');
});

test('solver: Sod shock tube matches exact solution', () => {
  const s = new Solver({ n: 400 });
  s.init(x => (x < 0.5 ? { rho: 1, u: 0, p: 1 } : { rho: 0.125, u: 0, p: 0.1 }));
  s.runToTime(0.2);
  const ex = A.exactRiemann({ rho: 1, u: 0, p: 1 }, { rho: 0.125, u: 0, p: 0.1 });
  const w = s.primitives();
  let err = 0;
  for (let i = 0; i < s.n; i++) err += Math.abs(w.rho[i] - ex.sample((w.x[i] - 0.5) / 0.2).rho) / s.n;
  assert.ok(err < 0.004, `L1 density error ${err}`);
  close(s.shockFront(0.5, 0.1), 0.5 + ex.rightShockSpeed * 0.2, 0.005, 'shock position');
});

test('solver: gas at rest in a nozzle stays at rest (well-balanced)', () => {
  const geom = { aIn: 1, aThroat: 0.4, aExit: 0.8, xThroat: 0.4 };
  const s = new Solver({ n: 100, bc: { type: 'nozzle', p0: 1, T0: 1, pb: 1 }, area: A.makeNozzleArea(geom) });
  s.init(() => ({ rho: 1, u: 0, p: 1 }));
  s.run(500);
  const w = s.primitives();
  for (let i = 0; i < s.n; i++) {
    close(w.u[i], 0, 1e-10, 'velocity');
    close(w.p[i], 1, 1e-10, 'pressure');
  }
});

const geom = { aIn: 1, aThroat: 0.4, aExit: 0.8, xThroat: 0.4 };
function steadyNozzle(pb) {
  const s = new Solver({ n: 200, bc: { type: 'nozzle', p0: 1, T0: 1, pb }, area: A.makeNozzleArea(geom) });
  s.init(() => ({ rho: 1, u: 0, p: 1 }));
  const ok = s.runToSteady(1e-5, 80000);
  return { ok, m: s.metrics(pb), an: A.nozzleSolution(geom, pb) };
}

for (const [pb, name] of [[0.95, 'subsonic'], [0.8, 'normal shock'], [0.6, 'strong shock'], [0.1, 'supersonic exit']]) {
  test(`solver: steady nozzle, ${name} (pb = ${pb}) matches theory`, () => {
    const { ok, m, an } = steadyNozzle(pb);
    assert.ok(ok, 'converged to steady state');
    close(m.exitMach, an.exitMach, 0.01 * Math.max(1, an.exitMach), 'exit Mach');
    close(m.massFlow, an.mdot, 0.005 * an.mdot, 'mass flow');
    if (an.shockX === null) assert.equal(m.shockX, null, 'no shock expected');
    else close(m.shockX, an.shockX, 0.01, 'shock location');
  });
}

for (const lv of L.LEVELS) {
  test(`level "${lv.title}": reference solution earns 3 stars, start position earns 0`, () => {
    const good = L.simulate(lv, lv.solution);
    assert.equal(good.result.stars, 3, good.result.text);
    const start = L.simulate(lv, L.defaultParams(lv));
    assert.equal(start.result.stars, 0, start.result.text);
  });
}

test('level reference values agree with exact theory', () => {
  // Shock tube: exact burst ratio for shock at x=0.85 at t=0.30
  let lo = 2, hi = 30;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    const S = A.exactRiemann({ rho: m, u: 0, p: m }, { rho: 1, u: 0, p: 1 }).rightShockSpeed;
    if (0.3 + S * 0.3 > 0.85) hi = m; else lo = m;
  }
  close(lo, 8.28, 0.05, 'p4/p1');
  close(A.areaMachRatio(2.5), 0.9228 / 0.35, 2e-3, 'contract exit area');
  close(A.chokedMassFlow(0.35), 0.240, 1e-3, 'contract mass flow');
});

test('shock tube: detected shock matches exact theory for weak to strong bursts', () => {
  const lv = L.LEVELS.find(l => l.id === 'tube');
  for (const p4p1 of [2, 5, 10, 20, 30, 40]) {
    for (const tEnd of [0.15, 0.3, 0.45]) {
      const r = L.simulate(lv, { p4p1, tEnd });
      const ex = A.exactRiemann(r.setup.left, r.setup.right).rightShockSpeed;
      const xs = r.setup.xd + ex * tEnd;
      if (xs < 0.98) close(r.metrics.shockX, xs, 0.01, `p4/p1=${p4p1}, t=${tEnd}`);
      else if (xs > 1.02) {
        assert.equal(r.metrics.shockX, null, `p4/p1=${p4p1}, t=${tEnd} should have left`);
        assert.equal(r.result.stars, 0);
      }
    }
  }
});
