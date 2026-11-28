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
  function area(d) { return Math.PI / 4 * d * d; }                          // in2, d in in
  function bore(CdA, Cd) { return Math.sqrt(4 * CdA / (Cd * Math.PI)); }   // in
  function rho(id, p, T) { return Gas.gas(id).density(p * U.PSI, T / 1.8) / U.LBM * U.FT3; } // lbm/ft3
  function lbmToScfm(id, m) { return 60 * m / rhoS(id); }

  // Choked flow per unit effective area from stagnation p (psia), T (degR), real gas.
  function choke(id, p, T) {
    var g = Gas.gas(id), K = T / 1.8, P = p * U.PSI, s = g.state(K, g.density(P, K)), k = Flow.kappaEff(g, P, K);
    var ps = Flow.psiStar(k);
    return { p: p, T: T, Z: s.Z, k: k, ps: ps, rc: Flow.criticalRatio(k), R: Rus(id),
      flux: p * Math.sqrt(GC / (s.Z * Rus(id) * T)) * ps };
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
        '&=' + n(d, 4) + u('in')) } };
  }

  // Flow through a valve or regulator rated by Cv (ISA-75.01 / IEC 60534-2-1, US units),
  // fully open, from p (psia) to pd (psia) at T (degR). Choked when x >= (kappa/1.4) xT.
  function cvFlow(id, p, pd, T, Cv, xT) {
    var c = choke(id, p, T), xc = c.k / 1.4 * xT, x = Math.min((p - pd) / p, xc), Y = 1 - x / (3 * xc), r = rho(id, p, T);
    var m = 63.3 / 3600 * Cv * Y * Math.sqrt(x * p * r);
    return { m: m, x: x, xc: xc, Y: Y, rho: r, choked: (p - pd) / p >= xc,
      tex: ['\\dot m&=\\frac{63.3}{3600}\\,C_v\\,Y\\sqrt{x\\,p_u\\,\\rho_u}',
        '&=\\frac{63.3}{3600}\\times' + n(Cv, 3) + '\\times' + n(Y, 3),
        '&\\quad\\times\\sqrt{' + n(x, 3) + '\\times' + n(p) + '\\times' + n(r, 4) + '}',
        '&=' + n(m, 4) + u('lbm/s')] };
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
        summary: 'Put a ' + o.d + ' in orifice (Cd ' + o.Cd + ') between the shop air and the discharge line, on short 0.4 in bore pipes. Choked, it passes 50 scfm whatever happens downstream.',
        steps: [mf.step, stepFlux(c), b.step,
          { title: 'Allow for the feed pipe', text: 'The short 0.4 in pipe to the orifice loses about 5 psi at this flow, so the orifice sees about 110 psia. Sizing at 110 psia gives ' + fmtD(d110) + ', which rounds to the ' + o.d + ' in used here. Downstream, the discharge line sits near 16 psia: far below r* × 110 = ' + fmt(c110.rc * 110, 3) + ' psia, so it stays choked.',
            tex: al('p_d/p_0&\\approx\\frac{16}{110}=' + n(16 / 110, 2), '&<r^*=' + n(c110.rc, 3) + '\\ \\Rightarrow\\ \\text{choked}') }],
        checks: [{ probe: { id: 'FM-1', qty: 'mdot' }, at: 'end', approx: 50.2, tol: 0.02, text: 'FM-1 reads about 50.2 scfm' },
          { probe: { id: 'o1', qty: 'pin' }, at: 'end', approx: 110, tol: 0.02 }],
        result: 'A test reads about 50.2 scfm on FM-1, inside the 45 to 55 scfm band.'
      };
    },

    'steady-feed': function (m) {
      var o = part(m, 'o1'), mf = stepMassFlow('n2', 35), c = choke('n2', 175, 528), b = stepBore(mf.m, c, o.Cd,
        'With Cd = 0.62 this rounds to the ' + o.d + ' in used here.');
      var V = part(m, 'rcv').V, dm = mf.m * 45, r0 = rho('n2', 14.696, 528), pE = Gas.gas('n2').state(528 / 1.8, (r0 + dm / V) * U.LBM / U.FT3).p / U.PSI;
      return {
        summary: 'A single ' + o.d + ' in orifice (Cd ' + o.Cd + ') from the header to the receiver. It stays choked for the whole 45 s, so the flow cannot sag as the receiver fills.',
        steps: [mf.step, stepFlux(c), b.step,
          { title: 'Does it stay choked?', text: 'In 45 s the receiver gains ṁ·t of gas. At 528 °R that brings it to about ' + fmt(pE, 3) + ' psia; compression heats it a little more, and a test reads about 77 psia. Both are below the choking limit, so the flow holds.',
            tex: al('\\Delta m&=' + n(mf.m, 4) + '\\times45=' + n(dm, 4) + u('lbm'), 'p_{45}&\\approx' + n(pE, 3) + u('psia'), 'r^*p_0&=' + n(c.rc, 3) + '\\times175=' + n(c.rc * 175, 3) + u('psia')) }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 77, tol: 0.03 }, { probe: { id: 'FM-1', qty: 'mdot' }, at: 'end', approx: 35.2, tol: 0.02 }],
        result: 'A test holds FM-1 at about 35.2 scfm for the whole fill, and the receiver ends near 77 psia, far below its 220 psia rating.'
      };
    },

    'topping-off': function (m) {
      var o = part(m, 'o1'), V = part(m, 'acc').V, r75 = rho('n2', 75, 528), r1750 = rho('n2', 1750, 528), dm = (r1750 - r75) * V, mAvg = dm / 600;
      var c = choke('n2', 3000, 528), b = stepBore(mAvg, c, o.Cd, 'That is the smallest orifice that could do it in time if it stayed choked throughout.');
      var mRef = c.flux * o.Cd * area(o.d);
      return {
        summary: 'A ' + o.d + ' in orifice (Cd ' + o.Cd + ') from the gas bank to the accumulator: a slow fill, so the walls carry away the heat of compression.',
        steps: [
          { title: 'Gas needed', text: 'The accumulator must hold 1750 psia once it is back at 528 °R. Densities from the Peng-Robinson model.',
            tex: al('\\Delta m&=V\\,(\\rho_{1750}-\\rho_{75})', '&=' + n(V, 4) + '\\times(' + n(r1750, 4) + '-' + n(r75, 4) + ')', '&=' + n(dm, 4) + u('lbm')) },
          { title: 'Average flow over 10 minutes', text: 'Spread over the whole test, the fill is as slow as it can be, which keeps the gas cool.',
            tex: al('\\dot m&=\\frac{' + n(dm, 4) + '}{600}=' + n(mAvg, 4) + u('lbm/s'), '&=' + n(lbmToScfm('n2', mAvg), 3) + u('scfm')) },
          stepFlux(c), b.step,
          { title: 'Margin', text: 'Once the accumulator passes r* × 3000 ≈ ' + fmt(c.rc * 3000, 3) + ' psia the orifice unchokes and the flow tapers, so the design goes a little larger. ' + o.d + ' in passes ' + fmt(lbmToScfm('n2', mRef), 3) + ' scfm while choked. A test ends near 2330 psia, with the gas peaking about 602 °R, just under the 610 °R limit.',
            tex: al('\\dot m&=' + n(o.Cd, 3) + '\\times' + n(area(o.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mRef, 4) + u('lbm/s')) }],
        alternatives: [{ title: 'A bigger orifice, 0.0315 in', stars: 0, text: 'Fills faster and ends higher, but the faster compression takes the gas to about 611 °R, just over the limit.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'o1'; })[0].params.d = 0.0315; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 2330, tol: 0.03 }, { probe: { id: 'TC-1', qty: 'T' }, at: 'max', approx: 602, tol: 0.01 }],
        result: 'A test ends at about 2330 psia with the gas never above about 602 °R.'
      };
    },

    'pressurant': function (m) {
      var rg = part(m, 'r1'), thr = part(m, 'thr'), c = choke('he', 300, 528), mt = c.flux * thr.Cd * area(thr.d);
      var V = part(m, 'btl').V, m0 = rho('he', 4500, 528) * V, mE = m0 - mt * 90;
      var cb = cvFlow('he', 1500, 300, 528, rg.Cv, rg.xT), x = mt / cb.m;
      return {
        summary: 'A regulator, Cv ' + rg.Cv + ', set at ' + rg.set + ' psia with ' + rg.droop + ' % droop, between the bottle and the injector.',
        steps: [
          { title: 'What the injector draws', text: 'At 300 psia the injector (' + thr.d + ' in, Cd ' + thr.Cd + ') is choked, so its flow is fixed by that pressure.',
            tex: al('\\dot m&=C_dA\\,\\frac{\\dot m}{C_dA}', '&=' + n(thr.Cd, 3) + '\\times' + n(area(thr.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mt, 4) + u('lbm/s') + '=' + n(lbmToScfm('he', mt), 3) + u('scfm')) },
          { title: 'How far the bottle falls', text: 'The burn takes ' + fmt(100 * mt * 90 / m0, 2) + ' % of the helium. The rest expands and cools, so the bottle ends well below its isothermal pressure: a test reads about 1760 psia at 90 s.',
            tex: al('m_0&=' + n(m0, 4) + u('lbm'), 'm_{90}&=' + n(m0, 4) + '-' + n(mt, 4) + '\\times90', '&=' + n(mE, 4) + u('lbm')) },
          { title: 'Regulator opening and droop', text: 'Even at a pessimistic 1500 psia in the bottle, the regulator (Cv ' + rg.Cv + ', x_T ' + rg.xT + ') is choked and only opens a few percent, so its droop is under 1 psi. The opening h is the injector flow over the regulator\'s full-open flow. The set point is 300 psia plus the droop and the small loss in the line to the injector, kept in the middle of the band.',
            tex: al.apply(null, cb.tex.concat(['h&=\\frac{' + n(mt, 4) + '}{' + n(cb.m, 4) + '}=' + n(x, 3),
              '\\delta\\,h\\,p_{set}&=' + n(rg.droop / 100, 2) + '\\times' + n(x, 3) + '\\times' + n(rg.set) + '=' + n(rg.droop / 100 * x * rg.set, 3) + u('psi')])) }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 302.5, tol: 0.01 }, { probe: { id: 'btl', qty: 'p' }, at: 'end', approx: 1764, tol: 0.03 }],
        result: 'A test holds PT-1 at 302 to 303 psia for the whole burn.'
      };
    },

    'fail-safe': function (m) {
      var rv = part(m, 'rv'), use = part(m, 'use'), reg = part(m, 'reg'), cf = cvFlow('n2', 600, 14.696, 528, reg.Cv, reg.xT), mf = cf.m;
      var pr = rv.set * 1.1, cu = choke('n2', pr, 528), md = cu.flux * use.Cd * area(use.d), CdA = (mf - md) / cu.flux, d = bore(CdA, 0.8);
      return {
        summary: 'A relief valve, ' + rv.d + ' in, set at ' + rv.set + ' psia, on the vessel and venting to atmosphere through its own short lines.',
        steps: [
          { title: 'Worst case: the regulator fails open', text: 'Wide open, the regulator (Cv ' + reg.Cv + ', x_T ' + reg.xT + ') is choked from the 600 psia supply, so Y = 2/3 and x is held at F_γ x_T.',
            tex: al.apply(null, cf.tex.concat(['&=' + n(lbmToScfm('n2', mf), 3) + u('scfm')])) },
          { title: 'Set pressure', text: 'The valve is fully open at 10 % over set. That must be at or below the 150 psia rating, and set must sit above the 120 psia normal pressure so nothing is vented in normal running.',
            tex: al('1.1\\,p_{set}&\\le150\\ \\Rightarrow\\ p_{set}\\le136', 'p_{set}&=' + n(rv.set) + ',\\quad 1.1\\,p_{set}=' + n(pr, 4)) },
          { title: 'Relief size', text: 'At ' + fmt(pr, 4) + ' psia the process demand takes ' + fmt(lbmToScfm('n2', md), 3) + ' scfm; the relief takes the rest. The valve has Cd 0.8. The reference rounds up to ' + rv.d + ' in for the losses in its inlet and vent lines.',
            tex: al('C_dA&=\\frac{\\dot m_f-\\dot m_{use}}{(\\dot m/C_dA)_{' + n(pr, 3) + '}}', '&=\\frac{' + n(mf, 4) + '-' + n(md, 4) + '}{' + n(cu.flux, 4) + '}=' + n(CdA, 4) + u('in^2'), 'd&=' + n(d, 3) + u('in')) }],
        alternatives: [{ title: 'A burst disc instead', stars: 3,
          text: 'A 0.28 in disc rupturing at 125 psid also passes all objectives and costs less. The relief is still the usual choice: it shuts again once the pressure falls, while a disc dumps the vessel and has to be replaced before the plant restarts.',
          edit: function (d) { var c = d.components.filter(function (x) { return x.id === 'rv'; })[0]; c.type = 'burst'; c.params = { dp: 125, d: 0.28 }; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'max', approx: 143, tol: 0.02 }],
        result: 'A test keeps the vessel at about 143 psia at most after the failure, below its 150 psia rating, and nothing vents before 20 s.'
      };
    },

    'long-haul': function (m) {
      var tool = part(m, 'tool'), Dref = m.solution.edits.line.D, c = choke('air', 100, 537), mt = c.flux * tool.Cd * area(tool.d);
      var g = Gas.gas('air'), Lft = 80 / 0.3048, K = 2, T = 537, mu = g.viscosity(T / 1.8) / U.LBM * U.FT;
      function at(Din) {
        var Dft = Din / 12, G = mt / (Math.PI / 4 * Dft * Dft), Re = G * Dft / mu, f = Flow.frictionFactor(Re, 0.00006 / Din), p1 = 130 * 144, p2 = 100 * 144;
        for (var i = 0; i < 60; i++) p2 = Math.sqrt(Math.max(1, p1 * p1 - G * G * Rus('air') * T / GC * (f * Lft / Dft + K + 1 + 2 * Math.log(p1 / p2))));
        return { G: G, Re: Re, f: f, p2: p2 / 144, fLD: f * Lft / Dft };
      }
      var Dsm = 0.5, a = at(Dref), s = at(Dsm);
      return {
        summary: 'Open the existing 80 m line up from 0.25 in to ' + Dref + ' in bore. Nothing else is needed.',
        steps: [
          { title: 'What the tool draws', text: 'At 100 psia the tool (' + tool.d + ' in, Cd ' + tool.Cd + ') is choked.',
            tex: al('\\dot m&=' + n(tool.Cd, 2) + '\\times' + n(area(tool.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mt, 4) + u('lbm/s') + '=' + n(lbmToScfm('air', mt), 3) + u('scfm')) },
          { title: 'Friction at ' + Dref + ' in', text: 'Smooth copper, ε = 0.00006 in. Mass flux, Reynolds number and the Haaland friction factor.',
            tex: al('G&=' + n(a.G, 4) + u('lbm/(ft^2 s)'), 'Re&=' + n(a.Re, 4) + ',\\quad f=' + n(a.f, 4), 'f\\frac{L}{D}&=' + n(a.fLD, 4)) },
          { title: 'Pressure at the tool', text: 'Solve the isothermal pipe equation for p₂ with p₁ = 130 psia and K = 2 (Z ≈ 1 here). One size smaller, ' + Dsm + ' in, leaves only ' + fmt(s.p2, 3) + ' psia.',
            tex: al('p_2^2&=p_1^2-\\frac{G^2 R\\,T}{g_c}', '&\\quad\\times\\left[f\\frac{L}{D}+K+1+2\\ln\\frac{p_1}{p_2}\\right]', 'p_2&=' + n(a.p2, 4) + u('psia') + '\\ (' + Dref + u('in') + ')', 'p_2&=' + n(s.p2, 4) + u('psia') + '\\ (' + Dsm + u('in') + ')') }],
        alternatives: [{ title: 'One size smaller', stars: 0, text: Dsm + ' in is cheaper but leaves the tool just under 100 psia, so the objective fails.',
          edit: function (d) { d.pipes.filter(function (x) { return x.id === 'line'; })[0].params.D = Dsm; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 106, tol: 0.02 }],
        result: 'A test holds the tool inlet at about 106 psia. The real line runs a little lower than this steady estimate because the tool and line settle together.'
      };
    },

    'h2-fuel': function (m) {
      var hx = part(m, 'hx'), o = part(m, 'o1'), c = choke('h2', 6500, hx.Tout), mf = c.flux * o.Cd * area(o.d);
      var V = part(m, 'car').V, r0 = rho('h2', 300, 528), r1 = rho('h2', 4800, 600), dm = (r1 - r0) * V;
      return {
        summary: 'Precool the hydrogen to ' + hx.Tout + ' °R (−40 °F) with a heat exchanger, then fill through a ' + o.d + ' in orifice (Cd ' + o.Cd + ').',
        steps: [
          { title: 'Why precool', text: 'Without the cooler, a fill fast enough to finish in time takes the tank to about 738 °R, far over the 645 °R limit: hydrogen warms when throttled and the tank heats by compression. Stations precool to about 420 °R.',
            tex: al('T_{out}&=' + n(hx.Tout) + u('^{\\circ}R') + '=' + n(U.rToF(hx.Tout), 3) + u('^{\\circ}F')) },
          { title: 'Gas needed', text: 'From 300 psia at 528 °R to 4800 psia at about 600 °R (the tank warms as it fills). At this pressure hydrogen is far from ideal: Z ≈ ' + fmt(c.Z, 3) + ' at the dispenser.',
            tex: al('\\Delta m&=V(\\rho_{4800}-\\rho_{300})', '&=' + n(V, 4) + '\\times(' + n(r1, 4) + '-' + n(r0, 4) + ')', '&=' + n(dm, 4) + u('lbm')) },
          stepFlux(c, 'Choked flow from the cooled dispenser'),
          { title: 'Fill time', text: 'At ' + o.d + ' in the tank reaches 4800 psia with time to spare. Anything from about 0.040 to 0.044 in works; much larger and the tank passes its 6340 psia rating before the test ends, since nothing stops the fill.',
            tex: al('\\dot m&=' + n(o.Cd, 3) + '\\times' + n(area(o.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mf, 4) + u('lbm/s'), 't&\\approx\\frac{' + n(dm, 4) + '}{' + n(mf, 4) + '}=' + n(dm / mf, 3) + u('s')) }],
        alternatives: [{ title: 'A bigger orifice, 0.0455 in', stars: 0, text: 'Faster, but the tank keeps filling after 4800 psia and passes 6340 psia before the test ends. A real dispenser would stop at the target; here the orifice size has to do it.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'o1'; })[0].params.d = 0.0455; } },
          { title: 'Skip the cooler', stars: 0, text: 'The same orifice with no cooler fills in time but overheats the tank (about 738 °R) and overshoots 6340 psia.',
          edit: function (d) {
            d.components = d.components.filter(function (x) { return x.id !== 'hx'; });
            d.pipes = d.pipes.filter(function (x) { return x.id !== 'p1' && x.id !== 'p2'; });
            d.pipes.push({ id: 'p1', a: { c: 'disp', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 1, D: 0.25 } });
          } }],
        checks: [{ probe: { id: 'TC-1', qty: 'T' }, at: 'max', approx: 617, tol: 0.01 }, { probe: { id: 'PT-1', qty: 'p' }, at: 'max', approx: 6248, tol: 0.01 },
          { probe: { id: 'PT-1', qty: 'p' }, at: 'reach', value: 4800, approx: 128, tol: 0.03 }],
        result: 'A test reaches 4800 psia at about 128 s; the tank peaks near 617 °R and 6250 psia.'
      };
    },

    'code-line': function (m) {
      var r1 = part(m, 'r1'), seg = { D: 4.26, t: 0.12, grade: 'b' };
      var P3 = Comp.designPressure(Object.assign(Comp.defaults('pipe'), seg, { F: '0.5' })), P4 = Comp.designPressure(Object.assign(Comp.defaults('pipe'), seg, { t: 0.157, F: '0.5' }));
      var S = Comp.GRADES.b.smys, Do = seg.D + 2 * seg.t, q = 2500 * rhoS('n2') / 60, cr = cvFlow('n2', 1160, r1.set, 519, r1.Cv, r1.xT), x = q / cr.m;
      return {
        summary: 'A regulator, Cv ' + r1.Cv + ', set at ' + r1.set + ' psia, between the compressor station and the line. It caps both sections below the Class 3 limit, also when the customer stops drawing.',
        steps: [
          { title: 'The weakest section', text: 'API 5L Grade B, 0.12 in wall, now in Class 3 (F = 0.5). B31.8 gives a gauge pressure; add 14.7 for the regulator, which is set in psia.',
            tex: al('P&=\\frac{2\\,S\\,t}{D_o}\\,F', '&=\\frac{2\\times' + n(S) + '\\times' + n(seg.t) + '}{' + n(Do, 4) + '}\\times0.5', '&=' + n(P3, 4) + u('psig') + '=' + n(P3 + U.P_ATM_PSIA, 4) + u('psia')) },
          { title: 'Set point', text: 'A regulator locks up at its set pressure when the customer shuts in, so set must be at or below ' + fmt(P3 + U.P_ATM_PSIA, 4) + ' psia. ' + r1.set + ' psia leaves some margin. At full customer flow the outlet droops by about ' + fmt(r1.droop / 100 * x * r1.set, 2) + ' psi (opening h from the next step), and the line still delivers over 2500 scfm.',
            tex: al('p_{set}&=' + n(r1.set) + '\\le' + n(P3 + U.P_ATM_PSIA, 4) + u('psia'), '\\delta\\,h\\,p_{set}&=' + n(r1.droop / 100, 2) + '\\times' + n(x, 3) + '\\times' + n(r1.set), '&=' + n(r1.droop / 100 * x * r1.set, 3) + u('psi')) },
          { title: 'Regulator size', text: 'Full-open flow of a Cv ' + r1.Cv + ' regulator from the 1160 psia station to about ' + r1.set + ' psia. That drop is under F_γ x_T, so it is not choked. The opening h for 2500 scfm is well under 1, so the regulator has authority to spare.',
            tex: al.apply(null, cr.tex.concat(['\\dot m_{2500}&=' + n(q, 4) + u('lbm/s'), 'h&=\\frac{' + n(q, 4) + '}{' + n(cr.m, 4) + '}=' + n(x, 3)])) }],
        alternatives: [{ title: 'Relay the Class 3 section, 0.157 in wall', stars: 2,
          text: 'A 0.157 in wall raises its design pressure to ' + fmt(P4, 4) + ' psig, above the station\'s 1145 psig, so a straight connection is safe. It is the other fix B31.8 allows, but 200 m of new pipe costs far more than a regulator, so it misses par.',
          edit: null, alt: true }],
        checks: [{ probe: { id: 'PT-2', qty: 'p' }, at: 'max', approx: 925, tol: 0.01 }],
        result: 'A test delivers about 2600 to 2700 scfm and both sections peak at about 910 psig, under the Class 3 limit of ' + fmt(P3, 4) + ' psig.'
      };
    },

    'pneumatic-test': function (m) {
      var bd = part(m, 'bd'), regSet = m.solution.edits.reg.set, reg = part(m, 'reg'), cf = cvFlow('n2', 3000, 14.696, 528, reg.Cv, reg.xT), mf = cf.m;
      var pr = bd.dp + U.P_ATM_PSIA, cd = choke('n2', pr, 528), CdA = mf / cd.flux, d = bore(CdA, 0.7);
      return {
        summary: 'Set the test regulator to ' + regSet + ' psia, and protect the spool with a ' + bd.d + ' in burst disc rated ' + bd.dp + ' psid, venting through 1 in lines.',
        steps: [
          { title: 'The test window in psia', text: 'B31.3 sets the window in gauge pressure; the regulator works in absolute.',
            tex: al('1.1\\times150&=165\\ \\mathrm{psig}=179.7\\ \\mathrm{psia}', '1.33\\times150&=199.5\\ \\mathrm{psig}=214.2\\ \\mathrm{psia}') },
          { title: 'Regulator set point', text: regSet + ' psia sits in the lower part of the window: high enough to clear 179.7 psia during the fill, with room above it for the disc.',
            tex: al('179.7&<p_{set}=' + n(regSet) + '<214.2') },
          { title: 'Burst pressure', text: 'The disc sees the spool\'s gauge pressure. It must hold through the test and rupture before 214.2 psia.',
            tex: al('p_{burst}&=' + n(bd.dp) + '+14.7=' + n(pr, 4) + u('psia'), '&' + n(regSet) + '<' + n(pr, 4) + '<214.2') },
          { title: 'Disc size', text: 'Failed open, the regulator (Cv ' + reg.Cv + ') is choked from the 3000 psia cart. The disc (Cd 0.7) must pass that at its burst pressure. The reference uses ' + bd.d + ' in, about twice this, because the lines to and from the disc lose pressure too.',
            tex: al.apply(null, cf.tex.concat(['&=' + n(lbmToScfm('n2', mf), 3) + u('scfm'), 'd&\\ge\\sqrt{\\frac{4\\times' + n(CdA, 4) + '}{\\pi\\times0.7}}=' + n(d, 3) + u('in')])) }],
        alternatives: [{ title: 'A relief valve instead', stars: 2,
          text: 'A 0.8 in relief set at 192 psia also keeps the spool under 214.2 psia, but it costs more than par: a relief valve is the dearer part, and it only reaches full lift 10 % over set, which leaves a narrow window.',
          edit: function (d) { var c = d.components.filter(function (x) { return x.id === 'bd'; })[0]; c.type = 'relief'; c.params = { set: 192, d: 0.8 }; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'max', approx: 210, tol: 0.02 }],
        result: 'A test holds the spool at 188 to 189 psia, the disc ruptures at about 243 s, and the spool peaks near 210 psia.'
      };
    }
  };

  function fmtD(d) { return fmt(d, 3) + ' in'; }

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
