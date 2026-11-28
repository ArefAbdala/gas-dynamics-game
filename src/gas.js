/*
 * Real-gas properties for the five working fluids.
 *
 *  - Equation of state: Peng-Robinson cubic (mass units). Captures the
 *    compressibility of high-pressure bottles (Z > 1 for He and H2, Z < 1 for O2)
 *    and the Joule-Thomson effect across throttling devices.
 *  - Ideal-gas heat capacity: cp(T) = a + bT + cT^2 + dT^3 (kJ/kmol K),
 *    the textbook fits from Cengel & Boles, Table A-2c (273-1800 K).
 *  - Viscosity: Sutherland's law.
 *
 * SI units throughout: Pa, K, kg, m^3, J.
 * Classic script that also works as a CommonJS module (for Node tests).
 */
(function (root) {
  'use strict';

  var RU = 8.314462618; // J/(mol K)
  var SQ2 = Math.SQRT2;

  // cp coefficients are molar, kJ/(kmol K) = J/(mol K).
  var GAS_DATA = {
    air: { name: 'Air', formula: 'Air', M: 28.97, Tc: 132.5, Pc: 3.766e6, omega: 0.035,
      cp: [28.11, 0.1967e-2, 0.4802e-5, -1.966e-9], mu0: 1.716e-5, Ts: 273.15, S: 110.4, color: '#7fb4ff' },
    n2: { name: 'Nitrogen', formula: 'N₂', M: 28.013, Tc: 126.19, Pc: 3.3958e6, omega: 0.0372,
      cp: [28.90, -0.1571e-2, 0.8081e-5, -2.873e-9], mu0: 1.663e-5, Ts: 273.15, S: 107, color: '#5ad1a8' },
    o2: { name: 'Oxygen', formula: 'O₂', M: 31.999, Tc: 154.58, Pc: 5.043e6, omega: 0.0222,
      cp: [25.48, 1.520e-2, -0.7155e-5, 1.312e-9], mu0: 1.919e-5, Ts: 273.15, S: 139, color: '#ff8a6b' },
    he: { name: 'Helium', formula: 'He', M: 4.0026, Tc: 5.1953, Pc: 0.22746e6, omega: -0.382,
      cp: [20.786, 0, 0, 0], mu0: 1.87e-5, Ts: 273.15, S: 79.4, color: '#e9c46a',
      kappa: 0, bScale: 0.86 },
    h2: { name: 'Hydrogen', formula: 'H₂', M: 2.016, Tc: 33.145, Pc: 1.2964e6, omega: -0.219,
      cp: [29.11, -0.1916e-2, 0.4003e-5, -0.8704e-9], mu0: 8.411e-6, Ts: 273.15, S: 97, color: '#c792ea',
      kappa: 0.25 }
  };
  var GAS_IDS = ['air', 'n2', 'o2', 'he', 'h2'];

  function Gas(id) {
    var d = GAS_DATA[id];
    if (!d) throw new Error('Unknown gas ' + id);
    this.id = id;
    this.name = d.name;
    this.formula = d.formula;
    this.color = d.color;
    this.M = d.M / 1000;              // kg/mol
    this.R = RU / this.M;             // J/(kg K)
    this.Tc = d.Tc; this.Pc = d.Pc;
    this.a = 0.45724 * this.R * this.R * d.Tc * d.Tc / d.Pc;
    this.b = 0.07780 * this.R * d.Tc / d.Pc * (d.bScale || 1);
    // Quantum gases (He, H2) sit far above Tc, where the standard alpha function
    // extrapolates badly for their negative acentric factors. Their kappa (and for
    // He the co-volume) are re-fitted to NIST densities at 100-700 bar instead.
    this.kappa = d.kappa !== undefined ? d.kappa :
      0.37464 + 1.54226 * d.omega - 0.26992 * d.omega * d.omega;
    var M = this.M;
    this.cpc = d.cp.map(function (c) { return c / M; }); // J/(kg K) coefficients
    this.mu0 = d.mu0; this.Ts = d.Ts; this.S = d.S;
  }

  Gas.prototype = {
    /* ---- ideal-gas part ---- */
    cpIdeal: function (T) {
      var c = this.cpc; return c[0] + T * (c[1] + T * (c[2] + T * c[3]));
    },
    hIdeal: function (T) {
      var c = this.cpc; return T * (c[0] + T * (c[1] / 2 + T * (c[2] / 3 + T * c[3] / 4)));
    },
    /* ---- Peng-Robinson attraction term a*alpha(T) and its T derivatives ---- */
    aAlpha: function (T) {
      var k = this.kappa, s = Math.sqrt(T / this.Tc), f = 1 + k * (1 - s);
      var aa = this.a * f * f;
      var d1 = -this.a * k * f / Math.sqrt(T * this.Tc);
      var d2 = this.a * (k * k / (2 * T * this.Tc) + k * f / (2 * T * Math.sqrt(T * this.Tc)));
      return { aa: aa, d1: d1, d2: d2 };
    },
    // Pressure from temperature and specific volume v = 1/rho.
    pressure: function (T, v) {
      var b = this.b, A = this.aAlpha(T);
      return this.R * T / (v - b) - A.aa / (v * v + 2 * b * v - b * b);
    },
    // Departure-function log term (negative), common to u, cv.
    _L: function (v) {
      var b = this.b;
      return Math.log((v + (1 - SQ2) * b) / (v + (1 + SQ2) * b)) / (2 * SQ2 * b);
    },
    // Specific internal energy (J/kg), arbitrary but consistent reference.
    u: function (T, v) {
      var A = this.aAlpha(T);
      return this.hIdeal(T) - this.R * T + (A.aa - T * A.d1) * this._L(v);
    },
    h: function (T, v) { return this.u(T, v) + this.pressure(T, v) * v; },
    cv: function (T, v) {
      var A = this.aAlpha(T);
      return this.cpIdeal(T) - this.R - T * A.d2 * this._L(v);
    },
    // Density from p and T: largest real root of the PR cubic in Z.
    density: function (p, T) {
      var A = this.aAlpha(T).aa * p / (this.R * this.R * T * T);
      var B = this.b * p / (this.R * T);
      var c2 = -(1 - B), c1 = A - 3 * B * B - 2 * B, c0 = -(A * B - B * B - B * B * B);
      var f = function (z) { return ((z + c2) * z + c1) * z + c0; };
      var z = 1 + 2 * B + 0.1;
      while (f(z) < 0) z *= 1.5;
      for (var i = 0; i < 60; i++) {
        var fz = f(z), dz = fz / ((3 * z + 2 * c2) * z + c1);
        z -= dz;
        if (Math.abs(dz) < 1e-13 * z) break;
      }
      return p / (z * this.R * T);
    },
    // Temperature from density and specific internal energy (Newton, cv > 0).
    temperature: function (rho, u, Tguess) {
      var v = 1 / rho, T = Tguess || 300;
      for (var i = 0; i < 50; i++) {
        var dT = (this.u(T, v) - u) / this.cv(T, v);
        if (dT > 0.5 * T) dT = 0.5 * T;
        T -= dT;
        if (T < 10) T = 10;
        if (Math.abs(dT) < 1e-9 * T) break;
      }
      return T;
    },
    // Full thermodynamic state at (T, rho).
    state: function (T, rho) {
      var v = 1 / rho, b = this.b, R = this.R, A = this.aAlpha(T);
      var den = v * v + 2 * b * v - b * b;
      var p = R * T / (v - b) - A.aa / den;
      var dpdT = R / (v - b) - A.d1 / den;
      var dpdv = -R * T / ((v - b) * (v - b)) + 2 * A.aa * (v + b) / (den * den);
      var L = this._L(v);
      var cv = this.cpIdeal(T) - R - T * A.d2 * L;
      var cp = cv - T * dpdT * dpdT / dpdv;
      var u = this.hIdeal(T) - R * T + (A.aa - T * A.d1) * L;
      var gamma = cp / cv;
      var c2 = -v * v * gamma * dpdv;
      return {
        T: T, rho: rho, p: p, u: u, h: u + p * v, cp: cp, cv: cv,
        Z: p * v / (R * T),
        dpdT: dpdT,
        c: Math.sqrt(c2),
        kappa: c2 * rho / p,   // isentropic exponent, = gamma for an ideal gas
        drhodp: -1 / (v * v * dpdv) // (d rho / d p) at constant T
      };
    },
    viscosity: function (T) {
      return this.mu0 * Math.pow(T / this.Ts, 1.5) * (this.Ts + this.S) / (T + this.S);
    },
    // Joule-Thomson coefficient (K/Pa) at (T, rho): mu_JT = (T (dv/dT)_p - v) / cp.
    jouleThomson: function (T, rho) {
      var s = this.state(T, rho), v = 1 / rho, b = this.b, A = this.aAlpha(T);
      var den = v * v + 2 * b * v - b * b;
      var dpdT = this.R / (v - b) - A.d1 / den;
      var dpdv = -this.R * T / ((v - b) * (v - b)) + 2 * A.aa * (v + b) / (den * den);
      var dvdT = -dpdT / dpdv;
      return (T * dvdT - v) / s.cp;
    }
  };

  var cache = {};
  function gas(id) { return cache[id] || (cache[id] = new Gas(id)); }

  var api = { gas: gas, GAS_IDS: GAS_IDS, GAS_DATA: GAS_DATA, RU: RU, P_ATM: 101325, T_AMB: 293.15 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GSGas = api;
})(this);
