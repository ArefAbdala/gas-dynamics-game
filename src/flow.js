/*
 * Flow-element equations for compressible gas.
 *
 *  orificeFlux  isentropic nozzle flow through an effective area, choked or not.
 *               Real-gas effects enter through an effective isentropic exponent
 *               fitted so the choked flux equals the one found by integrating the
 *               real-gas isentrope (in the spirit of ISO 9300's real-gas C*).
 *  cvFlow       valve rated by a flow coefficient Cv (ISA-75.01.01 / IEC 60534-2-1:
 *               expansion factor Y, choked at x = F_gamma x_T).
 *  pipeFlux     compressible flow in a pipe with wall friction (isothermal pipe
 *               equation with acceleration term and friction choking; Darcy
 *               friction factor from Haaland or 64/Re).
 *
 * Node properties passed in ("props") hold the frozen stagnation state of a node:
 *   zrt = p / rho (= Z R T), kappa (effective isentropic exponent), mu (viscosity).
 * Fluxes are returned as mass flow per unit area G (kg/s/m^2), signed a -> b.
 */
(function (root) {
  'use strict';

  var Gas = (typeof module !== 'undefined' && module.exports) ? require('./gas.js') : root.GSGas;

  /* ---------- ideal nozzle functions ---------- */

  // Critical (choked) flow function psi* = G* / sqrt(p0 rho0).
  function psiStar(k) {
    return Math.sqrt(k) * Math.pow(2 / (k + 1), (k + 1) / (2 * (k - 1)));
  }
  function criticalRatio(k) { return Math.pow(2 / (k + 1), k / (k - 1)); }

  var R_LIN = 0.9995; // below this p_d/p_u we use the exact formula; above, linear in dp

  // Flow function psi(r) = G / sqrt(p0 rho0) for r = p_d / p_0 in [0, 1].
  function psi(r, k) {
    var rc = criticalRatio(k);
    if (r <= rc) return psiStar(k);
    if (r >= 1) return 0;
    if (r > R_LIN) {
      // C1 quadratic in s = 1 - r matched to the exact curve at R_LIN; it is linear
      // as s -> 0, which keeps the flow differentiable through zero.
      var s = 1 - r, s0 = 1 - R_LIN, h = 1e-7;
      var f0 = psiRaw(R_LIN, k), d0 = (psiRaw(R_LIN - h, k) - psiRaw(R_LIN + h, k)) / (2 * h);
      var b = (d0 * s0 - f0) / (s0 * s0), a = d0 - 2 * b * s0;
      return s * (a + b * s);
    }
    return psiRaw(r, k);
  }
  function psiRaw(r, k) {
    return Math.sqrt(2 * k / (k - 1) * (Math.pow(r, 2 / k) - Math.pow(r, (k + 1) / k)));
  }

  /* ---------- real-gas effective exponent ---------- */

  // Integrate the isentrope from stagnation (p0, T0) and return the real-gas
  // choked mass flux G* together with the throat (critical) pressure.
  function realChoke(gas, p0, T0) {
    var rho0 = gas.density(p0, T0), s0 = gas.state(T0, rho0), h0 = s0.h;
    var rho = rho0, T = T0, best = { G: 0, p: p0 };
    var n = 160, dr = -0.75 * rho0 / n;
    var slope = function (Tx, rx) { var s = gas.state(Tx, rx); return Tx * s.dpdT / (s.cv * rx * rx); };
    var prevG = 0, prev2G = 0;
    for (var i = 0; i < n; i++) {
      var k1 = slope(T, rho), k2 = slope(T + dr * k1, rho + dr);
      T += 0.5 * dr * (k1 + k2); rho += dr;
      var s = gas.state(T, rho), dh = h0 - s.h;
      var G = dh > 0 ? rho * Math.sqrt(2 * dh) : 0;
      if (G > best.G) best = { G: G, p: s.p };
      if (G < prevG && prevG >= prev2G && i > 2) break; // passed the maximum
      prev2G = prevG; prevG = G;
    }
    return { G: best.G, pc: best.p, rho0: rho0 };
  }

  function kappaFromPsi(ps) {
    var lo = 1.0005, hi = 3.5;
    for (var i = 0; i < 60; i++) {
      var mid = 0.5 * (lo + hi);
      if (psiStar(mid) < ps) lo = mid; else hi = mid;
    }
    return 0.5 * (lo + hi);
  }

  var LP0 = Math.log(1e3), LP1 = Math.log(1.2e8), NP = 48;
  var T0_ = 80, T1_ = 720, NT = 33;
  var tables = {};
  function buildTable(gas) {
    var tab = new Float64Array(NP * NT);
    for (var i = 0; i < NP; i++) {
      var p = Math.exp(LP0 + (LP1 - LP0) * i / (NP - 1));
      for (var j = 0; j < NT; j++) {
        var T = T0_ + (T1_ - T0_) * j / (NT - 1);
        var c = realChoke(gas, p, T);
        tab[i * NT + j] = kappaFromPsi(c.G / Math.sqrt(p * c.rho0));
      }
    }
    return tab;
  }
  // Effective isentropic exponent for nozzle flow from stagnation (p0, T0).
  function kappaEff(gas, p0, T0) {
    var tab = tables[gas.id] || (tables[gas.id] = buildTable(gas));
    var x = (Math.log(Math.max(1e3, Math.min(1.2e8, p0))) - LP0) / (LP1 - LP0) * (NP - 1);
    var y = (Math.max(T0_, Math.min(T1_, T0)) - T0_) / (T1_ - T0_) * (NT - 1);
    var i = Math.min(NP - 2, Math.floor(x)), j = Math.min(NT - 2, Math.floor(y));
    var fx = x - i, fy = y - j;
    var a = tab[i * NT + j], b = tab[(i + 1) * NT + j], c = tab[i * NT + j + 1], d = tab[(i + 1) * NT + j + 1];
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  /* ---------- upstream properties ---------- */

  // Properties of the upstream node. Near zero pressure difference they blend
  // smoothly into the mean of both ends so the flow stays C1 through flow reversal.
  function upstream(pa, pb, A, B) {
    var up = pa >= pb ? A : B;
    var x = Math.abs(pa - pb) / (2e-3 * Math.max(pa, pb));
    if (x >= 1) return up;
    var w = 0.5 * (1 - x) * (1 - x); // weight of the downstream node, 0.5 at dp = 0
    var dn = up === A ? B : A;
    return { zrt: (1 - w) * up.zrt + w * dn.zrt, kappa: (1 - w) * up.kappa + w * dn.kappa, mu: (1 - w) * up.mu + w * dn.mu };
  }

  /* ---------- orifice / valve ---------- */

  // Signed mass flux (kg/s per m^2 of effective area) from a to b.
  function orificeFlux(pa, pb, A, B) {
    if (pa === pb) return 0;
    var up = upstream(pa, pb, A, B), pu = Math.max(pa, pb), pd = Math.min(pa, pb);
    var G = Math.sqrt(pu * pu / up.zrt) * psi(pd / pu, up.kappa);
    return pa > pb ? G : -G;
  }

  /* ---------- flow coefficient Cv (ISA-75.01.01 / IEC 60534-2-1) ---------- */

  // Compressible flow through a valve rated by Cv:
  //   W = N6 Cv Y sqrt(x p1 rho1),  x = (p1 - p2) / p1,  Y = 1 - x / (3 Fg xT),
  // x limited to Fg xT (choked, Y = 2/3), Fg = kappa / 1.4. US form: N6 = 63.3 for W in
  // lb/h, p in psia, rho in lbm/ft^3. In SI (kg/s, Pa, kg/m^3) N6 becomes N6_SI.
  var N6_US = 63.3;
  var N6_SI = N6_US * 0.45359237 / 3600 / Math.sqrt(6894.757293168361 * 0.45359237 / Math.pow(0.3048, 3));
  var X_LIN = 5e-4; // below this x the flow is a C1 quadratic, linear at x -> 0 (as psi above)

  // phi(x) = Y sqrt(x), with x limited to xc = Fg xT.
  function cvPhiRaw(x, xc) { var xe = Math.min(x, xc); return Math.sqrt(xe) * (1 - xe / (3 * xc)); }
  function cvPhi(x, xc) {
    if (x <= 0) return 0;
    if (x >= X_LIN || xc <= X_LIN) return cvPhiRaw(x, xc);
    var h = 1e-9, f0 = cvPhiRaw(X_LIN, xc), d0 = (cvPhiRaw(X_LIN + h, xc) - cvPhiRaw(X_LIN - h, xc)) / (2 * h);
    var b = (d0 * X_LIN - f0) / (X_LIN * X_LIN), a = d0 - 2 * b * X_LIN;
    return x * (a + b * x);
  }
  // Choked pressure-drop ratio Fg xT for the upstream gas.
  function cvChokeX(kappa, xT) { return kappa / 1.4 * xT; }

  // Signed mass flow (kg/s) per unit Cv from a to b. Upstream density rho1 = p1 / zrt.
  function cvFlow(pa, pb, A, B, xT) {
    if (pa === pb) return 0;
    var up = upstream(pa, pb, A, B), pu = Math.max(pa, pb), pd = Math.min(pa, pb);
    var W = N6_SI * pu / Math.sqrt(up.zrt) * cvPhi((pu - pd) / pu, cvChokeX(up.kappa, xT));
    return pa > pb ? W : -W;
  }

  // Effective area C_dA (m^2) of an isentropic nozzle with the same choked flow as Cv:
  //   C_dA psi*(kappa) = N6 Cv (2/3) sqrt(Fg xT).
  function cvToArea(Cv, xT, kappa) {
    kappa = kappa || 1.4;
    return N6_SI * Cv * (2 / 3) * Math.sqrt(cvChokeX(kappa, xT)) / psiStar(kappa);
  }
  function areaToCv(CdA, xT, kappa) { return CdA / cvToArea(1, xT, kappa); }

  /* ---------- pipe friction ---------- */

  // Darcy friction factor: laminar 64/Re, turbulent Haaland, blended 2000-4000.
  function frictionFactor(Re, relRough) {
    Re = Math.max(Re, 1);
    var lam = 64 / Re;
    if (Re <= 2000) return lam;
    var t = -1.8 * Math.log10(Math.pow(relRough / 3.7, 1.11) + 6.9 / Math.max(Re, 2000));
    var turb = 1 / (t * t);
    if (Re >= 4000) return turb;
    var w = (Re - 2000) / 2000; w = w * w * (3 - 2 * w);
    return lam * (1 - w) + turb * w;
  }

  // Ratio x = p_u / p_d* at which the isothermal pipe equation reaches its maximum
  // flux (friction choking):  K + 2 ln x = x^2 - 1.
  function chokeRatio(K) {
    var x = Math.sqrt(1 + K) + 0.1;
    for (var i = 0; i < 40; i++) {
      var f = x * x - 1 - K - 2 * Math.log(x), df = 2 * x - 2 / x;
      var dx = f / df; x -= dx;
      if (x < 1.0000001) x = 1.0000001;
      if (Math.abs(dx) < 1e-12) break;
    }
    return x;
  }

  // Isothermal pipe equation (Crane TP-410 / Shapiro):
  //   p_u^2 - p_2^2 = G^2 Z R T [ f L/D + K + 2 ln(p_u / p_2) ]
  // where K holds the minor losses plus one velocity head for accelerating the gas
  // out of the upstream plenum. If p_d is below the friction-choked exit pressure
  // p_u / x, the exit pressure p_2 stays at p_u / x and the flow no longer depends on p_d.
  // pipe = {L, D, eps, K}; up = upstream props. Returns unsigned G (kg/s/m^2).
  function frictionFlux(pu, pd, up, pipe) {
    if (pu <= pd) return 0;
    var LD = pipe.L / pipe.D, rr = pipe.eps / pipe.D, Kfix = pipe.K + 1, mu = up.mu, zrt = up.zrt;
    function next(G) {
      var Kr = frictionFactor(G * pipe.D / mu, rr) * LD + Kfix;
      var x = chokeRatio(Kr), p2 = Math.max(pd, pu / x);
      return Math.sqrt((pu * pu - p2 * p2) / zrt / (Kr + 2 * Math.log(pu / p2)));
    }
    // Laminar flow (f = 64/Re) has a closed form: a quadratic in G.
    var lnr = 2 * Math.log(pu / pd), Pi = (pu * pu - pd * pd) / zrt;
    var qa = Kfix + lnr, qb = 64 * mu * LD / pipe.D;
    var Glam = 2 * Pi / (qb + Math.sqrt(qb * qb + 4 * qa * Pi));
    if (Glam * pipe.D / mu <= 2000 && pd >= pu / chokeRatio(qb / Glam + Kfix)) return Glam;
    // Otherwise: secant iteration on g(G) = next(G) - G, from a fully rough guess.
    var g0 = Math.sqrt((pu * pu - pd * pd) / zrt / (0.03 * LD + Kfix + 2 * Math.log(pu / pd)));
    var g1 = next(g0), h0 = g1 - g0;
    for (var it = 0; it < 40; it++) {
      var h1 = next(g1) - g1;
      if (Math.abs(h1) <= 1e-12 * g1) break;
      var g2 = (h1 !== h0) ? g1 - h1 * (g1 - g0) / (h1 - h0) : g1 + h1;
      if (!(g2 > 0)) g2 = 0.5 * g1;
      g0 = g1; h0 = h1; g1 = g2;
    }
    return g1;
  }

  // Signed pipe mass flux a -> b (kg/s per m^2 of bore area).
  // Turbulent flux grows like sqrt(dp), whose slope is infinite at dp = 0. Inside a
  // tiny band (2e-5 p + 5 Pa) the flux is replaced by a C1 quadratic that is linear
  // at the origin, so Newton iterations converge through flow reversal.
  function pipeFlux(pa, pb, A, B, pipe) {
    if (pa === pb) return 0;
    var up = upstream(pa, pb, A, B), pu = Math.max(pa, pb), pd = Math.min(pa, pb);
    var band = 2e-5 * pu + 5, dp = pu - pd, G;
    if (dp >= band) G = frictionFlux(pu, pd, up, pipe);
    else {
      var g0 = frictionFlux(pu, pu - band, up, pipe), h = 1e-3 * band;
      var d0 = (g0 - frictionFlux(pu, pu - band + h, up, pipe)) / h;
      var s = dp / band, b = d0 * band - g0, a = g0 - b; // G(s) = s (a + b s), G(1) = g0, G'(1) = d0 band
      G = s * (a + b * s);
    }
    return pa > pb ? G : -G;
  }

  var api = {
    psi: psi, psiStar: psiStar, criticalRatio: criticalRatio, realChoke: realChoke,
    kappaEff: kappaEff, kappaFromPsi: kappaFromPsi, orificeFlux: orificeFlux,
    N6_US: N6_US, N6_SI: N6_SI, cvPhi: cvPhi, cvChokeX: cvChokeX, cvFlow: cvFlow, cvToArea: cvToArea, areaToCv: areaToCv,
    frictionFactor: frictionFactor, chokeRatio: chokeRatio, frictionFlux: frictionFlux, pipeFlux: pipeFlux
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GSFlow = api;
})(this);
