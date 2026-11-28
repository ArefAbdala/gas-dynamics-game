/*
 * Exact / analytical gas-dynamics relations (calorically perfect gas).
 * Non-dimensional units: gas constant R = 1, reservoir p0 = 1, T0 = 1.
 *
 * Classic script that also works as a CommonJS module (for Node tests).
 */
(function (root) {
  'use strict';

  var DEFAULT_GAMMA = 1.4;

  /* ---------- nozzle geometry (shared by solver, analytic and game) ---------- */

  // Smooth converging-diverging duct: cosine blends, zero slope at inlet,
  // throat and exit. x in [0, 1].
  function makeNozzleArea(geom) {
    var aIn = geom.aIn, aT = geom.aThroat, aE = geom.aExit, xt = geom.xThroat;
    return function (x) {
      if (x <= xt) {
        var s = x / xt;
        return aT + (aIn - aT) * 0.5 * (1 + Math.cos(Math.PI * s));
      }
      var s2 = (x - xt) / (1 - xt);
      return aT + (aE - aT) * 0.5 * (1 - Math.cos(Math.PI * s2));
    };
  }

  /* ---------- isentropic relations ---------- */

  function tRatio(M, g) { g = g || DEFAULT_GAMMA; return 1 / (1 + 0.5 * (g - 1) * M * M); }
  function pRatio(M, g) { g = g || DEFAULT_GAMMA; return Math.pow(tRatio(M, g), g / (g - 1)); }
  function rhoRatio(M, g) { g = g || DEFAULT_GAMMA; return Math.pow(tRatio(M, g), 1 / (g - 1)); }

  // Mach number from static/stagnation pressure ratio p/p0 (isentropic).
  function machFromPressureRatio(pp0, g) {
    g = g || DEFAULT_GAMMA;
    if (pp0 >= 1) return 0;
    return Math.sqrt(2 / (g - 1) * (Math.pow(1 / pp0, (g - 1) / g) - 1));
  }

  // A/A* as a function of Mach number.
  function areaMachRatio(M, g) {
    g = g || DEFAULT_GAMMA;
    var e = (g + 1) / (2 * (g - 1));
    return (1 / M) * Math.pow((2 / (g + 1)) * (1 + 0.5 * (g - 1) * M * M), e);
  }

  // Inverse of the area-Mach relation by bisection on the chosen branch.
  function machFromAreaRatio(ar, supersonic, g) {
    g = g || DEFAULT_GAMMA;
    if (ar <= 1) return 1;
    var lo, hi;
    if (supersonic) { lo = 1; hi = 50; } else { lo = 1e-9; hi = 1; }
    for (var i = 0; i < 100; i++) {
      var mid = 0.5 * (lo + hi);
      var f = areaMachRatio(mid, g) - ar;
      // subsonic branch: A/A* decreases with M; supersonic: increases
      if ((f > 0) === supersonic) hi = mid; else lo = mid;
    }
    return 0.5 * (lo + hi);
  }

  /* ---------- normal shock ---------- */

  function normalShock(M1, g) {
    g = g || DEFAULT_GAMMA;
    var m2 = M1 * M1;
    if (M1 <= 1) return { M2: M1, p2p1: 1, rho2rho1: 1, T2T1: 1, p02p01: 1 };
    var M2 = Math.sqrt((1 + 0.5 * (g - 1) * m2) / (g * m2 - 0.5 * (g - 1)));
    var p2p1 = 1 + 2 * g / (g + 1) * (m2 - 1);
    var rho2rho1 = (g + 1) * m2 / ((g - 1) * m2 + 2);
    var p02p01 = Math.pow(rho2rho1, g / (g - 1)) *
      Math.pow((g + 1) / (2 * g * m2 - (g - 1)), 1 / (g - 1));
    return { M2: M2, p2p1: p2p1, rho2rho1: rho2rho1, T2T1: p2p1 / rho2rho1, p02p01: p02p01 };
  }

  /* ---------- choked mass flow (R = 1) ---------- */

  function chokedMassFlow(aThroat, p0, T0, g) {
    g = g || DEFAULT_GAMMA; p0 = p0 || 1; T0 = T0 || 1;
    return aThroat * p0 / Math.sqrt(T0) * Math.sqrt(g) *
      Math.pow(2 / (g + 1), (g + 1) / (2 * (g - 1)));
  }

  /* ---------- steady quasi-1D nozzle solution for a given back pressure ---------- */

  function nozzleCriticalPressures(geom, g) {
    g = g || DEFAULT_GAMMA;
    var r = geom.aExit / geom.aThroat;
    var meSub = machFromAreaRatio(r, false, g);
    var meSup = machFromAreaRatio(r, true, g);
    var peSub = pRatio(meSub, g);
    var peSup = pRatio(meSup, g);
    var peShockAtExit = peSup * normalShock(meSup, g).p2p1;
    return { meSub: meSub, meSup: meSup, peSub: peSub, peSup: peSup, peShockAtExit: peShockAtExit };
  }

  // Everything below is relative to reservoir conditions (p0 = 1).
  function nozzleSolution(geom, pb, g, nPts) {
    g = g || DEFAULT_GAMMA; nPts = nPts || 200;
    var area = makeNozzleArea(geom);
    var At = geom.aThroat, Ae = geom.aExit, xt = geom.xThroat;
    var crit = nozzleCriticalPressures(geom, g);
    var x = [], M = [], p = [];
    var i, xi;
    for (i = 0; i < nPts; i++) x.push((i + 0.5) / nPts);

    var regime, shockX = null, mdot;

    function exitPressureForShock(xs) {
      var M1 = machFromAreaRatio(area(xs) / At, true, g);
      var p02 = normalShock(M1, g).p02p01;
      var Me = machFromAreaRatio(Ae / (At / p02), false, g);
      return p02 * pRatio(Me, g);
    }

    if (pb >= crit.peSub) {
      var Me = machFromPressureRatio(pb, g);
      var aStar = Me > 0 ? Ae / areaMachRatio(Me, g) : Infinity;
      for (i = 0; i < nPts; i++) {
        var m = isFinite(aStar) ? machFromAreaRatio(area(x[i]) / aStar, false, g) : 0;
        M.push(m); p.push(pRatio(m, g));
      }
      regime = pb - crit.peSub < 1e-6 ? 'choked, shock-free' : 'subsonic (not choked)';
      mdot = isFinite(aStar) ? chokedMassFlow(aStar, 1, 1, g) : 0;
    } else if (pb > crit.peShockAtExit) {
      var lo = xt, hi = 1;
      for (i = 0; i < 80; i++) {
        var mid = 0.5 * (lo + hi);
        if (exitPressureForShock(mid) > pb) lo = mid; else hi = mid;
      }
      shockX = 0.5 * (lo + hi);
      var M1 = machFromAreaRatio(area(shockX) / At, true, g);
      var p02 = normalShock(M1, g).p02p01;
      var aStar2 = At / p02;
      for (i = 0; i < nPts; i++) {
        xi = x[i];
        var mm;
        if (xi <= xt) { mm = machFromAreaRatio(area(xi) / At, false, g); M.push(mm); p.push(pRatio(mm, g)); }
        else if (xi < shockX) { mm = machFromAreaRatio(area(xi) / At, true, g); M.push(mm); p.push(pRatio(mm, g)); }
        else { mm = machFromAreaRatio(area(xi) / aStar2, false, g); M.push(mm); p.push(p02 * pRatio(mm, g)); }
      }
      regime = 'normal shock inside nozzle';
      mdot = chokedMassFlow(At, 1, 1, g);
    } else {
      for (i = 0; i < nPts; i++) {
        xi = x[i];
        var ms = machFromAreaRatio(area(xi) / At, xi > xt, g);
        M.push(ms); p.push(pRatio(ms, g));
      }
      var rel = (pb - crit.peSup) / crit.peSup;
      if (Math.abs(rel) < 0.02) regime = 'perfectly expanded';
      else if (rel > 0) regime = 'overexpanded (shocks outside)';
      else regime = 'underexpanded (expansion outside)';
      mdot = chokedMassFlow(At, 1, 1, g);
    }
    return {
      x: x, M: M, p: p, regime: regime, shockX: shockX, mdot: mdot,
      exitMach: M[nPts - 1], exitPressure: p[nPts - 1], critical: crit
    };
  }

  // Back pressure that puts the normal shock at xs (inverse problem).
  function backPressureForShockAt(geom, xs, g) {
    g = g || DEFAULT_GAMMA;
    var area = makeNozzleArea(geom);
    var M1 = machFromAreaRatio(area(xs) / geom.aThroat, true, g);
    var p02 = normalShock(M1, g).p02p01;
    var Me = machFromAreaRatio(geom.aExit / (geom.aThroat / p02), false, g);
    return p02 * pRatio(Me, g);
  }

  /* ---------- exact Riemann solver (Toro, ch. 4) ---------- */

  function exactRiemann(L, R, g) {
    g = g || DEFAULT_GAMMA;
    var aL = Math.sqrt(g * L.p / L.rho), aR = Math.sqrt(g * R.p / R.rho);

    function fK(p, s, a) {
      if (p > s.p) {
        var A = 2 / ((g + 1) * s.rho), B = (g - 1) / (g + 1) * s.p;
        var q = Math.sqrt(A / (p + B));
        return { f: (p - s.p) * q, df: q * (1 - 0.5 * (p - s.p) / (B + p)) };
      }
      var pr = p / s.p;
      return {
        f: 2 * a / (g - 1) * (Math.pow(pr, (g - 1) / (2 * g)) - 1),
        df: 1 / (s.rho * a) * Math.pow(pr, -(g + 1) / (2 * g))
      };
    }

    var du = R.u - L.u;
    var p = Math.max(1e-10, 0.5 * (L.p + R.p));
    for (var it = 0; it < 100; it++) {
      var fl = fK(p, L, aL), fr = fK(p, R, aR);
      var pNew = Math.max(1e-10, p - (fl.f + fr.f + du) / (fl.df + fr.df));
      var change = 2 * Math.abs(pNew - p) / (pNew + p);
      p = pNew;
      if (change < 1e-12) break;
    }
    var pStar = p;
    var uStar = 0.5 * (L.u + R.u) + 0.5 * (fK(pStar, R, aR).f - fK(pStar, L, aL).f);

    // Speed of the right-running shock (if the right wave is a shock).
    var rightShockSpeed = pStar > R.p
      ? R.u + aR * Math.sqrt((g + 1) / (2 * g) * pStar / R.p + (g - 1) / (2 * g))
      : null;

    function sample(xi) {
      var gm = (g - 1) / (g + 1);
      if (xi <= uStar) {
        if (pStar > L.p) {
          var SL = L.u - aL * Math.sqrt((g + 1) / (2 * g) * pStar / L.p + (g - 1) / (2 * g));
          if (xi <= SL) return { rho: L.rho, u: L.u, p: L.p };
          var r = (pStar / L.p + gm) / (gm * pStar / L.p + 1);
          return { rho: L.rho * r, u: uStar, p: pStar };
        }
        var aLs = aL * Math.pow(pStar / L.p, (g - 1) / (2 * g));
        var SHL = L.u - aL, STL = uStar - aLs;
        if (xi <= SHL) return { rho: L.rho, u: L.u, p: L.p };
        if (xi >= STL) return { rho: L.rho * Math.pow(pStar / L.p, 1 / g), u: uStar, p: pStar };
        var c = 2 / (g + 1) + gm / aL * (L.u - xi);
        return {
          rho: L.rho * Math.pow(c, 2 / (g - 1)),
          u: 2 / (g + 1) * (aL + 0.5 * (g - 1) * L.u + xi),
          p: L.p * Math.pow(c, 2 * g / (g - 1))
        };
      }
      if (pStar > R.p) {
        if (xi >= rightShockSpeed) return { rho: R.rho, u: R.u, p: R.p };
        var rr = (pStar / R.p + gm) / (gm * pStar / R.p + 1);
        return { rho: R.rho * rr, u: uStar, p: pStar };
      }
      var aRs = aR * Math.pow(pStar / R.p, (g - 1) / (2 * g));
      var SHR = R.u + aR, STR = uStar + aRs;
      if (xi >= SHR) return { rho: R.rho, u: R.u, p: R.p };
      if (xi <= STR) return { rho: R.rho * Math.pow(pStar / R.p, 1 / g), u: uStar, p: pStar };
      var c2 = 2 / (g + 1) - gm / aR * (R.u - xi);
      return {
        rho: R.rho * Math.pow(c2, 2 / (g - 1)),
        u: 2 / (g + 1) * (-aR + 0.5 * (g - 1) * R.u + xi),
        p: R.p * Math.pow(c2, 2 * g / (g - 1))
      };
    }

    return { pStar: pStar, uStar: uStar, rightShockSpeed: rightShockSpeed, sample: sample };
  }

  var api = {
    DEFAULT_GAMMA: DEFAULT_GAMMA,
    makeNozzleArea: makeNozzleArea,
    tRatio: tRatio, pRatio: pRatio, rhoRatio: rhoRatio,
    machFromPressureRatio: machFromPressureRatio,
    areaMachRatio: areaMachRatio, machFromAreaRatio: machFromAreaRatio,
    normalShock: normalShock, chokedMassFlow: chokedMassFlow,
    nozzleCriticalPressures: nozzleCriticalPressures,
    nozzleSolution: nozzleSolution, backPressureForShockAt: backPressureForShockAt,
    exactRiemann: exactRiemann
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GDAnalytic = api;
})(this);
