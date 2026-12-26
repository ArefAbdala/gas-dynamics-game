// Verification of gas properties, flow elements and the network solver against
// textbook relations and reference data.  Run: npm test   (node --test)
'use strict';
const U = require('../src/units.js');
// Part parameters are in psia and degR; these tests were written in bar and deg C.
const bar = x => x * 1e5 / U.PSI, degC = x => (x + 273.15) * 1.8;
const mm = x => x / 25.4, lit = x => x / 28.316846592; // sizes are entered in inches, volumes in ft3
const test = require('node:test');
const assert = require('node:assert/strict');
const Gas = require('../src/gas.js');
const Flow = require('../src/flow.js');
const { Network } = require('../src/network.js');

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);
const rel = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: ${a} vs ${b} (rel tol ${tol})`);

/* ---------------- gas properties ---------------- */

test('ideal-gas limit: cp, gamma and R at 1 bar, 300 K', () => {
  const air = Gas.gas('air'), s = air.state(300, air.density(1e5, 300));
  rel(s.cp, 1005, 0.005, 'air cp');
  close(s.cp / s.cv, 1.40, 0.005, 'air gamma');
  close(s.Z, 1, 0.002, 'air Z');
  const he = Gas.gas('he'), sh = he.state(300, he.density(1e5, 300));
  close(sh.cp / sh.cv, 5 / 3, 0.002, 'helium gamma');
  rel(he.R, 2077, 0.001, 'helium R');
  rel(Gas.gas('h2').state(300, Gas.gas('h2').density(1e5, 300)).cp, 14310, 0.01, 'hydrogen cp');
});

test('high-pressure densities agree with NIST reference data', () => {
  // [gas, T (K), p (Pa), NIST density (kg/m^3), tolerance]
  const ref = [
    ['h2', 288.15, 700e5, 40.2, 0.03],   // the 70 MPa vehicle-tank figure
    ['h2', 288.15, 350e5, 24.0, 0.03],
    ['he', 300, 200e5, 29.36, 0.02],
    ['n2', 300, 200e5, 211.3, 0.04],
    ['o2', 300, 100e5, 133.9, 0.04]
  ];
  for (const [id, T, p, rho, tol] of ref) rel(Gas.gas(id).density(p, T), rho, tol, `${id} at ${p / 1e5} bar`);
});

test('equation of state is self-consistent: p(T, rho(p, T)) = p and T(rho, u) inverts u', () => {
  for (const id of Gas.GAS_IDS) {
    const g = Gas.gas(id);
    for (const p of [1e5, 50e5, 300e5]) {
      const rho = g.density(p, 250);
      rel(g.pressure(250, 1 / rho), p, 1e-9, `${id} pressure`);
      const u = g.u(250, 1 / rho);
      close(g.temperature(rho, u, 400), 250, 1e-6, `${id} temperature`);
    }
  }
});

test('Joule-Thomson: nitrogen cools and hydrogen warms when throttled at room temperature', () => {
  const n2 = Gas.gas('n2'), h2 = Gas.gas('h2');
  const muN2 = n2.jouleThomson(300, n2.density(1e5, 300)) * 1e5;
  const muH2 = h2.jouleThomson(300, h2.density(1e5, 300)) * 1e5;
  assert.ok(muN2 > 0.15 && muN2 < 0.3, `N2 mu_JT ${muN2} K/bar`);   // ~0.22 K/bar
  assert.ok(muH2 < 0 && muH2 > -0.06, `H2 mu_JT ${muH2} K/bar`);    // ~-0.03 K/bar
});

/* ---------------- flow elements ---------------- */

test('isentropic nozzle functions match the gamma = 1.4 tables', () => {
  close(Flow.criticalRatio(1.4), 0.52828, 1e-5, 'p*/p0');
  close(Flow.psiStar(1.4), 0.68473, 1e-5, 'critical flow function');
  close(Flow.psi(0.3, 1.4), Flow.psiStar(1.4), 1e-12, 'choked below the critical ratio');
  // unchoked: psi = sqrt(2k/(k-1) (r^(2/k) - r^((k+1)/k)))
  close(Flow.psi(0.8, 1.4), Math.sqrt(7 * (Math.pow(0.8, 2 / 1.4) - Math.pow(0.8, 2.4 / 1.4))), 1e-12, 'subsonic');
  close(Flow.psi(1, 1.4), 0, 0, 'no flow at equal pressure');
});

test('real-gas choked flow: ideal at low pressure, ISO 9300-like rise at high pressure', () => {
  const air = Gas.gas('air');
  close(Flow.kappaEff(air, 1e5, 300), 1.40, 0.01, 'air at 1 bar');
  const c = Flow.realChoke(Gas.gas('n2'), 200e5, 300);
  const Cstar = c.G / Math.sqrt(200e5 * c.rho0);
  assert.ok(Cstar > 0.70 && Cstar < 0.78, `N2 C* at 200 bar ${Cstar}`);
});

test('Darcy friction factor matches the Moody chart', () => {
  close(Flow.frictionFactor(1000, 0), 0.064, 1e-12, 'laminar 64/Re');
  rel(Flow.frictionFactor(1e5, 0), 0.0180, 0.03, 'smooth, Re 1e5');
  rel(Flow.frictionFactor(1e6, 1e-3), 0.0199, 0.03, 'rough e/D 1e-3, Re 1e6');
});

test('pipe: low pressure drop reproduces incompressible Darcy-Weisbach and Hagen-Poiseuille', () => {
  const air = Gas.gas('air'), T = 293.15, p = 5e5, rho = air.density(p, T), mu = air.viscosity(T);
  const props = { zrt: p / rho, kappa: 1.4, mu };
  // turbulent: dp = (f L/D + K + 1) rho V^2 / 2
  const pipe = { L: 10, D: 0.02, eps: 0, K: 0 };
  const dp = 500, G = Flow.pipeFlux(p + dp, p, props, props, pipe);
  const f = Flow.frictionFactor(G * pipe.D / mu, 0);
  rel(G * G / (2 * rho) * (f * pipe.L / pipe.D + 1), dp, 0.01, 'turbulent dp');
  // laminar: G = rho dp D^2 / (32 mu L)  (long thin tube, tiny dp)
  const cap = { L: 2, D: 0.0005, eps: 0, K: 0 };
  const dp2 = 2, G2 = Flow.pipeFlux(p + dp2, p, props, props, cap);
  rel(G2, rho * dp2 * cap.D * cap.D / (32 * mu * cap.L), 0.01, 'laminar flux');
});

test('pipe: friction choking caps the flow as the back pressure falls', () => {
  const air = Gas.gas('air'), p = 10e5, rho = air.density(p, 293.15);
  const props = { zrt: p / rho, kappa: 1.4, mu: air.viscosity(293.15) };
  const pipe = { L: 20, D: 0.01, eps: 1e-5, K: 0.5 };
  const g1 = Flow.pipeFlux(p, 1e5, props, props, pipe), g2 = Flow.pipeFlux(p, 0.2e5, props, props, pipe);
  close(g2, g1, 1e-6 * g1, 'flow independent of back pressure once choked');
  assert.ok(Flow.pipeFlux(p, 8e5, props, props, pipe) < g1, 'unchoked flow is lower');
});

/* ---------------- network transients ---------------- */

function orificeLine(gas, up, dn, d, Cd) {
  return {
    gas,
    components: [up, { id: 'O', type: 'orifice', params: { d: mm(d), mfg: Cd === 1 ? 'nozzle' : 'sharp' } }, dn],
    pipes: [
      { id: 'a', a: { c: up.id, p: up.type === 'tank' ? 'e' : 'out' }, b: { c: 'O', p: 'in' }, params: { L: 0.05, D: mm(60), K: 0 } },
      { id: 'b', a: { c: 'O', p: 'out' }, b: { c: dn.id, p: dn.type === 'tank' ? 'w' : 'in' }, params: { L: 0.05, D: mm(60), K: 0 } }
    ]
  };
}

test('choked orifice from a fixed supply matches m = Cd A p0 sqrt(k/RT0) (2/(k+1))^((k+1)/(2(k-1)))', () => {
  const net = new Network(orificeLine('air', { id: 'S', type: 'supply', params: { p: bar(8), T: degC(20) } },
    { id: 'V', type: 'vent', params: { p: bar(1.013) } }, 4, 0.62));
  net.advance(2, 0.5);
  const mdot = net.series('O', 'mdot').at(-1);
  const A = 0.62 * Math.PI * 0.25 * 16e-6, R = Gas.gas('air').R;
  const theory = A * 8e5 * Flow.psiStar(1.4) / Math.sqrt(R * 293.15);
  rel(mdot, theory, 0.01, 'choked mass flow');
});

test('adiabatic tank blowdown follows the isentropic closed-form solution', () => {
  // p/p0 = [1 + (k-1)/2 * A* c0 Gamma / V * t]^(-2k/(k-1)), Gamma = (2/(k+1))^((k+1)/(2(k-1)))
  const net = new Network(orificeLine('air', { id: 'T', type: 'tank', params: { V: lit(100), p0: bar(10), T0: degC(20), heat: 'adiabatic' } },
    { id: 'V', type: 'vent', params: { p: bar(1.013) } }, 3, 1));
  net.advance(20, 0.5);
  const k = 1.4, c0 = Math.sqrt(k * Gas.gas('air').R * 293.15), A = 0.98 * Math.PI * 0.25 * 9e-6; // nozzle construction, Cd 0.98
  const Gam = Math.pow(2 / (k + 1), (k + 1) / (2 * (k - 1)));
  const pr = Math.pow(1 + 0.5 * (k - 1) * A * c0 * Gam / 0.1 * 20, -2 * k / (k - 1));
  rel(net.series('T', 'p').at(-1) / 10e5, pr, 0.01, 'pressure ratio after 20 s');
  close(net.series('T', 'T').at(-1), 293.15 * Math.pow(pr, (k - 1) / k), 1.5, 'isentropic temperature');
});

test('tank fill conserves mass and energy (adiabatic fill heats the gas)', () => {
  const sys = orificeLine('n2', { id: 'S', type: 'supply', params: { p: bar(6), T: degC(20) } },
    { id: 'T', type: 'tank', params: { V: lit(20), p0: bar(1.013), T0: degC(20), heat: 'adiabatic' } }, 1.5, 0.62);
  const net = new Network(sys);
  const g = net.gas, tank = net.nodeOf('T'), m0 = tank.m, U0 = tank.m * tank.u;
  net.advance(30, 0.01);
  // mass and energy that entered through the line (trapezoidal integral of the samples)
  const t = net.history.t, F = net.series('O', 'mdot');
  let min = 0;
  for (let i = 1; i < t.length; i++) min += 0.5 * (F[i] + F[i - 1]) * (t[i] - t[i - 1]);
  const lineGas = net.dyn.filter(k => k !== tank.index).reduce((s, k) => s + net.nodes[k].m - net.nodes[k].V * g.density(net.pamb, 293.15), 0);
  rel(tank.m - m0 + lineGas, min, 0.01, 'mass balance');
  // first law for the tank: m2 u2 - m1 u1 = (m2 - m1) h_in (supply enthalpy, line is adiabatic)
  const hIn = g.state(293.15, g.density(6e5, 293.15)).h;
  rel(tank.m * tank.u - U0, (tank.m - m0) * hIn, 0.02, 'energy balance');
  assert.ok(tank.T > 330, `fill heated the tank to ${tank.T} K`);
});

test('regulator holds its outlet near the set pressure while the supply blows down', () => {
  const sys = {
    gas: 'n2',
    components: [
      { id: 'B', type: 'tank', params: { V: lit(50), p0: bar(300), T0: degC(20), heat: 'natural', mawp: bar(330) } },
      { id: 'R', type: 'regulator', params: { set: bar(20), Cv: 0.507, droop: 5 } },
      { id: 'O', type: 'orifice', params: { d: mm(3), mfg: 'sharp' } },
      { id: 'V', type: 'vent' }],
    pipes: [
      { id: 'a', a: { c: 'B', p: 'e' }, b: { c: 'R', p: 'in' }, params: { L: 1, D: mm(6) } },
      { id: 'b', a: { c: 'R', p: 'out' }, b: { c: 'O', p: 'in' }, params: { L: 2, D: mm(8) } },
      { id: 'c', a: { c: 'O', p: 'out' }, b: { c: 'V', p: 'in' }, params: { L: 0.2, D: mm(10) } }]
  };
  const net = new Network(sys);
  net.advance(60, 0.5);
  const p = net.series('O', 'pin'), pB = net.series('B', 'p');
  for (let i = 10; i < p.length; i++) {
    assert.ok(p[i] <= 20e5 && p[i] >= 19e5, `outlet ${p[i] / 1e5} bar at sample ${i}`);
  }
  assert.ok(pB.at(-1) < 260e5, 'bottle blew down');
});

test('a placed pipe run matches a drawn pipe, and a capped run is a dead leg at line pressure', () => {
  const mk = viaPart => {
    const comps = [{ id: 'S', type: 'supply', params: { p: bar(6), T: degC(20) } }, { id: 'V', type: 'vent', params: { p: bar(1.013) } }];
    const stub = { L: 0.01, D: mm(8), eps: mm(0.015), K: 0 };
    if (!viaPart) return { gas: 'air', components: comps, pipes: [{ id: 'a', a: { c: 'S', p: 'out' }, b: { c: 'V', p: 'in' }, params: { L: 10, D: mm(8), eps: mm(0.015), K: 0.5 } }] };
    comps.push({ id: 'R', type: 'line', params: { L: 10, D: mm(8), eps: mm(0.015), K: 0.5 } });
    return { gas: 'air', components: comps, pipes: [
      { id: 'a', a: { c: 'S', p: 'out' }, b: { c: 'R', p: 'in' }, params: Object.assign({}, stub, { D: mm(40) }) },
      { id: 'b', a: { c: 'R', p: 'out' }, b: { c: 'V', p: 'in' }, params: Object.assign({}, stub, { D: mm(40) }) }] };
  };
  const n1 = new Network(mk(false)); n1.advance(3, 0.5);
  const n2 = new Network(mk(true)); n2.advance(3, 0.5);
  rel(n2.series('R', 'mdot').at(-1), n1.series('a', 'mdot').at(-1), 0.02, 'same flow');
  const capped = new Network({ gas: 'n2', components: [{ id: 'S', type: 'supply', params: { p: bar(10), T: degC(20) } }, { id: 'R', type: 'line', params: { L: 20, D: mm(10) } }],
    pipes: [{ id: 'a', a: { c: 'S', p: 'out' }, b: { c: 'R', p: 'in' }, params: { L: 0.1, D: mm(10) } }] });
  capped.advance(5, 0.5);
  rel(capped.series('R', 'pout').at(-1), 10e5, 1e-3, 'capped end reaches supply pressure');
  close(capped.series('R', 'mdot').at(-1), 0, 1e-6, 'no flow in a dead leg');
});
