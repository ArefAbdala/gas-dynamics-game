/*
 * Quasi-one-dimensional compressible Euler solver.
 *
 *   d(qA)/dt + d(F A)/dx = [0, p dA/dx, 0]^T
 *   q = [rho, rho u, E],  F = [rho u, rho u^2 + p, u (E + p)]
 *
 * Finite volume, HLLC Riemann solver, MUSCL reconstruction of primitive
 * variables with the van Albada limiter, SSP-RK2 time integration.
 * Non-dimensional: R = 1, so T = p / rho.
 *
 * Boundary conditions:
 *   'nozzle'       - subsonic reservoir inlet (p0, T0) + back-pressure outlet
 *                    (pressure imposed when the exit is subsonic).
 *   'transmissive' - zero-gradient at both ends (shock tube).
 */
(function (root) {
  'use strict';

  var NG = 2; // ghost cells per side

  function Solver(opts) {
    opts = opts || {};
    this.n = opts.n || 200;
    this.g = opts.gamma || 1.4;
    this.cfl = opts.cfl || 0.8;
    this.dx = 1 / this.n;
    var N = this.n + 2 * NG;
    this.N = N;
    this.rho = new Float64Array(N); this.mom = new Float64Array(N); this.E = new Float64Array(N);
    this.r0 = new Float64Array(N); this.m0 = new Float64Array(N); this.e0 = new Float64Array(N);
    this.kr = new Float64Array(N); this.km = new Float64Array(N); this.ke = new Float64Array(N);
    this.wr = new Float64Array(N); this.wu = new Float64Array(N); this.wp = new Float64Array(N);
    this.fr = new Float64Array(this.n + 1); this.fm = new Float64Array(this.n + 1); this.fe = new Float64Array(this.n + 1);
    this.Af = new Float64Array(this.n + 1);
    this.Ac = new Float64Array(this.n);
    this.xc = new Float64Array(this.n);
    for (var i = 0; i < this.n; i++) this.xc[i] = (i + 0.5) * this.dx;
    this.bc = opts.bc || { type: 'transmissive' };
    this.t = 0; this.steps = 0; this.residual = Infinity;
    this._flux = new Float64Array(3);
    this.setArea(opts.area || function () { return 1; });
  }

  Solver.prototype.setArea = function (fn) {
    for (var k = 0; k <= this.n; k++) this.Af[k] = fn(k * this.dx);
    for (var i = 0; i < this.n; i++) this.Ac[i] = fn(this.xc[i]);
    var it = 0;
    for (var j = 1; j < this.n; j++) if (this.Ac[j] < this.Ac[it]) it = j;
    this.throatIndex = it;
  };

  // init(fn) with fn(x) -> {rho, u, p}
  Solver.prototype.init = function (fn) {
    var g = this.g;
    for (var i = 0; i < this.n; i++) {
      var s = fn(this.xc[i]), c = i + NG;
      this.rho[c] = s.rho; this.mom[c] = s.rho * s.u;
      this.E[c] = s.p / (g - 1) + 0.5 * s.rho * s.u * s.u;
    }
    this.t = 0; this.steps = 0; this.residual = Infinity;
  };

  Solver.prototype.applyBC = function (rho, mom, E) {
    var g = this.g, n = this.n, bc = this.bc, k;
    var first = NG, last = n + NG - 1;
    if (bc.type === 'nozzle') {
      // Inlet: extrapolate velocity, impose stagnation p0, T0.
      var cp = g / (g - 1);
      var u = Math.max(0, mom[first] / rho[first]);
      var uStar = Math.sqrt(2 * g / (g + 1) * bc.T0);
      if (u > uStar) u = uStar;
      var T = bc.T0 - u * u / (2 * cp);
      var p = bc.p0 * Math.pow(T / bc.T0, g / (g - 1));
      var r = p / T;
      for (k = 0; k < NG; k++) {
        rho[k] = r; mom[k] = r * u; E[k] = p / (g - 1) + 0.5 * r * u * u;
      }
      // Outlet: subsonic -> impose back pressure; supersonic -> extrapolate.
      var re = rho[last], ue = mom[last] / re;
      var pe = (g - 1) * (E[last] - 0.5 * re * ue * ue);
      var ae = Math.sqrt(g * Math.max(pe, 1e-12) / re);
      if (ue < ae) pe = bc.pb;
      for (k = 1; k <= NG; k++) {
        var c = last + k;
        rho[c] = re; mom[c] = re * ue; E[c] = pe / (g - 1) + 0.5 * re * ue * ue;
      }
    } else {
      for (k = 0; k < NG; k++) {
        rho[k] = rho[first]; mom[k] = mom[first]; E[k] = E[first];
        rho[last + 1 + k] = rho[last]; mom[last + 1 + k] = mom[last]; E[last + 1 + k] = E[last];
      }
    }
  };

  // van Albada limiter: smooth (differentiable), so steady states with
  // stationary shocks converge instead of settling into a limit cycle.
  function limiter(a, b) {
    var ab = a * b;
    return ab > 0 ? ab * (a + b) / (a * a + b * b + 1e-12) : 0;
  }

  // HLLC flux (Toro), result into out[0..2].
  function hllc(rL, uL, pL, rR, uR, pR, g, out) {
    var aL = Math.sqrt(g * pL / rL), aR = Math.sqrt(g * pR / rR);
    var EL = pL / (g - 1) + 0.5 * rL * uL * uL;
    var ER = pR / (g - 1) + 0.5 * rR * uR * uR;
    var SL = Math.min(uL - aL, uR - aR);
    var SR = Math.max(uL + aL, uR + aR);
    if (SL >= 0) {
      out[0] = rL * uL; out[1] = rL * uL * uL + pL; out[2] = uL * (EL + pL); return;
    }
    if (SR <= 0) {
      out[0] = rR * uR; out[1] = rR * uR * uR + pR; out[2] = uR * (ER + pR); return;
    }
    var SM = (pR - pL + rL * uL * (SL - uL) - rR * uR * (SR - uR)) /
      (rL * (SL - uL) - rR * (SR - uR));
    var r, u, p, E, S, c;
    if (SM >= 0) { r = rL; u = uL; p = pL; E = EL; S = SL; }
    else { r = rR; u = uR; p = pR; E = ER; S = SR; }
    c = r * (S - u) / (S - SM);
    var us0 = c, us1 = c * SM, us2 = c * (E / r + (SM - u) * (SM + p / (r * (S - u))));
    out[0] = r * u + S * (us0 - r);
    out[1] = r * u * u + p + S * (us1 - r * u);
    out[2] = u * (E + p) + S * (us2 - E);
  }

  Solver.prototype.rhs = function (rho, mom, E) {
    var g = this.g, n = this.n, N = this.N, i, k;
    this.applyBC(rho, mom, E);
    var wr = this.wr, wu = this.wu, wp = this.wp;
    for (i = 0; i < N; i++) {
      wr[i] = rho[i]; wu[i] = mom[i] / rho[i];
      wp[i] = (g - 1) * (E[i] - 0.5 * mom[i] * wu[i]);
    }
    var out = this._flux;
    for (k = 0; k <= n; k++) {
      var iL = k + NG - 1, iR = k + NG;
      var drL = limiter(wr[iL] - wr[iL - 1], wr[iL + 1] - wr[iL]);
      var duL = limiter(wu[iL] - wu[iL - 1], wu[iL + 1] - wu[iL]);
      var dpL = limiter(wp[iL] - wp[iL - 1], wp[iL + 1] - wp[iL]);
      var drR = limiter(wr[iR] - wr[iR - 1], wr[iR + 1] - wr[iR]);
      var duR = limiter(wu[iR] - wu[iR - 1], wu[iR + 1] - wu[iR]);
      var dpR = limiter(wp[iR] - wp[iR - 1], wp[iR + 1] - wp[iR]);
      var rL = wr[iL] + 0.5 * drL, uL = wu[iL] + 0.5 * duL, pL = wp[iL] + 0.5 * dpL;
      var rR = wr[iR] - 0.5 * drR, uR = wu[iR] - 0.5 * duR, pR = wp[iR] - 0.5 * dpR;
      if (rL <= 0 || pL <= 0 || rR <= 0 || pR <= 0) { // first-order fallback
        rL = wr[iL]; uL = wu[iL]; pL = wp[iL]; rR = wr[iR]; uR = wu[iR]; pR = wp[iR];
      }
      hllc(rL, uL, pL, rR, uR, pR, g, out);
      var a = this.Af[k];
      this.fr[k] = out[0] * a; this.fm[k] = out[1] * a; this.fe[k] = out[2] * a;
    }
    var dx = this.dx;
    for (i = 0; i < n; i++) {
      var c = i + NG, vol = dx * this.Ac[i];
      this.kr[c] = -(this.fr[i + 1] - this.fr[i]) / vol;
      this.km[c] = (-(this.fm[i + 1] - this.fm[i]) + wp[c] * (this.Af[i + 1] - this.Af[i])) / vol;
      this.ke[c] = -(this.fe[i + 1] - this.fe[i]) / vol;
    }
  };

  Solver.prototype.maxDt = function () {
    var g = this.g, smax = 1e-12;
    for (var i = NG; i < this.n + NG; i++) {
      var u = this.mom[i] / this.rho[i];
      var p = (g - 1) * (this.E[i] - 0.5 * this.mom[i] * u);
      var s = Math.abs(u) + Math.sqrt(g * Math.max(p, 1e-12) / this.rho[i]);
      if (s > smax) smax = s;
    }
    return this.cfl * this.dx / smax;
  };

  // One SSP-RK2 step. dtLimit optionally caps the step (to land on a time).
  Solver.prototype.step = function (dtLimit) {
    var dt = this.maxDt();
    if (dtLimit !== undefined && dtLimit < dt) dt = dtLimit;
    if (!(dt > 0)) return 0;
    var a = NG, b = this.n + NG, i, g = this.g;
    var rho = this.rho, mom = this.mom, E = this.E;
    this.r0.set(rho); this.m0.set(mom); this.e0.set(E);

    this.rhs(rho, mom, E);
    for (i = a; i < b; i++) {
      rho[i] += dt * this.kr[i]; mom[i] += dt * this.km[i]; E[i] += dt * this.ke[i];
    }
    this.rhs(rho, mom, E);
    var res = 0;
    for (i = a; i < b; i++) {
      rho[i] = 0.5 * (this.r0[i] + rho[i] + dt * this.kr[i]);
      mom[i] = 0.5 * (this.m0[i] + mom[i] + dt * this.km[i]);
      E[i] = 0.5 * (this.e0[i] + E[i] + dt * this.ke[i]);
      // positivity floors
      if (rho[i] < 1e-8) rho[i] = 1e-8;
      var ke = 0.5 * mom[i] * mom[i] / rho[i];
      if (E[i] - ke < 1e-8 / (g - 1)) E[i] = ke + 1e-8 / (g - 1);
      var d = (rho[i] - this.r0[i]) / dt;
      res += d * d;
    }
    this.residual = Math.sqrt(res / this.n);
    this.t += dt; this.steps++;
    return dt;
  };

  Solver.prototype.run = function (steps) { for (var s = 0; s < steps; s++) this.step(); };

  // March to steady state; returns true when the residual drops below tol.
  Solver.prototype.runToSteady = function (tol, maxSteps) {
    tol = tol || 1e-5; maxSteps = maxSteps || 100000;
    for (var s = 0; s < maxSteps; s++) {
      this.step();
      if (this.steps > 200 && this.residual < tol) return true;
    }
    return false;
  };

  Solver.prototype.runToTime = function (tEnd) {
    while (this.t < tEnd - 1e-12) this.step(tEnd - this.t);
  };

  // Primitive variables on interior cells.
  Solver.prototype.primitives = function () {
    var n = this.n, g = this.g;
    var out = {
      x: this.xc, A: this.Ac,
      rho: new Float64Array(n), u: new Float64Array(n), p: new Float64Array(n),
      M: new Float64Array(n), T: new Float64Array(n)
    };
    for (var i = 0; i < n; i++) {
      var c = i + NG, r = this.rho[c], u = this.mom[c] / r;
      var p = (g - 1) * (this.E[c] - 0.5 * r * u * u);
      out.rho[i] = r; out.u[i] = u; out.p[i] = p; out.T[i] = p / r;
      out.M[i] = u / Math.sqrt(g * Math.max(p, 1e-12) / r);
    }
    return out;
  };

  // Engineering read-outs for the game. pAmb: ambient pressure for thrust.
  Solver.prototype.metrics = function (pAmb) {
    var w = this.primitives(), n = this.n, i;
    var it = this.throatIndex;
    var maxM = 0, mdot = 0;
    for (i = 0; i < n; i++) {
      if (w.M[i] > maxM) maxM = w.M[i];
      mdot += w.rho[i] * w.u[i] * w.A[i];
    }
    mdot /= n;
    // normal shock: Mach drops through 1 downstream of the throat
    var shockX = null;
    for (i = it + 1; i < n; i++) {
      if (w.M[i - 1] >= 1 && w.M[i] < 1) {
        var f = (w.M[i - 1] - 1) / (w.M[i - 1] - w.M[i]);
        shockX = w.x[i - 1] + f * this.dx;
        break;
      }
    }
    var e = n - 1;
    var mdotExit = w.rho[e] * w.u[e] * w.A[e];
    var thrust = mdotExit * w.u[e] + (w.p[e] - (pAmb || 0)) * w.A[e];
    return {
      throatMach: w.M[it], exitMach: w.M[e], exitPressure: w.p[e], maxMach: maxM,
      massFlow: mdot, shockX: shockX, thrust: thrust, prim: w
    };
  };

  // Rightmost pressure discontinuity (shock-tube shock position).
  // Returns null once the shock has left the domain.
  // Works locally (foot of the jump, then the plateau just behind it) so a
  // strong expansion fan crossing the diaphragm cannot be mistaken for it.
  Solver.prototype.shockFront = function (xFrom, pRight) {
    var w = this.primitives(), n = this.n, i, foot = -1;
    var rise = pRight * 1.02;
    if (w.p[n - 1] > rise) return null;               // already at/through the outlet
    for (i = n - 1; i >= 0; i--) if (w.p[i] > rise) { foot = i; break; }
    if (foot < 0 || w.x[foot] < xFrom) return xFrom;   // nothing has moved yet
    var behind = Math.max(0, foot - 8);                // shock is ~3-4 cells wide
    var thr = 0.5 * (pRight + w.p[behind]);
    for (i = foot + 1; i > behind; i--) {
      if (w.p[i - 1] >= thr && w.p[i] < thr) {
        return w.x[i - 1] + (w.p[i - 1] - thr) / (w.p[i - 1] - w.p[i]) * this.dx;
      }
    }
    return w.x[foot];
  };

  var api = { Solver: Solver, hllc: hllc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GDSolver = api;
})(this);
