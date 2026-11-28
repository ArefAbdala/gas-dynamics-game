/*
 * Suggested solutions: for each mission, a short worked explanation of its reference
 * design (missions.js `solution`), with the sizing equations in psia, scfm and degR
 * and the numbers plugged in. Every number in a step is computed here from the same
 * gas model the solver uses; the few figures quoted from a test run are listed in
 * `checks` and tests/solutions.test.js holds them to the solver.
 *
 * Equations are short stacked lines so they fit a ~300 px panel on a phone.
 */
(function (root) {
  'use strict';
  var isNode = typeof module !== 'undefined' && module.exports;
  var Gas = isNode ? require('./gas.js') : root.GSGas;
  var Flow = isNode ? require('./flow.js') : root.GSFlow;
  var U = isNode ? require('./units.js') : root.GSUnits;
  var Comp = isNode ? require('./components.js') : root.GSComponents;
  var M = isNode ? require('./missions.js') : root.GSMissions;
  var R = isNode ? require('./reference.js') : root.GSRef;

  var al = R.tex.al, n = R.tex.n, u = R.tex.u, fmt = R.fmt;
  var GC = U.GC;

  function Rus(id) { return U.RU_US / Gas.GAS_DATA[id].M; }               // ft lbf/(lbm degR)
  function rhoS(id) { return U.rhoStd(id) / U.LBM * U.FT3; }               // lbm/ft3 at 14.696 psia, 519.67 degR
  function area(dmm) { var d = dmm / 25.4; return Math.PI / 4 * d * d; }   // in2
  function bore(CdA, Cd) { return Math.sqrt(4 * CdA / (Cd * Math.PI)) * 25.4; } // mm
  function rho(id, p, T) { return Gas.gas(id).density(p * U.PSI, T / 1.8) / U.LBM * U.FT3; } // lbm/ft3
  function lbmToScfm(id, m) { return 60 * m / rhoS(id); }

  // Choked flow per unit effective area from stagnation p (psia), T (degR), real gas.
  function choke(id, p, T) {
    var g = Gas.gas(id), K = T / 1.8, P = p * U.PSI, s = g.state(K, g.density(P, K)), k = Flow.kappaEff(g, P, K);
    var ps = Flow.psiStar(k);
    return { p: p, T: T, Z: s.Z, k: k, ps: ps, rc: Flow.criticalRatio(k), R: Rus(id),
      flux: p * Math.sqrt(GC / (s.Z * Rus(id) * T)) * ps };
  }

  function lbmToScf(id, m) { return m / rhoS(id); }

  // One bottle of a rack at its fill state: real-gas mass and standard volume.
  function bottle(id, P) {
    var V = P.Vw / 1000 / U.FT3, r = rho(id, P.p0, P.T0), g = Gas.gas(id), K = P.T0 / 1.8;
    return { V: V, rho: r, m: r * V, Z: g.state(K, g.density(P.p0 * U.PSI, K)).Z };
  }
  function stepBottle(id, P, b) {
    return { title: 'Gas in one K bottle', text: 'Water volume ' + P.Vw + ' L, filled to ' + P.p0 + ' psia at ' + P.T0 + ' °R (70 °F). The density comes from the Peng-Robinson model, so Z = ' + fmt(b.Z, 4) + ' is included.',
      tex: al('m&=\\rho(p_0,T_0)\\,V_w', '&=' + n(b.rho, 4) + '\\times' + n(b.V, 4), '&=' + n(b.m, 4) + u('lbm'), 'V_s&=\\frac{m}{\\rho_s}=' + n(lbmToScf(id, b.m), 4) + u('scf')) };
  }
  // Inlet pressure (psia) a fully open restriction of effective area CdA (in2) needs to
  // pass mdot (lbm/s) into pOut (psia), gas at T (degR).
  function needInlet(id, mdot, CdA, pOut, T) {
    var g = Gas.gas(id), K = T / 1.8;
    function flow(p) {
      var P = p * U.PSI, s = g.state(K, g.density(P, K)), k = Flow.kappaEff(g, P, K);
      return CdA * p * Math.sqrt(GC / (s.Z * Rus(id) * T)) * Flow.psi(pOut / p, k);
    }
    var lo = pOut, hi = 2 * pOut;
    while (flow(hi) < mdot) hi *= 2;
    for (var i = 0; i < 60; i++) { var mid = 0.5 * (lo + hi); if (flow(mid) < mdot) lo = mid; else hi = mid; }
    return hi;
  }

  /* ---------- reusable steps ---------- */

  function stepMassFlow(id, Q, why) {
    var m = Q * rhoS(id) / 60;
    return { m: m, step: { title: 'Mass flow from the scfm target', text: why || 'scfm is a mass flow in disguise: multiply by the gas density at standard conditions.',
      tex: al('\\dot m&=\\frac{Q_s\\,\\rho_s}{60}', '&=\\frac{' + n(Q) + '\\times' + n(rhoS(id), 4) + '}{60}', '&=' + n(m, 4) + u('lbm/s')) } };
  }

  function stepFlux(c, label) {
    return { title: label || 'Choked flow per unit area',
      text: 'With the downstream pressure below r* = ' + fmt(c.rc, 3) + ' of the upstream pressure, the flow is choked and set by the upstream state alone. κ = ' + fmt(c.k, 4) + ' and Z = ' + fmt(c.Z, 4) + ' come from the gas model.',
      tex: al('\\frac{\\dot m}{C_dA}&=p_0\\sqrt{\\frac{g_c}{Z R T_0}}\\;\\psi^*(\\kappa)',
        '&=' + n(c.p) + '\\sqrt{\\frac{32.174}{' + n(c.Z, 4) + '\\times' + n(c.R, 4) + '\\times' + n(c.T) + '}}',
        '&\\quad\\times' + n(c.ps, 4),
        '&=' + n(c.flux, 4) + u('lbm/(s in^2)')) };
  }

  function stepBore(m, c, Cd, text) {
    var CdA = m / c.flux, d = bore(CdA, Cd);
    return { CdA: CdA, d: d, step: { title: 'Area and bore', text: text,
      tex: al('C_dA&=\\frac{\\dot m}{\\dot m/C_dA}=\\frac{' + n(m, 4) + '}{' + n(c.flux, 4) + '}', '&=' + n(CdA, 4) + u('in^2'),
        'd&=\\sqrt{\\frac{4\\,C_dA}{\\pi\\,C_d}}=\\sqrt{\\frac{4\\times' + n(CdA, 4) + '}{\\pi\\times' + n(Cd, 3) + '}}',
        '&=' + n(d / 25.4, 4) + u('in') + '=' + n(d, 3) + u('mm')) } };
  }

  function part(m, id) {
    var all = m.components.concat((m.solution && m.solution.components) || []);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i].params;
    return null;
  }

  /* ---------- the missions ---------- */

  var BUILD = {
    'first-flow': function (m) {
      var o = part(m, 'o1'), mf = stepMassFlow('air', 50), c = choke('air', 115, 528), b = stepBore(mf.m, c, o.Cd,
        'A sharp-edged orifice has Cd ≈ 0.62. This is the bore if the orifice saw the full 115 psia.');
      var c110 = choke('air', 110, 528), d110 = bore(mf.m / c110.flux, o.Cd);
      return {
        summary: 'Put a ' + o.d + ' mm orifice (Cd ' + o.Cd + ') between the shop air and the discharge line, on short 10 mm pipes. Choked, it passes 50 scfm whatever happens downstream.',
        steps: [mf.step, stepFlux(c), b.step,
          { title: 'Allow for the feed pipe', text: 'The short 10 mm pipe to the orifice loses about 5 psi at this flow, so the orifice sees about 110 psia. Sizing at 110 psia gives ' + fmtD(d110) + ', which rounds to the ' + o.d + ' mm used here. Downstream, the discharge line sits near 16 psia: far below r* × 110 = ' + fmt(c110.rc * 110, 3) + ' psia, so it stays choked.',
            tex: al('p_d/p_0&\\approx\\frac{16}{110}=' + n(16 / 110, 2), '&<r^*=' + n(c110.rc, 3) + '\\ \\Rightarrow\\ \\text{choked}') }],
        checks: [{ probe: { id: 'FM-1', qty: 'mdot' }, at: 'end', approx: 50.2, tol: 0.02, text: 'FM-1 reads about 50.2 scfm' },
          { probe: { id: 'o1', qty: 'pin' }, at: 'end', approx: 110, tol: 0.02 }],
        result: 'A test reads about 50.2 scfm on FM-1, inside the 45 to 55 scfm band.'
      };
    },

    'steady-feed': function (m) {
      var o = part(m, 'o1'), mf = stepMassFlow('n2', 35), c = choke('n2', 175, 528), b = stepBore(mf.m, c, o.Cd,
        'With Cd = 0.62 this rounds to the ' + o.d + ' mm used here.');
      var V = 200 / 1000 / U.FT3, dm = mf.m * 45, r0 = rho('n2', 14.696, 528), pE = Gas.gas('n2').state(528 / 1.8, (r0 + dm / V) * U.LBM / U.FT3).p / U.PSI;
      return {
        summary: 'A single ' + o.d + ' mm orifice (Cd ' + o.Cd + ') from the header to the receiver. It stays choked for the whole 45 s, so the flow cannot sag as the receiver fills.',
        steps: [mf.step, stepFlux(c), b.step,
          { title: 'Does it stay choked?', text: 'In 45 s the receiver gains ṁ·t of gas. At 528 °R that brings it to about ' + fmt(pE, 3) + ' psia; compression heats it a little more, and a test reads about 77 psia. Both are below the choking limit, so the flow holds.',
            tex: al('\\Delta m&=' + n(mf.m, 4) + '\\times45=' + n(dm, 4) + u('lbm'), 'p_{45}&\\approx' + n(pE, 3) + u('psia'), 'r^*p_0&=' + n(c.rc, 3) + '\\times175=' + n(c.rc * 175, 3) + u('psia')) }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 77, tol: 0.03 }, { probe: { id: 'FM-1', qty: 'mdot' }, at: 'end', approx: 35.2, tol: 0.02 }],
        result: 'A test holds FM-1 at about 35.2 scfm for the whole fill, and the receiver ends near 77 psia, far below its 220 psia rating.'
      };
    },

    'topping-off': function (m) {
      var o = part(m, 'o1'), V = 50 / 1000 / U.FT3, r75 = rho('n2', 75, 528), r1750 = rho('n2', 1750, 528), dm = (r1750 - r75) * V, mAvg = dm / 600;
      var c = choke('n2', 3000, 528), b = stepBore(mAvg, c, o.Cd, 'That is the smallest orifice that could do it in time if it stayed choked throughout.');
      var mRef = c.flux * o.Cd * area(o.d);
      return {
        summary: 'A ' + o.d + ' mm orifice (Cd ' + o.Cd + ') from the gas bank to the accumulator: a slow fill, so the walls carry away the heat of compression.',
        steps: [
          { title: 'Gas needed', text: 'The accumulator must hold 1750 psia once it is back at 528 °R. Densities from the Peng-Robinson model.',
            tex: al('\\Delta m&=V\\,(\\rho_{1750}-\\rho_{75})', '&=' + n(V, 4) + '\\times(' + n(r1750, 4) + '-' + n(r75, 4) + ')', '&=' + n(dm, 4) + u('lbm')) },
          { title: 'Average flow over 10 minutes', text: 'Spread over the whole test, the fill is as slow as it can be, which keeps the gas cool.',
            tex: al('\\dot m&=\\frac{' + n(dm, 4) + '}{600}=' + n(mAvg, 4) + u('lbm/s'), '&=' + n(lbmToScfm('n2', mAvg), 3) + u('scfm')) },
          stepFlux(c), b.step,
          { title: 'Margin', text: 'Once the accumulator passes r* × 3000 ≈ ' + fmt(c.rc * 3000, 3) + ' psia the orifice unchokes and the flow tapers, so the design goes a little larger. ' + o.d + ' mm passes ' + fmt(lbmToScfm('n2', mRef), 3) + ' scfm while choked. A test ends near 2330 psia, with the gas peaking about 602 °R, just under the 610 °R limit.',
            tex: al('\\dot m&=' + n(o.Cd, 3) + '\\times' + n(area(o.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mRef, 4) + u('lbm/s')) }],
        alternatives: [{ title: 'A bigger orifice, 0.8 mm', stars: 0, text: 'Fills faster and ends higher, but the faster compression takes the gas to about 611 °R, just over the limit.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'o1'; })[0].params.d = 0.8; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 2330, tol: 0.03 }, { probe: { id: 'TC-1', qty: 'T' }, at: 'max', approx: 602, tol: 0.01 }],
        result: 'A test ends at about 2330 psia with the gas never above about 602 °R.'
      };
    },

    'pressurant': function (m) {
      var rg = part(m, 'r1'), thr = part(m, 'thr'), rk = part(m, 'btl'), nb = m.solution.edits.btl.n;
      var c = choke('he', 300, 528), mt = c.flux * thr.Cd * area(thr.d), mBurn = mt * m.duration;
      var b0 = bottle('he', rk), pOut = rg.set * (1 - rg.droop / 100);
      var pIn = needInlet('he', mt, 0.8 * area(rg.d), pOut, 400), Tc = 409;
      var left = rho('he', pIn, Tc) * b0.V, use = b0.m - left;
      return {
        summary: 'A rack of ' + nb + ' K bottles and a ' + rg.d + ' mm regulator set at ' + rg.set + ' psia (' + rg.droop + ' % droop) between the rack and the injector.',
        steps: [
          { title: 'What the burn uses', text: 'At 300 psia the injector (' + thr.d + ' mm, Cd ' + thr.Cd + ') is choked, so its flow is fixed by that pressure. Over the ' + m.duration + ' s burn:',
            tex: al('\\dot m&=' + n(thr.Cd, 3) + '\\times' + n(area(thr.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mt, 4) + u('lbm/s') + '=' + n(lbmToScfm('he', mt), 3) + u('scfm'),
              'm_{burn}&=' + n(mt, 4) + '\\times' + m.duration + '=' + n(mBurn, 4) + u('lbm'), '&=' + n(lbmToScf('he', mBurn), 3) + u('scf')) },
          stepBottle('he', rk, b0),
          { title: 'Gas the regulator cannot use', text: 'Per bottle: wide open, the regulator (Cd 0.8) still has to pass ' + fmt(lbmToScfm('he', mt), 3) + ' scfm with its outlet at set × (1 − droop) = ' + fmt(pOut, 3) + ' psia. That takes about ' + fmt(pIn, 3) + ' psia at its inlet. Below that the regulator is wide open and the injector pressure falls with the rack. The rack is cold by then: a test of the reference rack ends near ' + Tc + ' °R, and cold gas is denser.',
            tex: al('p_{in}&\\approx' + n(pIn, 3) + u('psia'), 'm_{left}&=\\rho(p_{in},T_c)\\,V', '&=' + n(rho('he', pIn, Tc), 4) + '\\times' + n(b0.V, 4), '&=' + n(left, 4) + u('lbm'), 'm_{use}&=' + n(b0.m, 4) + '-' + n(left, 4) + '=' + n(use, 4) + u('lbm')) },
          { title: 'Bottles', text: 'Divide the burn by the usable gas per bottle and round up. Two bottles hold enough helium in total, but not enough usable helium.',
            tex: al('N&\\ge\\frac{m_{burn}}{m_{use}}=\\frac{' + n(mBurn, 4) + '}{' + n(use, 4) + '}=' + n(mBurn / use, 3), '&\\Rightarrow\\ N=' + nb) }],
        alternatives: [{ title: 'Two bottles', stars: 0, text: 'The regulator goes wide open at about 198 s, with the rack near 300 psia, and the injector pressure falls out of the band. About 21 scf is still in the bottles at the end.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'btl'; })[0].params.n = 2; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 301, tol: 0.01 }, { probe: { id: 'btl', qty: 'T' }, at: 'end', approx: Tc, tol: 0.02 },
          { probe: { id: 'btl', qty: 'p' }, at: 'end', approx: 499, tol: 0.03 }],
        result: 'A test holds PT-1 at 300 to 303 psia for the whole burn. The rack ends near 499 psia and ' + Tc + ' °R, with gas to spare.'
      };
    },

    'purge-cart': function (m) {
      var rg = part(m, 'r1'), rk = part(m, 'rack'), ed = m.solution.edits, nb = ed.rack.n, dNoz = ed.noz.d, Q = 45;
      var mf = stepMassFlow('n2', Q), need = mf.m * m.duration, b0 = bottle('n2', rk);
      var pBack = 29.7, pNoz = 117, rcN = choke('n2', pNoz, 528);
      var c = choke('n2', pNoz, 528), bb = stepBore(mf.m, c, 0.62, 'The reference rounds to ' + dNoz + ' mm, near the top of the band, so the small droop as the regulator opens further keeps it inside.');
      var pOut = rg.set * (1 - rg.droop / 100), pIn = needInlet('n2', mf.m, 0.8 * area(rg.d), pOut, 480), Tc = 479;
      var left = rho('n2', pIn, Tc) * b0.V, use = b0.m - left;
      return {
        summary: nb + ' K bottles, a ' + rg.d + ' mm regulator set at ' + rg.set + ' psia, and the sonic nozzle opened up to ' + dNoz + ' mm.',
        steps: [
          { title: 'Gas the purge needs', text: Q + ' scfm for ' + (m.duration / 60) + ' minutes.',
            tex: al('V_s&=' + Q + '\\times' + (m.duration / 60) + '=' + n(Q * m.duration / 60) + u('scf'), 'm&=' + n(need, 4) + u('lbm')) },
          stepBottle('n2', rk, b0),
          { title: 'Keep the nozzle choked', text: 'The enclosure holds ' + pBack + ' psia, and the 10 m purge line adds its own loss, so the nozzle outlet sits a few psi higher. To stay choked the nozzle inlet must be above p_out / r*. Setting the regulator at ' + rg.set + ' psia puts about ' + pNoz + ' psia on the nozzle, about twice what it needs.',
            tex: al('p_{in}&>\\frac{p_{out}}{r^*}=\\frac{' + n(pBack, 3) + '+\\Delta p_{line}}{' + n(rcN.rc, 3) + '}', '&>' + n(pBack / rcN.rc, 3) + u('psia') + '+\\frac{\\Delta p_{line}}{r^*}') },
          stepFlux(c, 'Nozzle flux at ' + pNoz + ' psia'), bb.step,
          { title: 'Gas the regulator cannot use', text: 'Per bottle: wide open, the ' + rg.d + ' mm regulator needs about ' + fmt(pIn, 3) + ' psia at its inlet to pass ' + Q + ' scfm with its outlet at ' + fmt(pOut, 3) + ' psia. That gas stays in the bottles, and the rack is cold by then: a test ends near ' + Tc + ' °R.',
            tex: al('m_{left}&=\\rho(' + n(pIn, 3) + ',\\,' + Tc + ')\\times' + n(b0.V, 4), '&=' + n(left, 4) + u('lbm'), 'm_{use}&=' + n(b0.m, 4) + '-' + n(left, 4) + '=' + n(use, 4) + u('lbm')) },
          { title: 'Bottles', text: 'Three bottles hold ' + fmt(3 * lbmToScf('n2', b0.m), 3) + ' scf, just over the ' + n(Q * m.duration / 60) + ' scf the purge needs, but not once the stranded gas and the cooling are counted.',
            tex: al('N&\\ge\\frac{' + n(need, 4) + '}{' + n(use, 4) + '}=' + n(need / use, 3), '&\\Rightarrow\\ N=' + nb) }],
        alternatives: [{ title: 'Three bottles', stars: 0, text: 'The regulator goes wide open at about 871 s with the rack near 120 psia. The purge flow sags out of the band before the 15 minutes are up, and the nozzle unchokes at the very end.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'rack'; })[0].params.n = 3; } }],
        checks: [{ probe: { id: 'FM-1', qty: 'mdot' }, at: 'end', approx: 44.9, tol: 0.02 }, { probe: { id: 'rack', qty: 'T' }, at: 'end', approx: Tc, tol: 0.02 },
          { probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: pNoz, tol: 0.02 }],
        result: 'A test holds the purge at about 45 to 47 scfm with the nozzle choked throughout. The rack ends near 530 psia with about 185 scf still usable.'
      };
    },

    'fail-safe': function (m) {
      var rv = part(m, 'rv'), use = part(m, 'use'), reg = part(m, 'reg'), c = choke('n2', 600, 528), mf = c.flux * 0.8 * area(reg.d);
      var pr = rv.set * 1.1, cu = choke('n2', pr, 528), md = cu.flux * use.Cd * area(use.d), CdA = (mf - md) / cu.flux, d = bore(CdA, 0.8);
      return {
        summary: 'A relief valve, ' + rv.d + ' mm, set at ' + rv.set + ' psia, on the vessel and venting to atmosphere through its own short lines.',
        steps: [
          { title: 'Worst case: the regulator fails open', text: 'Wide open, the ' + reg.d + ' mm regulator (Cd 0.8) is choked from the 600 psia supply.',
            tex: al('\\dot m_f&=0.8\\times' + n(area(reg.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mf, 4) + u('lbm/s') + '=' + n(lbmToScfm('n2', mf), 3) + u('scfm')) },
          { title: 'Set pressure', text: 'The valve is fully open at 10 % over set. That must be at or below the 150 psia rating, and set must sit above the 120 psia normal pressure so nothing is vented in normal running.',
            tex: al('1.1\\,p_{set}&\\le150\\ \\Rightarrow\\ p_{set}\\le136', 'p_{set}&=' + n(rv.set) + ',\\quad 1.1\\,p_{set}=' + n(pr, 4)) },
          { title: 'Relief size', text: 'At ' + fmt(pr, 4) + ' psia the process demand takes ' + fmt(lbmToScfm('n2', md), 3) + ' scfm; the relief takes the rest. The valve has Cd 0.8. The reference rounds up to ' + rv.d + ' mm for the losses in its inlet and vent lines.',
            tex: al('C_dA&=\\frac{\\dot m_f-\\dot m_{use}}{(\\dot m/C_dA)_{' + n(pr, 3) + '}}', '&=\\frac{' + n(mf, 4) + '-' + n(md, 4) + '}{' + n(cu.flux, 4) + '}=' + n(CdA, 4) + u('in^2'), 'd&=' + n(d, 3) + u('mm')) }],
        alternatives: [{ title: 'A burst disc instead', stars: 3,
          text: 'A ' + 7 + ' mm disc rupturing at 125 psid also passes all objectives and costs less. The relief is still the usual choice: it shuts again once the pressure falls, while a disc dumps the vessel and has to be replaced before the plant restarts.',
          edit: function (d) { var c = d.components.filter(function (x) { return x.id === 'rv'; })[0]; c.type = 'burst'; c.params = { dp: 125, d: 7 }; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'max', approx: 143, tol: 0.02 }],
        result: 'A test keeps the vessel at about 143 psia at most after the failure, below its 150 psia rating, and nothing vents before 20 s.'
      };
    },

    'long-haul': function (m) {
      var tool = part(m, 'tool'), Dref = m.solution.edits.line.D, c = choke('air', 100, 537), mt = c.flux * tool.Cd * area(tool.d);
      var g = Gas.gas('air'), Lft = 80 / 0.3048, K = 2, T = 537, mu = g.viscosity(T / 1.8) / U.LBM * U.FT;
      function at(Dmm) {
        var Dft = Dmm / 304.8, G = mt / (Math.PI / 4 * Dft * Dft), Re = G * Dft / mu, f = Flow.frictionFactor(Re, 1.5e-3 / Dmm), p1 = 130 * 144, p2 = 100 * 144;
        for (var i = 0; i < 60; i++) p2 = Math.sqrt(Math.max(1, p1 * p1 - G * G * Rus('air') * T / GC * (f * Lft / Dft + K + 1 + 2 * Math.log(p1 / p2))));
        return { G: G, Re: Re, f: f, p2: p2 / 144, fLD: f * Lft / Dft };
      }
      var a = at(Dref), s = at(Dref - 1);
      return {
        summary: 'Open the existing 80 m line up from 6 mm to ' + Dref + ' mm bore. Nothing else is needed.',
        steps: [
          { title: 'What the tool draws', text: 'At 100 psia the tool (' + tool.d + ' mm, Cd ' + tool.Cd + ') is choked.',
            tex: al('\\dot m&=' + n(tool.Cd, 2) + '\\times' + n(area(tool.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mt, 4) + u('lbm/s') + '=' + n(lbmToScfm('air', mt), 3) + u('scfm')) },
          { title: 'Friction at ' + Dref + ' mm', text: 'Smooth copper, ε = 1.5 µm. Mass flux, Reynolds number and the Haaland friction factor.',
            tex: al('G&=' + n(a.G, 4) + u('lbm/(ft^2 s)'), 'Re&=' + n(a.Re, 4) + ',\\quad f=' + n(a.f, 4), 'f\\frac{L}{D}&=' + n(a.fLD, 4)) },
          { title: 'Pressure at the tool', text: 'Solve the isothermal pipe equation for p₂ with p₁ = 130 psia and K = 2 (Z ≈ 1 here). One size smaller, ' + (Dref - 1) + ' mm, leaves only ' + fmt(s.p2, 3) + ' psia.',
            tex: al('p_2^2&=p_1^2-\\frac{G^2 R\\,T}{g_c}', '&\\quad\\times\\left[f\\frac{L}{D}+K+1+2\\ln\\frac{p_1}{p_2}\\right]', 'p_2&=' + n(a.p2, 4) + u('psia') + '\\ (' + Dref + u('mm') + ')', 'p_2&=' + n(s.p2, 4) + u('psia') + '\\ (' + (Dref - 1) + u('mm') + ')') }],
        alternatives: [{ title: 'One size smaller', stars: 0, text: (Dref - 1) + ' mm is cheaper but leaves the tool just under 100 psia, so the objective fails.',
          edit: function (d) { d.pipes.filter(function (x) { return x.id === 'line'; })[0].params.D = Dref - 1; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 106, tol: 0.02 }],
        result: 'A test holds the tool inlet at about 106 psia. The real line runs a little lower than this steady estimate because the tool and line settle together.'
      };
    },

    'h2-fuel': function (m) {
      var hx = part(m, 'hx'), o = part(m, 'o1'), c = choke('h2', 6500, hx.Tout), mf = c.flux * o.Cd * area(o.d);
      var V = 120 / 1000 / U.FT3, r0 = rho('h2', 300, 528), r1 = rho('h2', 4800, 600), dm = (r1 - r0) * V;
      return {
        summary: 'Precool the hydrogen to ' + hx.Tout + ' °R (−40 °F) with a heat exchanger, then fill through a ' + o.d + ' mm orifice (Cd ' + o.Cd + ').',
        steps: [
          { title: 'Why precool', text: 'Without the cooler, a fill fast enough to finish in time takes the tank to about 738 °R, far over the 645 °R limit: hydrogen warms when throttled and the tank heats by compression. Stations precool to about 420 °R.',
            tex: al('T_{out}&=' + n(hx.Tout) + u('^{\\circ}R') + '=' + n(U.rToF(hx.Tout), 3) + u('^{\\circ}F')) },
          { title: 'Gas needed', text: 'From 300 psia at 528 °R to 4800 psia at about 600 °R (the tank warms as it fills). At this pressure hydrogen is far from ideal: Z ≈ ' + fmt(c.Z, 3) + ' at the dispenser.',
            tex: al('\\Delta m&=V(\\rho_{4800}-\\rho_{300})', '&=' + n(V, 4) + '\\times(' + n(r1, 4) + '-' + n(r0, 4) + ')', '&=' + n(dm, 4) + u('lbm')) },
          stepFlux(c, 'Choked flow from the cooled dispenser'),
          { title: 'Fill time', text: 'At ' + o.d + ' mm the tank reaches 4800 psia with time to spare. Anything from about 1.0 to 1.1 mm works; much larger and the tank passes its 6340 psia rating before the test ends, since nothing stops the fill.',
            tex: al('\\dot m&=' + n(o.Cd, 3) + '\\times' + n(area(o.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mf, 4) + u('lbm/s'), 't&\\approx\\frac{' + n(dm, 4) + '}{' + n(mf, 4) + '}=' + n(dm / mf, 3) + u('s')) }],
        alternatives: [{ title: 'A bigger orifice, 1.15 mm', stars: 0, text: 'Faster, but the tank keeps filling after 4800 psia and passes 6340 psia before the test ends. A real dispenser would stop at the target; here the orifice size has to do it.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'o1'; })[0].params.d = 1.15; } },
          { title: 'Skip the cooler', stars: 0, text: 'The same orifice with no cooler fills in time but overheats the tank (about 738 °R) and overshoots 6340 psia.',
          edit: function (d) {
            d.components = d.components.filter(function (x) { return x.id !== 'hx'; });
            d.pipes = d.pipes.filter(function (x) { return x.id !== 'p1' && x.id !== 'p2'; });
            d.pipes.push({ id: 'p1', a: { c: 'disp', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 1, D: 6 } });
          } }],
        checks: [{ probe: { id: 'TC-1', qty: 'T' }, at: 'max', approx: 617, tol: 0.01 }, { probe: { id: 'PT-1', qty: 'p' }, at: 'max', approx: 6248, tol: 0.01 },
          { probe: { id: 'PT-1', qty: 'p' }, at: 'reach', value: 4800, approx: 128, tol: 0.03 }],
        result: 'A test reaches 4800 psia at about 128 s; the tank peaks near 617 °R and 6250 psia.'
      };
    },

    'code-line': function (m) {
      var r1 = part(m, 'r1'), seg = { D: 108.2, t: 3.05, grade: 'b' };
      var P3 = Comp.designPressure(Object.assign(Comp.defaults('pipe'), seg, { F: '0.5' })), P4 = Comp.designPressure(Object.assign(Comp.defaults('pipe'), seg, { t: 4, F: '0.5' }));
      var S = Comp.GRADES.b.smys, Do = seg.D + 2 * seg.t, q = 2500 * rhoS('n2') / 60, c = choke('n2', 1160, 519), x = q / (0.8 * area(r1.d) * c.flux);
      return {
        summary: 'A regulator, ' + r1.d + ' mm, set at ' + r1.set + ' psia, between the compressor station and the line. It caps both sections below the Class 3 limit, also when the customer stops drawing.',
        steps: [
          { title: 'The weakest section', text: 'API 5L Grade B, 3.05 mm wall, now in Class 3 (F = 0.5). B31.8 gives a gauge pressure; add 14.7 for the regulator, which is set in psia.',
            tex: al('P&=\\frac{2\\,S\\,t}{D_o}\\,F', '&=\\frac{2\\times' + n(S) + '\\times' + n(seg.t) + '}{' + n(Do, 4) + '}\\times0.5', '&=' + n(P3, 4) + u('psig') + '=' + n(P3 + U.P_ATM_PSIA, 4) + u('psia')) },
          { title: 'Set point', text: 'A regulator locks up at its set pressure when the customer shuts in, so set must be at or below ' + fmt(P3 + U.P_ATM_PSIA, 4) + ' psia. ' + r1.set + ' psia leaves some margin. At full customer flow the outlet droops by about ' + fmt(r1.droop / 100 * x * r1.set, 2) + ' psi (opening x from the next step), and the line still delivers over 2500 scfm.',
            tex: al('p_{set}&=' + n(r1.set) + '\\le' + n(P3 + U.P_ATM_PSIA, 4) + u('psia'), '\\delta\\,x\\,p_{set}&=' + n(r1.droop / 100, 2) + '\\times' + n(x, 3) + '\\times' + n(r1.set), '&=' + n(r1.droop / 100 * x * r1.set, 3) + u('psi')) },
          { title: 'Regulator size', text: 'Opening needed for 2500 scfm from the 1160 psia station (Cd 0.8). Well under fully open, so the regulator has authority to spare.',
            tex: al('\\dot m&=' + n(q, 4) + u('lbm/s'), 'x&=\\frac{' + n(q, 4) + '}{0.8\\times' + n(area(r1.d), 4) + '\\times' + n(c.flux, 4) + '}', '&=' + n(x, 3)) }],
        alternatives: [{ title: 'Relay the Class 3 section, 4 mm wall', stars: 2,
          text: 'A 4 mm wall raises its design pressure to ' + fmt(P4, 4) + ' psig, above the station\'s 1145 psig, so a straight connection is safe. It is the other fix B31.8 allows, but 200 m of new pipe costs far more than a regulator, so it misses the third star.',
          edit: null, alt: true }],
        checks: [{ probe: { id: 'PT-2', qty: 'p' }, at: 'max', approx: 925, tol: 0.01 }],
        result: 'A test delivers about 2600 to 2700 scfm and both sections peak at about 910 psig, under the Class 3 limit of ' + fmt(P3, 4) + ' psig.'
      };
    },

    'pneumatic-test': function (m) {
      var bd = part(m, 'bd'), regSet = m.solution.edits.reg.set, reg = part(m, 'reg'), c = choke('n2', 3000, 528), mf = c.flux * 0.8 * area(reg.d);
      var pr = bd.dp + U.P_ATM_PSIA, cd = choke('n2', pr, 528), CdA = mf / cd.flux, d = bore(CdA, 0.7);
      return {
        summary: 'Set the test regulator to ' + regSet + ' psia, and protect the spool with a ' + bd.d + ' mm burst disc rated ' + bd.dp + ' psid, venting through 25 mm lines.',
        steps: [
          { title: 'The test window in psia', text: 'B31.3 sets the window in gauge pressure; the regulator works in absolute.',
            tex: al('1.1\\times150&=165\\ \\mathrm{psig}=179.7\\ \\mathrm{psia}', '1.33\\times150&=199.5\\ \\mathrm{psig}=214.2\\ \\mathrm{psia}') },
          { title: 'Regulator set point', text: regSet + ' psia sits in the lower part of the window: high enough to clear 179.7 psia during the fill, with room above it for the disc.',
            tex: al('179.7&<p_{set}=' + n(regSet) + '<214.2') },
          { title: 'Burst pressure', text: 'The disc sees the spool\'s gauge pressure. It must hold through the test and rupture before 214.2 psia.',
            tex: al('p_{burst}&=' + n(bd.dp) + '+14.7=' + n(pr, 4) + u('psia'), '&' + n(regSet) + '<' + n(pr, 4) + '<214.2') },
          { title: 'Disc size', text: 'Failed open, the regulator is choked from the 3000 psia cart. The disc (Cd 0.7) must pass that at its burst pressure. The reference uses ' + bd.d + ' mm, about twice this, because the lines to and from the disc lose pressure too.',
            tex: al('\\dot m_f&=0.8\\times' + n(area(reg.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mf, 4) + u('lbm/s') + '=' + n(lbmToScfm('n2', mf), 3) + u('scfm'), 'd&\\ge\\sqrt{\\frac{4\\times' + n(CdA, 4) + '}{\\pi\\times0.7}}=' + n(d, 3) + u('mm')) }],
        alternatives: [{ title: 'A relief valve instead', stars: 2,
          text: 'A 20 mm relief set at 192 psia also keeps the spool under 214.2 psia, but it costs too much for the third star: a relief valve is the dearer part, and it only reaches full lift 10 % over set, which leaves a narrow window.',
          edit: function (d) { var c = d.components.filter(function (x) { return x.id === 'bd'; })[0]; c.type = 'relief'; c.params = { set: 192, d: 20 }; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'max', approx: 210, tol: 0.02 }],
        result: 'A test holds the spool at 188 to 189 psia, the disc ruptures at about 243 s, and the spool peaks near 210 psia.'
      };
    }
  };

  function fmtD(mm) { return fmt(mm, 3) + ' mm'; }

  var cache = {};
  function walkthrough(m) {
    if (!m || !BUILD[m.id]) return null;
    return cache[m.id] || (cache[m.id] = BUILD[m.id](m));
  }

  // The design for an alternative: the reference design with the alternative's change.
  function altDesign(m, alt) {
    if (alt.alt) return M.solvedDesign(m, true);
    var d = M.solvedDesign(m);
    alt.edit(d);
    return d;
  }

  var api = { walkthrough: walkthrough, altDesign: altDesign, choke: choke };
  if (isNode) module.exports = api;
  else root.GSSolutions = api;
})(this);
