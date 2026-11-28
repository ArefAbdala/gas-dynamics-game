/*
 * Level definitions. Each level declares its fixed setup, the controls the
 * player may change, a scoring function on simulated metrics, and a known
 * reference solution (used by the tests to prove every level is winnable).
 */
(function (root) {
  'use strict';

  var An = (typeof module !== 'undefined' && module.exports) ? require('./analytic.js') : root.GDAnalytic;
  var Sv = (typeof module !== 'undefined' && module.exports) ? require('./solver.js') : root.GDSolver;

  // stars from an error: thresholds [1-star, 2-star, 3-star], decreasing
  function starsFor(err, t) {
    if (!(err >= 0)) return 0;
    if (err <= t[2]) return 3;
    if (err <= t[1]) return 2;
    if (err <= t[0]) return 1;
    return 0;
  }

  function fmt(v, d) { return (v === null || v === undefined || !isFinite(v)) ? '—' : v.toFixed(d); }

  var LEVELS = [
    {
      id: 'breeze', kind: 'nozzle', title: 'Gentle Breeze',
      brief: 'The valve is barely open. Lower the back pressure until the gas leaves the nozzle at exactly Mach 0.30.',
      hint: 'Subsonic isentropic flow: the exit pressure equals the back pressure, and p/p₀ = (1 + ½(γ−1)M²)^(−γ/(γ−1)).',
      fixed: { aIn: 1, aThroat: 0.5, aExit: 0.75, xThroat: 0.4, pb: 0.99 },
      controls: [{ key: 'pb', label: 'Back pressure  p_b / p₀', min: 0.8, max: 1.0, step: 0.0005 }],
      marks: [{ type: 'mach', y: 0.30, label: 'target M_e' }],
      solution: { pb: 0.9395 },
      score: function (m) {
        var err = Math.abs(m.exitMach - 0.30);
        return { stars: starsFor(err, [0.03, 0.015, 0.006]), text: 'Exit Mach ' + fmt(m.exitMach, 3) + '  (target 0.300)' };
      }
    },
    {
      id: 'choke', kind: 'nozzle', title: 'Choke Point',
      brief: 'Make the throat reach Mach 1 (choked flow) without letting a shock form anywhere in the nozzle.',
      hint: 'There is exactly one back pressure where the throat is sonic and the flow stays subsonic on both sides. Go lower and a shock appears just past the throat. Use the fine-nudge buttons.',
      fixed: { aIn: 1, aThroat: 0.5, aExit: 0.75, xThroat: 0.4, pb: 0.95 },
      controls: [{ key: 'pb', label: 'Back pressure  p_b / p₀', min: 0.8, max: 1.0, step: 0.0005 }],
      marks: [{ type: 'mach', y: 1, label: 'sonic' }],
      solution: { pb: 0.8805 },
      score: function (m) {
        var choked = m.throatMach >= 0.97;
        var stars = choked ? starsFor(m.maxMach - 1, [0.25, 0.12, 0.075]) : 0;
        var text = 'Throat Mach ' + fmt(m.throatMach, 3) + (choked ? ' ✓ choked' : ' (needs ≥ 0.97)') +
          ' · peak Mach ' + fmt(m.maxMach, 3) + ' (keep ≤ 1.075)';
        return { stars: stars, text: text };
      }
    },
    {
      id: 'shock', kind: 'nozzle', title: 'Shock Placement',
      brief: 'The nozzle is choked. Park the normal shock at x = 0.70, right on the sensor.',
      hint: 'Lower back pressure pushes the shock downstream, where the Mach number ahead of it is higher and the shock is stronger.',
      fixed: { aIn: 1, aThroat: 0.4, aExit: 0.8, xThroat: 0.4, pb: 0.9 },
      controls: [{ key: 'pb', label: 'Back pressure  p_b / p₀', min: 0.4, max: 1.0, step: 0.0005 }],
      marks: [{ type: 'x', x: 0.70, label: 'sensor' }],
      solution: { pb: 0.7035 },
      score: function (m) {
        if (m.shockX === null) return { stars: 0, text: 'No shock inside the nozzle' };
        var err = Math.abs(m.shockX - 0.70);
        return { stars: starsFor(err, [0.06, 0.03, 0.01]), text: 'Shock at x = ' + fmt(m.shockX, 3) + '  (target 0.700)' };
      }
    },
    {
      id: 'expand', kind: 'nozzle', title: 'Perfect Expansion',
      brief: 'Ambient pressure is fixed at p_a = 0.128 p₀. Shape the exit so that the exhaust leaves at ambient pressure: no shock diamonds, maximum thrust.',
      hint: 'In supersonic, shock-free flow the exit Mach number depends only on A_e/A_t. Find the area ratio whose exit pressure equals the ambient pressure.',
      fixed: { aIn: 1, aThroat: 0.4, aExit: 0.6, xThroat: 0.4, pb: 0.1278 },
      controls: [{ key: 'ratio', label: 'Expansion ratio  A_e / A_t', min: 1.05, max: 3.5, step: 0.005 }],
      marks: [{ type: 'p', y: 0.1278, label: 'ambient' }],
      solution: { ratio: 1.6875 },
      score: function (m, setup) {
        var err = Math.abs(m.exitPressure / setup.pb - 1);
        var state = m.exitPressure > setup.pb * 1.02 ? 'underexpanded' : (m.exitPressure < setup.pb * 0.98 ? 'overexpanded' : 'matched');
        return {
          stars: m.exitMach > 1 ? starsFor(err, [0.25, 0.1, 0.04]) : 0,
          text: 'p_e / p_a = ' + fmt(m.exitPressure / setup.pb, 3) + ' (' + state + ') · thrust ' + fmt(m.thrust, 4)
        };
      }
    },
    {
      id: 'contract', kind: 'nozzle', title: 'Mass-Flow Contract',
      brief: 'The customer wants a mass flow of 0.240 and exit Mach 2.50. You may change both the throat and the exit area.',
      hint: 'Once the nozzle is choked, ṁ = A_t·p₀·√(γ/(R·T₀))·(2/(γ+1))^((γ+1)/(2(γ−1))) depends only on the throat. The exit Mach depends only on A_e/A_t.',
      fixed: { aIn: 1, aThroat: 0.5, aExit: 0.7, xThroat: 0.4, pb: 0.05 },
      controls: [
        { key: 'aThroat', label: 'Throat area  A_t', min: 0.2, max: 0.6, step: 0.0025 },
        { key: 'aExit', label: 'Exit area  A_e', min: 0.3, max: 1.6, step: 0.0025 }
      ],
      marks: [{ type: 'mach', y: 2.5, label: 'target M_e' }],
      solution: { aThroat: 0.35, aExit: 0.9228 },
      score: function (m) {
        var e1 = Math.abs(m.massFlow / 0.240 - 1), e2 = Math.abs(m.exitMach / 2.5 - 1);
        return {
          stars: starsFor(Math.max(e1, e2), [0.08, 0.04, 0.015]),
          text: 'ṁ = ' + fmt(m.massFlow, 4) + ' (target 0.240) · exit Mach ' + fmt(m.exitMach, 3) + ' (target 2.50)'
        };
      }
    },
    {
      id: 'tube', kind: 'tube', title: 'Sensor Strike',
      brief: 'Shock tube: a diaphragm at x = 0.3 separates high-pressure driver gas from the test gas. Pick the burst pressure ratio p₄/p₁ so that the shock hits the sensor at x = 0.85 exactly at t = 0.30.',
      hint: 'The shock Mach number grows only slowly with p₄/p₁. The required shock speed is 0.55/0.30 ≈ 1.83, about Mach 1.55 in the test gas.',
      fixed: { xd: 0.3, tEnd: 0.30, p4p1: 3 },
      controls: [{ key: 'p4p1', label: 'Burst ratio  p₄ / p₁', min: 1.5, max: 30, step: 0.05 }],
      marks: [{ type: 'x', x: 0.85, label: 'sensor' }],
      solution: { p4p1: 8.28 },
      score: function (m) {
        if (m.shockX === null) return { stars: 0, text: 'The shock already left the tube: too strong!' };
        var err = Math.abs(m.shockX - 0.85);
        return { stars: starsFor(err, [0.05, 0.02, 0.008]), text: 'Shock at x = ' + fmt(m.shockX, 3) + ' when t = 0.30  (target 0.850)' };
      }
    }
  ];

  var SANDBOXES = [
    {
      id: 'sandbox-nozzle', kind: 'nozzle', title: 'Nozzle Sandbox', sandbox: true,
      brief: 'Free play: change throat, exit and back pressure and watch every flow regime. Theory overlay recommended.',
      hint: 'Sweep the back pressure from 1 down to 0.05: subsonic → choked → shock walks out → over-expanded → under-expanded.',
      fixed: { aIn: 1, aThroat: 0.4, aExit: 0.8, xThroat: 0.4, pb: 0.8 },
      controls: [
        { key: 'pb', label: 'Back pressure  p_b / p₀', min: 0.02, max: 1.0, step: 0.0005 },
        { key: 'aThroat', label: 'Throat area  A_t', min: 0.2, max: 0.7, step: 0.0025 },
        { key: 'aExit', label: 'Exit area  A_e', min: 0.2, max: 1.6, step: 0.0025 }
      ],
      marks: []
    },
    {
      id: 'sandbox-tube', kind: 'tube', title: 'Shock Tube Sandbox', sandbox: true,
      brief: 'Free play: burst the diaphragm and watch the shock, contact surface and expansion fan.',
      hint: 'Compare with Sod’s classic problem: p₄/p₁ = 10 with density ratio 8. Turn on the theory overlay to see the exact Riemann solution.',
      fixed: { xd: 0.3, tEnd: 0.15, p4p1: 10, rho4rho1: 1 },
      controls: [
        { key: 'p4p1', label: 'Burst ratio  p₄ / p₁', min: 1.1, max: 40, step: 0.05 },
        { key: 'rho4rho1', label: 'Density ratio  ρ₄ / ρ₁', min: 0.2, max: 10, step: 0.05 },
        { key: 'tEnd', label: 'End time  t', min: 0.05, max: 0.4, step: 0.005 }
      ],
      marks: []
    }
  ];

  function defaultParams(level) {
    var p = {};
    level.controls.forEach(function (c) {
      if (c.key === 'ratio') p.ratio = level.fixed.aExit / level.fixed.aThroat;
      else p[c.key] = level.fixed[c.key];
    });
    return p;
  }

  // Merge fixed settings with player parameters into a concrete setup.
  function setupFor(level, params) {
    var s = {}, k;
    for (k in level.fixed) s[k] = level.fixed[k];
    for (k in params) s[k] = params[k];
    if (level.kind === 'nozzle') {
      if (s.ratio !== undefined) s.aExit = s.aThroat * s.ratio;
      // the throat must stay the narrowest section
      if (s.aExit < s.aThroat) s.aExit = s.aThroat;
      if (s.aIn < s.aThroat * 1.2) s.aIn = s.aThroat * 1.2;
      s.geom = { aIn: s.aIn, aThroat: s.aThroat, aExit: s.aExit, xThroat: s.xThroat };
    } else {
      if (s.rho4rho1 === undefined) s.rho4rho1 = s.p4p1; // equal temperatures
      s.left = { rho: s.rho4rho1, u: 0, p: s.p4p1 };
      s.right = { rho: 1, u: 0, p: 1 };
    }
    return s;
  }

  function createSolver(level, setup) {
    if (level.kind === 'nozzle') {
      var sv = new Sv.Solver({
        n: 200, bc: { type: 'nozzle', p0: 1, T0: 1, pb: setup.pb },
        area: An.makeNozzleArea(setup.geom)
      });
      sv.init(function () { return { rho: 1, u: 0, p: 1 }; }); // gas at rest, valve opens
      return sv;
    }
    var st = new Sv.Solver({ n: 400 });
    st.init(function (x) { return x < setup.xd ? setup.left : setup.right; });
    return st;
  }

  // Re-target a running nozzle solver after the player moves a slider.
  function updateSolver(level, solver, setup) {
    solver.bc.pb = setup.pb;
    solver.setArea(An.makeNozzleArea(setup.geom));
    solver.residual = Infinity; solver.steps = 0;
  }

  function metricsFor(level, solver, setup) {
    if (level.kind === 'nozzle') return solver.metrics(setup.pb);
    return { shockX: solver.shockFront(setup.xd, setup.right.p), t: solver.t };
  }

  // Headless run used by tests: simulate a level with given params.
  function simulate(level, params) {
    var setup = setupFor(level, params);
    var sv = createSolver(level, setup);
    if (level.kind === 'nozzle') sv.runToSteady(1e-5, 80000);
    else sv.runToTime(setup.tEnd);
    var m = metricsFor(level, sv, setup);
    return { setup: setup, solver: sv, metrics: m, result: level.score ? level.score(m, setup) : null };
  }

  var api = {
    LEVELS: LEVELS, SANDBOXES: SANDBOXES, starsFor: starsFor,
    defaultParams: defaultParams, setupFor: setupFor, createSolver: createSolver,
    updateSolver: updateSolver, metricsFor: metricsFor, simulate: simulate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GDLevels = api;
})(this);
