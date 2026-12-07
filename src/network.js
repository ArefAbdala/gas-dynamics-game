/*
 * Transient gas-network solver.
 *
 * The diagram becomes a graph of
 *   nodes  - control volumes (tanks, tees, the gas inside each device port and
 *            half of every pipe attached to it) or fixed-pressure boundaries;
 *   links  - resistive flow elements (pipes, orifices, valves, regulators ...)
 *            whose mass flow is a function of the pressures at their two ends.
 *
 * Each time step:
 *   1. Node pressures are found implicitly (backward Euler, Newton-Raphson):
 *        C_i (P_i - p_i) / dt = sum of link mass flows into node i,
 *      with C_i = V_i (d rho / d p)_T taken from the real-gas EOS.
 *   2. Mass is updated exactly from the converged flows (conservative).
 *   3. Energy: d(mu)/dt = sum(mdot_in h_in) - sum(mdot_out) h + Q, solved
 *      implicitly for the node enthalpy (stable for tiny volumes). Throttling is
 *      isenthalpic, so the real-gas EOS gives Joule-Thomson heating or cooling.
 *   4. Temperature and pressure come back from (rho, u) through the EOS.
 * The step size adapts to keep the tank pressure change per step small.
 */
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var Gas = isNode ? require('./gas.js') : root.GSGas;
  var Flow = isNode ? require('./flow.js') : root.GSFlow;
  var Comp = isNode ? require('./components.js') : root.GSComponents;
  var U = isNode ? require('./units.js') : root.GSUnits;
  var B31 = isNode ? require('./b31-data.js') : root.GSB31;

  var BAR = 1e5, K0 = 273.15, PSI = U.PSI; // part parameters are in psia / psi and degR
  function rk(TR) { return TR / 1.8; }
  var V_PORT = 2e-6, V_TEE = 1e-5; // m^3 of gas inside a device port / a tee
  // B31.8 Table 841.1.8-1: the temperature derating factor T is 1.000 at 250 degF and
  // below and falls to 0.867 at 450 degF, where the table ends. A rated pipe fed by gas
  // above 250 degF is derated by T; above 450 degF it is outside the table.
  var T_DEGF = B31.b31_8.temperature_factor_T.degF;
  var T_B318 = rk(T_DEGF[0] + 459.67), T_B318_MAX = rk(T_DEGF[T_DEGF.length - 1] + 459.67);
  var RELIEF = B31.b31_3.relief_set;
  var H_NATURAL = 20;              // W/(m^2 K) wall heat transfer coefficient

  var IN = 0.0254;                 // m per inch: part diameters are in inches
  var FT = U.FT;                   // m per foot: pipe lengths are in feet
  function area(din) { return Math.PI * 0.25 * din * din * IN * IN; }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  // Clamp to [0, 1] with rounded corners (C1-continuous) so Newton sees no kinks.
  var SW = 0.05;
  function soft01(s) {
    if (s <= 0) return 0;
    if (s >= 1) return 1;
    if (s < SW) return s * s / (2 * SW * (1 - SW));
    if (s > 1 - SW) return 1 - (1 - s) * (1 - s) / (2 * SW * (1 - SW));
    return (s - SW / 2) / (1 - SW);
  }

  function Network(system) {
    this.system = system;
    this.gas = Gas.gas(system.gas || 'air');
    this.Tamb = system.ambientT !== undefined ? rk(system.ambientT) : Gas.T_AMB; // ambientT in degR
    this.pamb = Gas.P_ATM;
    this.build();
    this.reset();
  }

  Network.prototype.build = function () {
    var self = this, sys = this.system;
    var nodes = this.nodes = [], links = this.links = [];
    var compNodes = this.compNodes = {}, compLink = this.compLink = {}, pipeLink = this.pipeLink = {};
    var compById = this.compById = {};

    function addNode(o) { o.index = nodes.length; nodes.push(o); return o.index; }

    sys.components.forEach(function (c) {
      var def = Comp.CATALOG[c.type];
      if (!def) throw new Error('Unknown component type ' + c.type);
      var P = Object.assign(Comp.defaults(c.type), c.params || {});
      compById[c.id] = c;
      if (def.node === 'sensor') return; // instruments do not change the flow
      if (c.type === 'supply') {
        compNodes[c.id] = { main: addNode({ fixed: true, comp: c.id, p: P.p * PSI, T: rk(P.T) }) };
      } else if (c.type === 'vent') {
        compNodes[c.id] = { main: addNode({ fixed: true, comp: c.id, p: P.p * PSI, T: self.Tamb }) };
      } else if (c.type === 'tank') {
        var V = P.V * 0.028316846592, Dt = Math.cbrt(4 * V / (3 * Math.PI));
        compNodes[c.id] = { main: addNode({ fixed: false, comp: c.id, V: V, p: P.p0 * PSI, T: rk(P.T0),
          hA: P.heat === 'natural' ? H_NATURAL * 3.5 * Math.PI * Dt * Dt : 0, mawp: P.mawp * PSI, tank: true }) };
      } else if (c.type === 'rack') {
        // the bottles are manifolded together: one lumped volume of n water volumes
        var nb = Math.max(1, Math.round(P.n));
        compNodes[c.id] = { main: addNode({ fixed: false, comp: c.id, V: nb * P.Vw * U.FT3, p: P.p0 * PSI, T: rk(P.T0),
          hA: P.heat === 'natural' ? H_NATURAL * nb * Comp.bottleArea() : 0, rack: true, bottles: nb }) };
      } else if (c.type === 'junction') {
        compNodes[c.id] = { main: addNode({ fixed: false, comp: c.id, V: V_TEE, p: self.pamb, T: self.Tamb, hA: 0 }) };
      } else {
        var a = addNode({ fixed: false, comp: c.id, port: 'in', V: V_PORT, p: self.pamb, T: self.Tamb, hA: 0 });
        var b = addNode({ fixed: false, comp: c.id, port: 'out', V: V_PORT, p: self.pamb, T: self.Tamb, hA: 0 });
        compNodes[c.id] = { in: a, out: b };
        var L = self.makeDevice(c, P, a, b);
        if (L.volume) { nodes[a].V += 0.5 * L.volume; nodes[b].V += 0.5 * L.volume; }
        if (L.wallHA) { nodes[a].hA += 0.5 * L.wallHA; nodes[b].hA += 0.5 * L.wallHA; }
        L.index = links.length; links.push(L); compLink[c.id] = L.index;
      }
    });

    function portNode(end) {
      var cn = compNodes[end.c];
      if (!cn) throw new Error('Pipe ' + end.c + ' refers to a missing component');
      return cn.main !== undefined ? cn.main : cn[end.p];
    }

    (sys.pipes || []).forEach(function (pp) {
      var P = Object.assign(Comp.defaults('pipe'), pp.params || {});
      var a = portNode(pp.a), b = portNode(pp.b);
      var pipe = { L: P.L * FT, D: P.D * IN, eps: P.eps * IN, K: P.K }; // L in ft
      var A = area(P.D), vol = A * pipe.L;
      [a, b].forEach(function (n) { if (!nodes[n].fixed) nodes[n].V += 0.5 * vol; });
      var L = { kind: 'pipe', id: pp.id, a: a, b: b, area: A, pipe: pipe,
        flow: function (pa, pb, NA, NB) { return A * Flow.pipeFlux(pa, pb, NA, NB, pipe); } };
      var Pd = Comp.designPressure(P);
      if (Pd !== null) { L.rated = P; L.pDesign = Pd * PSI; L.pBuildup = Comp.allowedBuildup(P) * PSI; L.Tfac = 1; } // B31.8 design pressure and para. 845.4.1 buildup, Pa gauge
      L.index = links.length; links.push(L); pipeLink[pp.id] = L.index;
    });

    // When pressure control fails: the first scripted regulator failure. From then on a rated
    // pipe is held to the B31.8 para. 845.4.1 buildup instead of its design pressure.
    this.failAt = null;
    (sys.components || []).forEach(function (c) {
      var fa = c.type === 'regulator' && c.params ? c.params.failOpenAt : undefined;
      if (fa !== undefined && (self.failAt === null || fa < self.failAt)) self.failAt = fa;
    });

    // A pressure test the design is under (a mission sets it): the part tested, the code,
    // its design pressure (psig) and the hold window. Checked every step in commit().
    //   B31.3 pneumatic leak test: lo x DP to hi x DP (para. 345.5.4), on a vessel-like part.
    //   B31.8 strength test: at least lo x MOP and at most hi x DP (Table 841.3.2-1), on a
    //   rated Pipe part, whose DP comes from its rating; its lowest end pressure is the one
    //   held (the minimum must hold everywhere) and its highest the one capped.
    var ts = sys.test, tc = ts && compById[ts.c], tn = ts && compNodes[ts.c];
    this.codeTest = null;
    if (ts && tn && (tn.main !== undefined || (tc.type === 'line' && ts.code === 'B31.8'))) {
      var dp = ts.design;
      if (ts.code === 'B31.8') dp = Comp.designPressure(Object.assign(Comp.defaults(tc.type), tc.params || {}));
      var ks = tn.main !== undefined ? [tn.main] : [tn.in, tn.out];
      this.codeTest = { c: ts.c, k: ks[0], ks: ks, code: ts.code, design: dp * PSI, mop: ts.mop !== undefined ? ts.mop * PSI : null,
        lo: ts.lo, hi: ts.hi, from: ts.from, to: ts.to, devices: [] };
      var ct0 = this.codeTest;
      ct0.min = ts.lo * (ct0.mop !== null ? ct0.mop : ct0.design);
      ct0.max = ts.hi * ct0.design;
      // The relief devices that protect the tested part: each relief valve or burst disc
      // whose inlet it reaches through pipes, Pipe parts and junctions. Their set pressure,
      // Pa gauge (a disc ruptures on the difference across it, its outlet at atmosphere),
      // is checked against B31.3 para. 345.5.2 when the hold ends.
      var reach = {}, todo = ks.slice();
      ks.forEach(function (k) { reach[k] = true; });
      while (todo.length) {
        var k = todo.pop();
        links.forEach(function (L) {
          if (L.kind !== 'pipe' && L.type !== 'line') return;
          var o = L.a === k ? L.b : L.b === k ? L.a : -1;
          if (o >= 0 && !reach[o] && !nodes[o].fixed) { reach[o] = true; todo.push(o); }
        });
      }
      var ctd = this.codeTest.devices;
      links.forEach(function (L) {
        if (L.kind !== 'device' || !reach[L.a]) return;
        if (L.type === 'relief') ctd.push({ id: L.id, type: 'relief', set: L.setP - self.pamb });
        else if (L.type === 'burst') ctd.push({ id: L.id, type: 'burst', set: L.burstDp });
      });
    }

    this.dyn = nodes.filter(function (n) { return !n.fixed; }).map(function (n) { return n.index; });
    // incidence: for each node, list of [link index, sign] (+1: flow a->b enters node b)
    this.inc = nodes.map(function () { return []; });
    links.forEach(function (L) { self.inc[L.a].push([L.index, -1]); self.inc[L.b].push([L.index, 1]); });
    this.findHotSources();
  };

  // The design temperature of a rated pipe: the hottest gas source that can feed it. A
  // supply, or a heat exchanger outlet, set above 250 degF is a hot source; its gas reaches
  // every pipe it can flow to through pipes, tees, tanks and valves (a check valve forward
  // only), up to another heat exchanger, which sets its own outlet temperature. Recorded
  // as L.hot = { id, T } on each rated pipe it reaches. (The gas temperature inside a pipe
  // is not used: the pipe model is isothermal and its end volumes have no wall heat
  // capacity, so packing a line from atmosphere shows brief compression heating that
  // steel pipe in the ground would not see.)
  Network.prototype.findHotSources = function () {
    var nodes = this.nodes, links = this.links, inc = this.inc, sys = this.system, self = this;
    var starts = [];
    (sys.components || []).forEach(function (c) {
      var P = Object.assign(Comp.defaults(c.type), c.params || {}), cn = self.compNodes[c.id];
      if (c.type === 'supply' && rk(P.T) > T_B318) starts.push({ id: c.id, T: rk(P.T), k: cn.main });
      if (c.type === 'cooler' && rk(P.Tout) > T_B318) starts.push({ id: c.id, T: rk(P.Tout), k: cn.out });
    });
    starts.forEach(function (s) {
      var seen = {}, stack = [s.k];
      seen[s.k] = true;
      while (stack.length) {
        var k = stack.pop();
        if (nodes[k].fixed && k !== s.k) continue; // a vent or another supply: the gas leaves here
        inc[k].forEach(function (e) {
          var L = links[e[0]], other = e[1] < 0 ? L.b : L.a;
          if (L.type === 'cooler') return;
          if (L.type === 'check' && e[1] > 0) return; // against the arrow
          if (L.pDesign !== undefined && (!L.hot || s.T > L.hot.T)) L.hot = { id: s.id, T: s.T };
          if (!seen[other]) { seen[other] = true; stack.push(other); }
        });
      }
    });
    // Derate each pipe by the T factor for its design temperature. Above 450 degF the
    // table gives none: it keeps T = 1 and the b31.8-temp rule flags it once gas flows.
    links.forEach(function (L) {
      if (!L.hot) return;
      var Tf = Comp.tempFactor(L.hot.T * 1.8 - 459.67);
      if (Tf === null) { L.hot.beyond = true; return; }
      L.Tfac = Tf;
      L.pDesign = Comp.designPressure(L.rated, Tf) * PSI;
      L.pBuildup = Comp.allowedBuildup(L.rated, Tf) * PSI;
    });
  };

  // Device link: mass flow a -> b given pressures and frozen upstream properties.
  Network.prototype.makeDevice = function (c, P, a, b) {
    var L = { kind: 'device', type: c.type, id: c.id, a: a, b: b, lift: 0, events: [] };
    var CdA, orf = Flow.orificeFlux;
    switch (c.type) {
      case 'orifice':
        CdA = P.Cd * area(P.d);
        L.flow = function (pa, pb, A, B) { return CdA * orf(pa, pb, A, B); };
        L.liftAt = function () { return 1; };
        break;
      case 'valve': {
        var Cv = P.Cv, xT = P.xT, cvf = Flow.cvFlow;
        var x0 = P.init === 'open' ? 1 : 0, x1 = 1 - x0, t0 = P.tAct, st = Math.max(P.stroke, 1e-3);
        L.liftAt = function (t) { return t <= t0 ? x0 : t >= t0 + st ? x1 : x0 + (x1 - x0) * (t - t0) / st; };
        L.events = [t0, t0 + st]; L.ramp = [t0, t0 + st];
        L.flow = function (pa, pb, A, B, t) { var x = L.liftAt(t); return x > 0 ? x * Cv * cvf(pa, pb, A, B, xT) : 0; };
        break;
      }
      case 'check': {
        CdA = 0.8 * area(P.d);
        var crack = P.crack * PSI, band = Math.max(0.25 * crack, 2000);
        L.flow = function (pa, pb, A, B) {
          var x = soft01((pa - pb - crack) / band);
          return x > 0 ? x * CdA * orf(pa, pb, A, B) : 0;
        };
        L.liftOf = function (pa, pb) { return soft01((pa - pb - crack) / band); };
        break;
      }
      case 'regulator': {
        var Cvr = P.Cv, xTr = P.xT;
        var set = P.set * PSI, droop = P.droop / 100 * set, failAt = P.failOpenAt;
        L.events = failAt !== undefined ? [failAt] : [];
        L.Cv = Cvr; L.xT = xTr; L.setP = set; L.droopF = P.droop / 100;
        L.qr = P.qr; L.mdotRated = U.scfmToKgs(P.qr, this.system.gas || 'air');
        L.flow = function (pa, pb, A, B, t) {
          if (pa <= pb) return 0;
          var x = (failAt !== undefined && t >= failAt) ? 1 : soft01((set - pb) / droop);
          return x > 0 ? x * Cvr * Flow.cvFlow(pa, pb, A, B, xTr) : 0;
        };
        L.liftOf = function (pa, pb, t) { return (failAt !== undefined && t >= failAt) ? 1 : soft01((set - pb) / droop); };
        break;
      }
      case 'relief': {
        // sized by its rated relieving capacity (scfm of air at 10 % overpressure)
        CdA = Comp.reliefCdA(P.qr, P.set);
        var ps = P.set * PSI;
        L.qr = P.qr; L.setP = ps; L.CdA = CdA;
        L.flow = function (pa, pb, A, B) {
          if (pa <= pb) return 0;
          var x = soft01((pa - ps) / (0.1 * ps));
          return x > 0 ? x * CdA * orf(pa, pb, A, B) : 0;
        };
        L.liftOf = function (pa) { return soft01((pa - ps) / (0.1 * ps)); };
        break;
      }
      case 'line': {
        var pipe = { L: P.L * FT, D: P.D * IN, eps: P.eps * IN, K: P.K }, A = area(P.D); // L in ft
        L.area = A; L.pipe = pipe; L.volume = A * pipe.L;
        if (P.heat === 'wall') L.wallHA = H_NATURAL * Math.PI * P.D * IN * pipe.L; // inner wall area, split between the two ends
        var Pl = Comp.designPressure(P);
        if (Pl !== null) { L.rated = P; L.pDesign = Pl * PSI; L.pBuildup = Comp.allowedBuildup(P) * PSI; L.Tfac = 1; } // B31.8 design pressure and para. 845.4.1 buildup, Pa gauge
        L.flow = function (pa, pb, NA, NB) { return A * Flow.pipeFlux(pa, pb, NA, NB, pipe); };
        break;
      }
      case 'cooler': {
        CdA = 0.9 * area(P.d);
        L.setT = rk(P.Tout); // forward flow leaves at this temperature
        L.flow = function (pa, pb, A, B) { return CdA * orf(pa, pb, A, B); };
        break;
      }
      case 'burst': {
        CdA = 0.7 * area(P.d);
        L.burstDp = P.dp * PSI; L.burst = false;
        L.flow = function (pa, pb, A, B) { return L.burst ? CdA * orf(pa, pb, A, B) : 0; };
        break;
      }
      default: throw new Error('No flow model for ' + c.type);
    }
    return L;
  };

  Network.prototype.reset = function () {
    var g = this.gas, nodes = this.nodes;
    this.nodes.forEach(function (n) {
      n.rho = g.density(n.p, n.T);
      if (!n.fixed) { n.m = n.rho * n.V; }
      n.pMax = n.p; n.TMax = n.T; n.TMin = n.T;
      updateState(g, n);
    });
    this.links.forEach(function (L) {
      L.F = 0; L.burst = L.burstDp ? false : L.burst;
      L.regulating = false; L.regSince = null; L.wideOpen = false; L.chokedSince = null; L.armed = false; L.unchoked = false; L.overRated = false; L.held = 0; L.win = []; L.winStart = null;
      if (L.pDesign !== undefined) { L.pMax = L.pMaxN = Math.max(nodes[L.a].p, nodes[L.b].p); L.pMaxU = -Infinity; }
    });
    if (this.codeTest) { var ct = this.codeTest; ct.pMax = nodes[ct.k].p - this.pamb; ct.holdMin = Infinity; ct.holdMax = -Infinity; }
    this.t = 0;
    this.dt = 1e-4;
    this.steps = 0;
    this.events = [];
    this.flagged = {};
    this.history = { t: [], p: this.nodes.map(function () { return []; }), T: this.nodes.map(function () { return []; }),
      F: this.links.map(function () { return []; }) };
    this.record();
  };

  function updateState(g, n) {
    var s = g.state(n.T, n.rho);
    n.p = s.p; n.h = s.h; n.u = s.u; n.Z = s.Z; n.drhodp = s.drhodp; n.c = s.c;
  }

  Network.prototype.record = function () {
    var H = this.history;
    H.t.push(this.t);
    for (var i = 0; i < this.nodes.length; i++) { H.p[i].push(this.nodes[i].p); H.T[i].push(this.nodes[i].T); }
    for (var j = 0; j < this.links.length; j++) H.F[j].push(this.links[j].F);
  };

  // Gaussian elimination with partial pivoting; solves J x = r in place, returns x.
  function solveDense(J, r, n) {
    for (var k = 0; k < n; k++) {
      var piv = k, best = Math.abs(J[k * n + k]);
      for (var i = k + 1; i < n; i++) { var v = Math.abs(J[i * n + k]); if (v > best) { best = v; piv = i; } }
      if (best === 0) return null;
      if (piv !== k) {
        for (var c = 0; c < n; c++) { var tmp = J[k * n + c]; J[k * n + c] = J[piv * n + c]; J[piv * n + c] = tmp; }
        var tr = r[k]; r[k] = r[piv]; r[piv] = tr;
      }
      for (var i2 = k + 1; i2 < n; i2++) {
        var f = J[i2 * n + k] / J[k * n + k];
        if (f === 0) continue;
        for (var c2 = k; c2 < n; c2++) J[i2 * n + c2] -= f * J[k * n + c2];
        r[i2] -= f * r[k];
      }
    }
    for (var k2 = n - 1; k2 >= 0; k2--) {
      var s = r[k2];
      for (var c3 = k2 + 1; c3 < n; c3++) s -= J[k2 * n + c3] * r[c3];
      r[k2] = s / J[k2 * n + k2];
    }
    return r;
  }

  // Attempt one implicit step of size dt. Returns a result object or null on failure.
  Network.prototype.tryStep = function (dt) {
    var g = this.gas, nodes = this.nodes, links = this.links, dyn = this.dyn, nd = dyn.length;
    var t1 = this.t + dt;
    // frozen properties for this step
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      n.zrt = n.p / n.rho;
      n.kappa = Flow.kappaEff(g, n.p, n.T);
      n.mu = g.viscosity(n.T);
      if (!n.fixed) n.C = n.V * n.drhodp;
    }
    var col = new Int32Array(nodes.length).fill(-1);
    for (var d = 0; d < nd; d++) col[dyn[d]] = d;
    var P = new Float64Array(nodes.length);
    for (i = 0; i < nodes.length; i++) P[i] = nodes[i].p;

    var F = new Float64Array(links.length), Fa = new Float64Array(links.length), Fb = new Float64Array(links.length);
    var resid = new Float64Array(nd), J = new Float64Array(nd * nd);

    function evalFlows(withJac) {
      for (var l = 0; l < links.length; l++) {
        var L = links[l], pa = P[L.a], pb = P[L.b], A = nodes[L.a], B = nodes[L.b];
        var f0 = L.flow(pa, pb, A, B, t1);
        F[l] = f0;
        if (withJac) {
          var ha = 1e-7 * pa + 1e-3, hb = 1e-7 * pb + 1e-3;
          Fa[l] = col[L.a] >= 0 ? (L.flow(pa + ha, pb, A, B, t1) - f0) / ha : 0;
          Fb[l] = col[L.b] >= 0 ? (L.flow(pa, pb + hb, A, B, t1) - f0) / hb : 0;
        }
      }
    }
    function residNorm() {
      var sum = 0;
      for (var d = 0; d < nd; d++) {
        var k = dyn[d], n = nodes[k], r = n.C * (P[k] - n.p) / dt;
        var inc = this_inc[k];
        for (var q = 0; q < inc.length; q++) r -= inc[q][1] * F[inc[q][0]];
        resid[d] = r;
        var sc = r / (n.C * Math.max(P[k], 1e3) / dt);
        sum += sc * sc;
      }
      return Math.sqrt(sum / Math.max(nd, 1));
    }
    var this_inc = this.inc;

    var converged = nd === 0, iters = 0;
    if (nd === 0) evalFlows(false);
    for (iters = 0; iters < 50 && !converged; iters++) {
      evalFlows(true);
      var norm0 = residNorm();
      J.fill(0);
      for (d = 0; d < nd; d++) { var k = dyn[d]; J[d * nd + d] = nodes[k].C / dt; }
      for (var l = 0; l < links.length; l++) {
        var L = links[l], ca = col[L.a], cb = col[L.b];
        // F enters b with +, leaves a with - ; residual has -sum(sign*F)
        if (ca >= 0) { J[ca * nd + ca] += Fa[l]; if (cb >= 0) J[ca * nd + cb] += Fb[l]; }
        if (cb >= 0) { J[cb * nd + cb] -= Fb[l]; if (ca >= 0) J[cb * nd + ca] -= Fa[l]; }
      }
      var rhs = new Float64Array(nd);
      for (d = 0; d < nd; d++) rhs[d] = -resid[d];
      var dx = solveDense(J, rhs, nd);
      if (!dx) return null;
      // limit the step to keep pressures positive and changes moderate
      var lam = 1, maxRel = 0;
      for (d = 0; d < nd; d++) {
        var pk = P[dyn[d]], rel = Math.abs(dx[d]) / pk;
        if (rel > maxRel) maxRel = rel;
        if (dx[d] < 0 && -dx[d] > 0.6 * pk) lam = Math.min(lam, 0.6 * pk / -dx[d]);
      }
      var Pold = new Float64Array(P);
      for (var tries = 0; tries < 8; tries++) {
        for (d = 0; d < nd; d++) P[dyn[d]] = Pold[dyn[d]] + lam * dx[d];
        evalFlows(false);
        var norm1 = residNorm();
        if (norm1 < (1 - 1e-4 * lam) * norm0 || norm1 < 1e-12) break;
        lam *= 0.5;
      }
      if (maxRel * lam < 1e-9 || norm1 < 1e-11) converged = true;
    }
    if (!converged) return null;
    evalFlows(false);

    // mass update
    var mNew = new Float64Array(nodes.length);
    for (d = 0; d < nd; d++) {
      var kk = dyn[d], s = 0, incl = this.inc[kk];
      for (var q = 0; q < incl.length; q++) s += incl[q][1] * F[incl[q][0]];
      mNew[kk] = nodes[kk].m + dt * s;
      if (!(mNew[kk] > 0)) return null;
    }
    // energy: implicit enthalpy, Gauss-Seidel over the network
    var hN = new Float64Array(nodes.length);
    for (i = 0; i < nodes.length; i++) hN[i] = nodes[i].h;
    var Tamb = this.Tamb;
    function coolH(Lk, p) { // enthalpy at the exchanger outlet temperature and the receiving pressure
      if (Lk._hp !== p) { Lk._hp = p; Lk._h = g.state(Lk.setT, g.density(p, Lk.setT)).h; }
      return Lk._h;
    }
    for (var sweep = 0; sweep < 200; sweep++) {
      var change = 0;
      for (d = 0; d < nd; d++) {
        var k2 = dyn[d], n2 = nodes[k2], incl2 = this.inc[k2];
        var num = n2.m * n2.u + dt * n2.hA * (Tamb - n2.T) + P[k2] * n2.V, den = mNew[k2];
        for (var q2 = 0; q2 < incl2.length; q2++) {
          var Lk = links[incl2[q2][0]], fin = incl2[q2][1] * F[Lk.index];
          if (fin > 0) num += dt * fin * (Lk.setT && Lk.b === k2 ? coolH(Lk, P[k2]) : hN[Lk.a === k2 ? Lk.b : Lk.a]);
          else den -= dt * fin;
        }
        var hv = num / den;
        var ch = Math.abs(hv - hN[k2]);
        if (ch > change) change = ch;
        hN[k2] = hv;
      }
      if (change < 1e-6) break;
    }
    // new states
    var out = [];
    for (d = 0; d < nd; d++) {
      var k3 = dyn[d], n3 = nodes[k3];
      var rho = mNew[k3] / n3.V, u = hN[k3] - P[k3] * n3.V / mNew[k3];
      var T = g.temperature(rho, u, n3.T);
      if (!(T > 15 && T < 3000)) return null;
      out.push({ k: k3, m: mNew[k3], rho: rho, T: T });
    }
    return { out: out, F: F, iters: iters };
  };

  // Times at which the step must land exactly (valve actuation, failures).
  Network.prototype.nextBreak = function (t) {
    var nb = Infinity;
    this.links.forEach(function (L) {
      (L.events || []).forEach(function (e) { if (e > t + 1e-12 && e < nb) nb = e; });
    });
    return nb;
  };
  Network.prototype.maxDtAt = function (t) {
    var m = Infinity;
    this.links.forEach(function (L) {
      if (L.ramp && t >= L.ramp[0] - 1e-12 && t < L.ramp[1]) m = Math.min(m, (L.ramp[1] - L.ramp[0]) / 8);
    });
    return m;
  };

  // Advance to time tEnd, recording a sample every dtOut seconds.
  Network.prototype.advance = function (tEnd, dtOut, budgetMs) {
    var t0 = Date.now();
    dtOut = dtOut || 0.1;
    while (this.t < tEnd - 1e-12) {
      if (budgetMs && Date.now() - t0 > budgetMs) return false;
      var nextSample = (Math.floor(this.t / dtOut + 1e-9) + 1) * dtOut;
      var target = Math.min(tEnd, nextSample, this.nextBreak(this.t));
      var want = Math.min(this.dt, this.maxDtAt(this.t));
      var dt = Math.min(want, target - this.t), clipped = dt < want;
      var res = null, failed = false;
      for (var tries = 0; tries < 40 && !res; tries++) {
        res = this.tryStep(dt);
        if (res && !this.acceptable(res)) res = null;
        if (!res) { dt *= 0.35; failed = true; }
      }
      if (!res) throw new Error('The solver could not converge at t = ' + this.t.toFixed(3) + ' s');
      this.commit(res, dt);
      // adapt the step: grow when calm, shrink when the tank states moved a lot
      var base = (clipped && !failed) ? want : dt;
      if (failed) this.dt = dt;
      else if (this.lastChange < 0.025 && res.iters <= 12) this.dt = Math.min(base * 1.5, dtOut);
      else if (this.lastChange > 0.06) this.dt = base * 0.7;
      else this.dt = base;
      if (this.dt < 1e-7) this.dt = 1e-7;
      if (Math.abs(this.t - nextSample) < 1e-9 || this.t >= tEnd - 1e-12) this.record();
    }
    return true;
  };

  Network.prototype.acceptable = function (res) {
    var nodes = this.nodes, worst = 0;
    for (var i = 0; i < res.out.length; i++) {
      var o = res.out[i], n = nodes[o.k];
      if (n.V < 1e-4) continue; // small line volumes are stiff and handled implicitly
      var pNew = this.gas.state(o.T, o.rho).p;
      var rel = Math.abs(pNew - n.p) / Math.max(n.p, 1e3);
      var dT = Math.abs(o.T - n.T);
      worst = Math.max(worst, rel, dT / 60);
    }
    this._pendingChange = worst;
    return worst <= 0.1;
  };

  Network.prototype.commit = function (res, dt) {
    var g = this.gas, nodes = this.nodes, self = this;
    this.lastChange = this._pendingChange || 0;
    res.out.forEach(function (o) {
      var n = nodes[o.k];
      n.m = o.m; n.rho = o.rho; n.T = o.T;
      updateState(g, n);
      if (n.p > n.pMax) n.pMax = n.p;
      if (n.T > n.TMax) n.TMax = n.T;
      if (n.T < n.TMin) n.TMin = n.T;
    });
    for (var l = 0; l < this.links.length; l++) this.links[l].F = res.F[l];
    this.t += dt;
    this.steps++;
    // discrete events
    this.links.forEach(function (L) {
      if (L.burstDp && !L.burst && nodes[L.a].p - nodes[L.b].p >= L.burstDp) {
        L.burst = true;
        self.events.push({ t: self.t, comp: L.id, kind: 'burst', msg: 'Burst disc ruptured' });
      }
    });
    nodes.forEach(function (n) {
      if (n.tank && n.p > n.mawp && !self.flagged[n.comp]) {
        self.flagged[n.comp] = true;
        self.events.push({ t: self.t, comp: n.comp, kind: 'overpressure', msg: 'Pressure exceeded the vessel rating' });
      }
    });
    this.trackDropout();
    this.trackRatings();
    // rated pipes: track the higher end pressure against the B31 design pressure (gauge) in
    // normal running, and against the para. 845.4.1 buildup once pressure control has failed
    var upset = this.failAt !== null && this.t >= this.failAt, ctest = this.codeTest;
    this.links.forEach(function (L) {
      if (L.pDesign === undefined) return;
      // a pipe under a B31.8 strength test is meant to go above its design pressure: the
      // test's own limits (Table 841.3.2-1) apply to it instead
      if (ctest && ctest.code === 'B31.8' && L.id === ctest.c) return;
      var p = Math.max(nodes[L.a].p, nodes[L.b].p);
      if (p > L.pMax) L.pMax = p;
      if (!upset) {
        if (p > L.pMaxN) L.pMaxN = p;
        if (p - self.pamb > L.pDesign && !self.flagged[L.id]) {
          self.flagged[L.id] = true;
          self.events.push({ t: self.t, comp: L.id, kind: 'overpressure', rule: 'b31.8-design', value: p - self.pamb, limit: L.pDesign,
            msg: 'Pressure exceeded the pipe design pressure' });
        }
      } else {
        if (p > L.pMaxU) L.pMaxU = p;
        if (p - self.pamb > L.pBuildup && !self.flagged[L.id + ':845']) {
          self.flagged[L.id + ':845'] = true;
          self.events.push({ t: self.t, comp: L.id, kind: 'overpressure', rule: 'b31.8-buildup', value: p - self.pamb, limit: L.pBuildup,
            msg: 'Pressure exceeded the allowed buildup after pressure control failed' });
        }
      }
      // gas from a source above 450 degF, beyond Table 841.1.8-1, first flows through it
      if (L.hot && L.hot.beyond && Math.abs(L.F) > 1e-6 && !self.flagged[L.id + ':T']) {
        self.flagged[L.id + ':T'] = true;
        self.events.push({ t: self.t, comp: L.id, kind: 'code', rule: 'b31.8-temp', value: L.hot.T, limit: T_B318_MAX, source: L.hot.id,
          msg: 'Gas above 450 °F flows through a rated pipe' });
      }
    });
    // a pressure test: never above its maximum, and not below its minimum during the hold
    var ct = this.codeTest;
    if (ct) {
      var t = self.t, gHi = -Infinity, gLo = Infinity, cd = ct.code === 'B31.8' ? 'b31.8' : 'b31.3';
      ct.ks.forEach(function (k) { var x = nodes[k].p - self.pamb; if (x > gHi) gHi = x; if (x < gLo) gLo = x; });
      var g = gHi;
      if (g > ct.pMax) ct.pMax = g;
      if (g > ct.max && !self.flagged['test:hi']) {
        self.flagged['test:hi'] = true;
        self.events.push({ t: t, comp: ct.c, kind: 'code', rule: cd + '-test-max', value: g, limit: ct.max,
          msg: 'Test pressure above ' + ct.hi + ' × design pressure' });
      }
      if (t >= ct.from - 1e-9 && t <= ct.to + 1e-9) {
        if (gLo < ct.holdMin) ct.holdMin = gLo;
        if (g > ct.holdMax) ct.holdMax = g;
        if (gLo < ct.min && !self.flagged['test:lo']) {
          self.flagged['test:lo'] = true;
          self.events.push({ t: t, comp: ct.c, kind: 'code', rule: cd + '-test-min', value: gLo, limit: ct.min,
            msg: 'Test pressure below the minimum during the hold' });
        }
      }
      // B31.3 para. 345.5.2: once the hold is over the test pressure is known, the highest
      // held; no relief device on the part may be set above it plus the lesser of 50 psi and 10 %.
      // B31.8 Table 841.3.2-1: the MAOP the test qualifies, the lesser of TP / factor and DP,
      // with TP the lowest pressure held.
      if (cd === 'b31.8' && t >= ct.to - 1e-9 && ct.maop === undefined && ct.holdMin < Infinity) ct.maop = Math.min(ct.holdMin / ct.lo, ct.design);
      if (cd === 'b31.3' && t >= ct.to - 1e-9 && !self.flagged['test:relief'] && ct.holdMax > -Infinity) {
        self.flagged['test:relief'] = true;
        var tp = ct.holdMax, lim = tp + Math.min(RELIEF.margin_psi * PSI, RELIEF.margin_fraction_of_tp * tp);
        ct.tp = tp; ct.reliefMax = lim;
        ct.devices.forEach(function (d) {
          if (d.set > lim) self.events.push({ t: t, comp: d.id, kind: 'code', rule: 'b31.3-relief-set', value: d.set, limit: lim, tp: tp, device: d.type,
            msg: 'Relief device set above the test pressure plus the lesser of 50 psi and 10 %' });
        });
      }
    }
  };

  // Where a finite supply stops being useful downstream. A regulator that had been
  // throttling and then goes wide open can no longer hold its set pressure: its inlet has
  // fallen too low. An orifice or valve that had been choked for a while and then unchokes
  // no longer sets the flow on its own: the downstream pressure now matters. Each is
  // recorded once, with the inlet pressure at that moment. (Start-up does not count: a
  // regulator is wide open while it charges its outlet line, and a port starts unchoked.)
  Network.prototype.trackDropout = function () {
    var nodes = this.nodes, self = this, t = this.t, g = this.gas;
    this.links.forEach(function (L) {
      if (L.kind !== 'device') return;
      var A = nodes[L.a], B = nodes[L.b], fwd = L.F > 1e-9 && A.p > B.p;
      if (L.type === 'regulator') {
        var failed = L.events.length && t >= L.events[0];
        if (!fwd || failed || L.wideOpen) return;
        var x = L.liftOf(A.p, B.p, t);
        if (x < 0.95) { if (L.regSince === null) L.regSince = t; if (t - L.regSince >= 0.5) L.regulating = true; }
        else L.regSince = null;
        if (L.regulating && x >= 0.995) {
          L.wideOpen = true;
          self.events.push({ t: t, comp: L.id, kind: 'wideopen', p: A.p,
            msg: 'Regulator went wide open: its inlet can no longer hold the set pressure' });
        }
        return;
      }
      if (L.type !== 'orifice' && L.type !== 'valve') return;
      if (L.unchoked || (L.liftAt && L.liftAt(t) <= 0)) return;
      var rc = fwd ? Flow.criticalRatio(Flow.kappaEff(g, A.p, A.T)) : 1, r = fwd ? B.p / A.p : 1;
      if (fwd && r <= rc) {
        if (L.chokedSince === null) L.chokedSince = t;
        if (t - L.chokedSince >= 0.5) L.armed = true;
      } else {
        L.chokedSince = null;
        if (L.armed && r > rc + 0.005) {
          L.unchoked = true;
          self.events.push({ t: t, comp: L.id, kind: 'unchoke', p: A.p,
            msg: 'Unchoked: the flow now depends on the downstream pressure' });
        }
      }
    });
  };

  // Data-sheet ratings. A regulator is past its rating when it passes more than its rated
  // flow while it is regulating (a scripted failure does not count). A relief valve is past
  // its rated capacity when its inlet climbs above 110 % of set (ASME VIII UG-125: the
  // capacity is stamped at 10 % overpressure). A value counts only once it has held for
  // 0.2 s (the lowest value over a sliding 0.2 s window), so a start-up surge of a few
  // milliseconds is not a rating; each part is reported once.
  var HOLD = 0.2;
  Network.prototype.trackRatings = function () {
    var nodes = this.nodes, self = this, t = this.t;
    this.links.forEach(function (L) {
      if (L.kind !== 'device' || (L.type !== 'regulator' && L.type !== 'relief')) return;
      if (L.type === 'regulator' && L.events.length && t >= L.events[0]) return;
      var val = L.type === 'regulator' ? L.F : nodes[L.a].p;
      // sliding-window minimum (monotonic deque of [t, value])
      var q = L.win || (L.win = []);
      while (q.length && q[q.length - 1][1] >= val) q.pop();
      q.push([t, val]);
      if (L.winStart === null || L.winStart === undefined) L.winStart = t;
      while (q.length > 1 && q[0][0] < t - HOLD) q.shift();
      if (t - L.winStart < HOLD) return;
      var held = q[0][1];
      if (held > L.held) L.held = held;
      var limit = L.type === 'regulator' ? L.mdotRated : 1.1 * L.setP;
      if (!L.overRated && held > limit * 1.002) {
        L.overRated = true;
        self.events.push({ t: t, comp: L.id, kind: 'overrated', type: L.type, val: held,
          msg: L.type === 'regulator' ? 'Regulator flow exceeded its rated flow' : 'Relief inlet passed 110 % of set: more than its rated capacity' });
      }
    });
  };

  /* ---------- finite supplies: inventory and usable gas ---------- */

  // The devices that decide how far a rack can blow down: the first regulator, orifice or
  // open valve on each path out of it, reached through pipes, tees, check valves and
  // exchangers. A tank on the way ends the path (it is a buffer of its own).
  Network.prototype.governors = function (id) {
    var cn = this.compNodes[id]; if (!cn || cn.main === undefined) return [];
    var nodes = this.nodes, links = this.links, inc = this.inc, seen = {}, out = [], queue = [cn.main];
    seen[cn.main] = true;
    while (queue.length) {
      var k = queue.shift();
      inc[k].forEach(function (e) {
        var L = links[e[0]], other = L.a === k ? L.b : L.a;
        if (L.kind === 'device' && (L.type === 'regulator' || L.type === 'orifice' || L.type === 'valve')) {
          if (L.a === k && out.indexOf(L) < 0) out.push(L);
          return;
        }
        if (L.kind === 'device' && L.type !== 'line' && L.type !== 'check' && L.type !== 'cooler') return;
        if (L.kind === 'device' && L.a !== k) return; // devices are crossed in their flow direction only
        if (seen[other] || nodes[other].fixed || nodes[other].tank || nodes[other].rack) return;
        seen[other] = true; queue.push(other);
      });
    }
    return out;
  };

  // Inlet pressure a governor needs at its present flow:
  //   regulator: to pass that flow wide open with its outlet still at set x (1 - droop)
  //   orifice / valve: to stay choked against its present outlet pressure, p_out / r*
  Network.prototype.needIn = function (L, pa, pb, Ta, mdot, t) {
    var g = this.gas;
    if (L.type === 'regulator') {
      if (L.events.length && t >= L.events[0]) return null; // a scripted failure is not a supply limit
      var pOut = L.setP * (1 - L.droopF);
      if (!(mdot > 0)) return pOut;
      var flow = function (pin) {
        var rho = g.density(pin, Ta), props = { zrt: pin / rho, kappa: Flow.kappaEff(g, pin, Ta), mu: 0 };
        return L.Cv * Flow.cvFlow(pin, pOut, props, props, L.xT);
      };
      var lo = pOut, hi = Math.max(2 * pOut, pa);
      for (var j = 0; j < 40 && flow(hi) < mdot; j++) hi *= 2;
      for (var it = 0; it < 60; it++) { var mid = 0.5 * (lo + hi); if (flow(mid) < mdot) lo = mid; else hi = mid; }
      return hi;
    }
    if (L.liftAt && L.liftAt(t) <= 0) return null;
    if (!(mdot > 0)) return null;
    return pb / Flow.criticalRatio(Flow.kappaEff(g, pa, Ta));
  };

  // Gas in a rack at sample i (default: now), in SI: total mass, the mass still usable
  // and the rack pressure below which the downstream stops being supplied. Usable gas is
  // what lies above that pressure at the rack's present temperature; the line loss
  // between the rack and the governor is added to the governor's own need.
  Network.prototype.reserve = function (id, i) {
    var cn = this.compNodes[id]; if (!cn || cn.main === undefined) return null;
    var H = this.history, k = cn.main, n = this.nodes[k], g = this.gas;
    var last = H.t.length - 1; if (i === undefined || i > last) i = last;
    var p = H.p[k][i], T = H.T[k][i], t = H.t[i], m = g.density(p, T) * n.V;
    var need = null, by = null;
    this.governors(id).forEach(function (L) {
      var pa = H.p[L.a][i], pb = H.p[L.b][i], Ta = H.T[L.a][i], F = H.F[L.index][i];
      var q = this.needIn(L, pa, pb, Ta, F, t);
      if (q === null) return;
      q += Math.max(0, p - pa);
      if (need === null || q > need) { need = q; by = L; }
    }, this);
    var usable = need === null ? m : need >= p ? 0 : m - g.density(need, T) * n.V;
    return { m: m, usable: usable, pNeed: need, by: by ? by.id : null, byType: by ? by.type : null, p: p, T: T, V: n.V, bottles: n.bottles };
  };

  /* ---------- queries for the UI and missions ---------- */

  // Signed net mass flow into a node (kg/s).
  Network.prototype.netInflow = function (k, F) {
    var s = 0, inc = this.inc[k];
    for (var q = 0; q < inc.length; q++) s += inc[q][1] * (F ? F[inc[q][0]] : this.links[inc[q][0]].F);
    return s;
  };

  // Probe: time series {t, v} for a quantity on a component or pipe.
  // qty: 'p' | 'T' | 'mdot' | 'pin' | 'pout' | 'm'
  Network.prototype.series = function (id, qty) {
    var H = this.history, cn = this.compNodes[id], self = this;
    var sc = this.compById[id];
    if (sc && Comp.isSensor(sc.type)) return this.sensorSeries(sc);
    if (qty === 'mdot') {
      var li = this.compLink[id] !== undefined ? this.compLink[id] : this.pipeLink[id];
      if (li !== undefined) return H.F[li];
      if (cn && cn.main !== undefined) {
        // boundary or volume: net flow out of a supply, into a vent, into a tank
        var k = cn.main, sgn = this.compById[id].type === 'supply' || this.compById[id].type === 'rack' ? -1 : 1; // supplies and racks report flow out
        return H.t.map(function (_, s) {
          var v = 0; self.inc[k].forEach(function (e) { v += e[1] * H.F[e[0]][s]; });
          return sgn * v;
        });
      }
      return null;
    }
    if (!cn) {
      // a pipe: report its upstream end
      var pl = this.pipeLink[id];
      if (pl === undefined) return null;
      var L = this.links[pl];
      return (qty === 'T' ? H.T : H.p)[L.a];
    }
    var node = cn.main !== undefined ? cn.main : (qty === 'pout' ? cn.out : cn.in);
    if (qty === 'T') return H.T[node];
    return H.p[node];
  };

  // Instrument readings (SI units). A sensor that is not attached reads nothing.
  Network.prototype.sensorSeries = function (c) {
    var at = c.at, H = this.history, qty = Comp.CATALOG[c.type].qty;
    if (!at || !Comp.canAttach(c.type, at, this.system)) return null;
    if (at.pipe) {
      var li = this.pipeLink[at.pipe]; if (li === undefined) return null;
      var L = this.links[li];
      if (qty === 'mdot') return H.F[li];
      if (qty === 'p') {
        // isothermal friction profile: p(x)^2 falls linearly along the pipe
        return H.t.map(function (_, s) { var a = H.p[L.a][s], b = H.p[L.b][s]; return Math.sqrt(0.5 * (a * a + b * b)); });
      }
      return H.t.map(function (_, s) { return H.T[H.F[li][s] >= 0 ? L.a : L.b][s]; });
    }
    if (qty === 'mdot') return this.series(at.c, 'mdot');
    var k = this.sensorNode(c.id);
    if (k === null) return null;
    return (qty === 'T' ? H.T : H.p)[k];
  };

  // Node index a pressure or temperature sensor sits on (null for pipe or flow sensors).
  Network.prototype.sensorNode = function (id) {
    var c = this.compById[id];
    if (!c || !c.at || c.at.pipe || Comp.CATALOG[c.type].qty === 'mdot') return null;
    var cn = this.compNodes[c.at.c];
    if (!cn) return null;
    return cn.main !== undefined ? cn.main : cn[c.at.p || 'in'];
  };

  Network.prototype.nodeOf = function (id, port) {
    var cn = this.compNodes[id];
    if (!cn) return null;
    return this.nodes[cn.main !== undefined ? cn.main : cn[port || 'in']];
  };

  var api = { Network: Network, BAR: BAR, K0: K0 };
  if (isNode) module.exports = api;
  else root.GSNetwork = api;
})(this);
