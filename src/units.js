/*
 * Display units. The solver works in SI (Pa, K, kg/s); everything the player sees or
 * types is in US customary gas units:
 *   pressure      psia (absolute), psi for a difference, psig for gauge
 *   temperature   degrees Rankine (degR = 1.8 K)
 *   gas flow      scfm, standard cubic feet per minute at 14.696 psia and 60 degF
 *   diameters     inches (pipe bores, ports, wall thickness and roughness)
 *   lengths       feet (pipe lengths); volumes in ft3.
 * Valves and regulators are sized by Cv.
 *
 * Standard conditions for scfm: 14.696 psia (one standard atmosphere) and 60 degF
 * (519.67 degR), the usual US gas-industry base. Some compressed-gas suppliers use
 * 70 degF instead, which reads about 2 % higher for the same mass flow: change
 * T_STD_R to switch. One scfm is the mass flow that would fill one cubic foot per minute at those
 * conditions, so 1 scfm = rho_std / 60 lbm/s with rho_std from the gas's own
 * equation of state at 14.696 psia, 60 degF.
 */
(function (root) {
  'use strict';

  var Gas = (typeof module !== 'undefined' && module.exports) ? require('./gas.js') : root.GSGas;

  var PSI = 6894.757293168361;   // Pa per psi (1 lbf/in^2, exact from 1 lbf and 1 in)
  var FT = 0.3048, FT3 = FT * FT * FT, IN = 0.0254, LBM = 0.45359237; // exact definitions
  var P_STD_PSIA = 14.696, T_STD_R = 519.67; // standard conditions for scfm
  var P_ATM_PSIA = 101325 / PSI;             // 14.6959 psia, one standard atmosphere
  var GC = 32.174;                           // lbm ft / (lbf s^2)
  var RU_US = 1545.35;                       // ft lbf / (lbmol degR), universal gas constant

  function psiaToPa(x) { return x * PSI; }
  function paToPsia(x) { return x / PSI; }
  function rToK(x) { return x / 1.8; }
  function kToR(x) { return x * 1.8; }
  function rToF(x) { return x - 459.67; }

  var rhoStdCache = {};
  // Density (kg/m^3) of a gas at the scfm standard conditions, from its own EOS.
  function rhoStd(gasId) {
    if (!rhoStdCache[gasId]) rhoStdCache[gasId] = Gas.gas(gasId).density(P_STD_PSIA * PSI, rToK(T_STD_R));
    return rhoStdCache[gasId];
  }
  // Mass flow (kg/s) to scfm and back.
  function kgsToScfm(mdot, gasId) { return mdot / rhoStd(gasId) / FT3 * 60; }
  function scfmToKgs(q, gasId) { return q * rhoStd(gasId) * FT3 / 60; }

  // Convert an SI quantity to display units. qty: 'p' | 'pin' | 'pout' (Pa -> psia),
  // 'dp' (Pa -> psi), 'T' (K -> degR), 'mdot' (kg/s -> scfm, needs the gas).
  function toDisplay(qty, v, gasId) {
    if (qty === 'T') return kToR(v);
    if (qty === 'mdot') return kgsToScfm(v, gasId || 'air');
    return v / PSI;
  }
  var LABEL = { p: 'psia', pin: 'psia', pout: 'psia', dp: 'psi', T: '°R', mdot: 'scfm' };

  // Saved designs from before the switch to US units held bar and deg C. Convert a
  // design's parameters in place. Keys per part type: 'pa' absolute pressure (bar(a) ->
  // psia), 'pd' pressure difference (bar -> psi), 't' temperature (degC -> degR).
  var OLD_KEYS = {
    supply: { p: 'pa', T: 't' }, vent: { p: 'pa' }, tank: { p0: 'pa', T0: 't', mawp: 'pa' }, rack: { p0: 'pa', T0: 't' },
    check: { crack: 'pd' }, regulator: { set: 'pa' }, relief: { set: 'pa' }, cooler: { Tout: 't' }, burst: { dp: 'pd' }
  };
  function round(x, n) { var f = Math.pow(10, n); return Math.round(x * f) / f; }
  function migrateDesign(d) {
    if (!d || d.units === 'us') return d;
    (d.components || []).forEach(function (c) {
      var keys = OLD_KEYS[c.type]; if (!keys || !c.params) return;
      Object.keys(keys).forEach(function (k) {
        var v = c.params[k]; if (typeof v !== 'number') return;
        var kind = keys[k];
        c.params[k] = kind === 't' ? round((v + 273.15) * 1.8, 1) : round(v * 1e5 / PSI, kind === 'pa' && v < 2 ? 3 : 1);
      });
    });
    d.units = 'us';
    return d;
  }

  // A design saved in psia / degR without the units mark was, until this was fixed, run
  // through migrateDesign again on reload, multiplying its pressures by 14.5 and turning
  // 528 degR into 1442 degR. Every temperature a part accepts is 380 to 760 degR, and a
  // converted one is at least 1175 degR, so such a design is recognised and put back.
  var T_MAX_R = 760;
  function repairDesign(d) {
    if (!d || d.units !== 'us') return false;
    var hit = (d.components || []).some(function (c) {
      var keys = OLD_KEYS[c.type]; if (!keys || !c.params) return false;
      return Object.keys(keys).some(function (k) { return keys[k] === 't' && c.params[k] > T_MAX_R; });
    });
    if (!hit) return false;
    (d.components || []).forEach(function (c) {
      var keys = OLD_KEYS[c.type]; if (!keys || !c.params) return;
      Object.keys(keys).forEach(function (k) {
        var v = c.params[k]; if (typeof v !== 'number') return;
        if (keys[k] === 't') { c.params[k] = round(v / 1.8 - 273.15, 1); return; }
        var x = v * PSI / 1e5; // the first conversion kept one decimal, so recover to 0.1
        c.params[k] = Math.abs(x - P_STD_PSIA) < 0.01 ? P_STD_PSIA : round(x, 1);
      });
    });
    return true;
  }

  var api = { PSI: PSI, FT: FT, FT3: FT3, IN: IN, LBM: LBM, GC: GC, RU_US: RU_US,
    P_STD_PSIA: P_STD_PSIA, T_STD_R: T_STD_R, P_ATM_PSIA: P_ATM_PSIA,
    psiaToPa: psiaToPa, paToPsia: paToPsia, rToK: rToK, kToR: kToR, rToF: rToF,
    rhoStd: rhoStd, kgsToScfm: kgsToScfm, scfmToKgs: scfmToKgs, toDisplay: toDisplay, LABEL: LABEL,
    migrateDesign: migrateDesign, repairDesign: repairDesign };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GSUnits = api;
})(this);
