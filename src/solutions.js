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

  function lbmToScf(id, m) { return m / rhoS(id); }

  // One bottle of a rack at its fill state: real-gas mass and standard volume.
  function bottle(id, P) {
    var V = P.Vw, r = rho(id, P.p0, P.T0), g = Gas.gas(id), K = P.T0 / 1.8;
    return { V: V, rho: r, m: r * V, Z: g.state(K, g.density(P.p0 * U.PSI, K)).Z };
  }
  function stepBottle(id, P, b) {
    return { title: 'Gas in one K bottle', text: 'Water volume ' + P.Vw + ' ft³, filled to ' + P.p0 + ' psia at ' + P.T0 + ' °R (70 °F). The density comes from the Peng-Robinson model, so $Z=' + fmt(b.Z, 4) + '$ is included.',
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

  // The same for a regulator wide open, rated by Cv and xT (ISA-75.01).
  function needInletCv(id, mdot, Cv, xT, pOut, T) {
    var lo = pOut, hi = 2 * pOut, f = function (p) { return cvFlow(id, p, pOut, T, Cv, xT).m; };
    while (f(hi) < mdot) hi *= 2;
    for (var i = 0; i < 60; i++) { var mid = 0.5 * (lo + hi); if (f(mid) < mdot) lo = mid; else hi = mid; }
    return hi;
  }

  // Step: the flow a regulator has to pass. Its capacity follows from its Cv and the inlet pressure, not from a rating.
  function stepRegFlow(Q, qPeak, Cv, why) {
    return { title: 'Regulator flow', text: why + ' A regulator has no rated flow to pick: its capacity follows from its Cv and the inlet pressure, and Cv ' + Cv + ' passes this with the outlet still inside its droop.',
      tex: al('Q_{peak}&\\approx' + n(qPeak, 3) + u('scfm')) };
  }

  /* ---------- reusable steps ---------- */

  function stepMassFlow(id, Q, why) {
    var m = Q * rhoS(id) / 60;
    return { m: m, step: { title: 'Mass flow from the scfm target', text: why || 'scfm is a mass flow in disguise: multiply by the gas density at standard conditions.',
      tex: al('\\dot m&=\\frac{Q_s\\,\\rho_s}{60}', '&=\\frac{' + n(Q) + '\\times' + n(rhoS(id), 4) + '}{60}', '&=' + n(m, 4) + u('lbm/s')) } };
  }

  function stepFlux(c, label) {
    return { title: label || 'Choked flow per unit area',
      text: 'With the downstream pressure below $r^*=' + fmt(c.rc, 3) + '$ of the upstream pressure, the throat is at $M=1$ and the flow is set by the upstream total state alone. $\\kappa=' + fmt(c.k, 4) + '$ and $Z=' + fmt(c.Z, 4) + '$ come from the gas model.',
      tex: al('\\frac{\\dot m}{C_dA}&=\\frac{p_t}{\\sqrt{T_t}}\\sqrt{\\frac{\\kappa\\,g_c}{Z R}}',
        '&\\quad\\times M\\left(1+\\frac{\\kappa-1}{2}M^2\\right)^{-\\frac{\\kappa+1}{2(\\kappa-1)}}',
        '&\\quad\\text{at } M=1',
        '&=\\frac{' + n(c.p) + '}{\\sqrt{' + n(c.T) + '}}\\sqrt{\\frac{' + n(c.k, 4) + '\\times32.174}{' + n(c.Z, 4) + '\\times' + n(c.R, 4) + '}}',
        '&\\quad\\times' + n(c.ps / Math.sqrt(c.k), 4),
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
    // the part as the suggested design has it: the mission's own part with the solution's edits
    var d = M.solvedDesign(m), all = d.components.concat(d.pipes);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) {
      if (all[i].type === 'regulator') return Object.assign({ xT: Comp.REG_XT, droop: 100 * Comp.REG_DROOP }, all[i].params);
      return all[i].params.mfg !== undefined || all[i].type === 'orifice' ? Object.assign({}, all[i].params, { Cd: Comp.orificeCd(all[i].params) }) : all[i].params;
    }
    return null;
  }

  /* ---------- the missions ---------- */

  var BUILD = {
    'first-flow': function (m) {
      var o = part(m, 'o1'), mf = stepMassFlow('air', 50), c = choke('air', 115, 528), b = stepBore(mf.m, c, o.Cd,
        'A sharp-edged orifice has $C_d\\approx0.62$. This is the bore if the orifice saw the full 115 psia.');
      var c110 = choke('air', 110, 528), d110 = bore(mf.m / c110.flux, o.Cd);
      return {
        summary: 'Size the calibration orifice to a ' + o.d + ' in bore ($C_d=' + o.Cd + '$) and pipe it between the shop air and the discharge line on short 0.4 in bore pipes. Choked, it passes 50 scfm whatever happens downstream.',
        steps: [mf.step, stepFlux(c), b.step,
          { title: 'Allow for the feed pipe', text: 'The short 0.4 in pipe to the orifice loses about 5 psi at this flow, so the orifice sees about 110 psia. Sizing at 110 psia gives ' + fmtD(d110) + ', which rounds to the ' + o.d + ' in used here. Downstream, the discharge line sits near 16 psia: far below $r^*\\times110=' + fmt(c110.rc * 110, 3) + '\\ \\mathrm{psia}$, so it stays choked.',
            tex: al('p_d/p_0&\\approx\\frac{16}{110}=' + n(16 / 110, 2), '&<r^*=' + n(c110.rc, 3) + '\\ \\Rightarrow\\ \\text{choked}') }],
        checks: [{ probe: { id: 'FM-1', qty: 'mdot' }, at: 'end', approx: 50.2, tol: 0.02, text: 'FM-1 reads about 50.2 scfm' },
          { probe: { id: 'o1', qty: 'pin' }, at: 'end', approx: 110, tol: 0.02 }],
        result: 'A test reads about 50.2 scfm on FM-1, inside the 45 to 55 scfm band, with the orifice choked throughout.'
      };
    },

    'steady-feed': function (m) {
      var o = part(m, 'o1'), mf = stepMassFlow('n2', 35), c = choke('n2', 175, 528), b = stepBore(mf.m, c, o.Cd,
        'With $C_d=0.62$ this rounds to the ' + o.d + ' in used here.');
      var V = part(m, 'rcv').V, dm = mf.m * 45, r0 = rho('n2', 14.696, 528), pE = Gas.gas('n2').state(528 / 1.8, (r0 + dm / V) * U.LBM / U.FT3).p / U.PSI;
      return {
        summary: 'Size the feed orifice to a ' + o.d + ' in bore ($C_d=' + o.Cd + '$) and pipe it from the header to the receiver on short 0.4 in bore pipes. It stays choked for the whole 45 s, so the flow cannot sag as the receiver fills.',
        steps: [mf.step, stepFlux(c), b.step,
          { title: 'Does it stay choked?', text: 'In 45 s the receiver gains $\\dot m\\,t$ of gas. At 528 °R that brings it to about ' + fmt(pE, 3) + ' psia; compression heats it a little more, and a test reads about 77 psia. Both are below the choking limit, so the flow holds.',
            tex: al('\\Delta m&=' + n(mf.m, 4) + '\\times45=' + n(dm, 4) + u('lbm'), 'p_{45}&\\approx' + n(pE, 3) + u('psia'), 'r^*p_0&=' + n(c.rc, 3) + '\\times175=' + n(c.rc * 175, 3) + u('psia')) }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 77, tol: 0.03 }, { probe: { id: 'FM-1', qty: 'mdot' }, at: 'end', approx: 35.2, tol: 0.02 }],
        result: 'A test holds FM-1 at about 35.2 scfm for the whole fill, and the receiver ends near 77 psia, well below the ' + fmt(c.rc * 175, 3) + ' psia where the orifice would unchoke.'
      };
    },

    'topping-off': function (m) {
      var o = part(m, 'o1'), V = part(m, 'acc').V, r75 = rho('n2', 75, 528), r2400 = rho('n2', 2400, 605), dm = (r2400 - r75) * V, mAvg = dm / 600;
      var c = choke('n2', 3000, 528), b = stepBore(mAvg, c, o.Cd, 'That is the smallest orifice that could do it in time if it stayed choked throughout.');
      var mRef = c.flux * o.Cd * area(o.d);
      return {
        summary: 'A ' + o.d + ' in orifice ($C_d=' + o.Cd + '$) from the gas bank to the accumulator, on short 0.25 in bore pipes: as fast a fill as the 610 °R limit allows, with the walls carrying away part of the heat of compression.',
        steps: [
          { title: 'Gas needed', text: 'The fill runs to the end of the test, so the 2400 psia is read with the gas still warm, at about 605 °R. Densities from the Peng-Robinson model.',
            tex: al('\\Delta m&=V\\,(\\rho_{2400,\\,605}-\\rho_{75,\\,528})', '&=' + n(V, 4) + '\\times(' + n(r2400, 4) + '-' + n(r75, 4) + ')', '&=' + n(dm, 4) + u('lbm')) },
          { title: 'Average flow over 10 minutes', text: 'Spread over the whole test, the fill is as slow as it can be, which keeps the gas cool.',
            tex: al('\\dot m&=\\frac{' + n(dm, 4) + '}{600}=' + n(mAvg, 4) + u('lbm/s'), '&=' + n(lbmToScfm('n2', mAvg), 3) + u('scfm')) },
          stepFlux(c), b.step,
          { title: 'Margin', text: 'Once the accumulator passes $r^*\\times3000\\approx' + fmt(c.rc * 3000, 3) + '\\ \\mathrm{psia}$ the orifice unchokes and the flow tapers, so the design goes a little larger. ' + o.d + ' in passes ' + fmt(lbmToScfm('n2', mRef), 3) + ' scfm while choked. A test ends near 2500 psia, with the gas peaking about 605 °R, just under the 610 °R limit.',
            tex: al('\\dot m&=' + n(o.Cd, 3) + '\\times' + n(area(o.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mRef, 4) + u('lbm/s')) }],
        alternatives: [{ title: 'A bigger orifice, 0.0315 in', stars: 0, text: 'Fills faster and ends higher, but the faster compression takes the gas to about 611 °R, just over the limit.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'o1'; })[0].params.d = 0.0315; } },
          { title: 'A smaller orifice, 0.0285 in', stars: 0, text: 'Stays cooler, near 603 °R, but ends near 2350 psia, short of 2400.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'o1'; })[0].params.d = 0.0285; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 2500, tol: 0.03 }, { probe: { id: 'TC-1', qty: 'T' }, at: 'max', approx: 605, tol: 0.01 }],
        result: 'A test ends at about 2500 psia with the gas never above about 605 °R.'
      };
    },

    'pressurant': function (m) {
      var rg = part(m, 'r1'), thr = part(m, 'thr'), rk = part(m, 'btl'), nb = m.solution.edits.btl.n;
      var c = choke('he', 300, 528), mt = c.flux * thr.Cd * area(thr.d), mBurn = mt * m.duration;
      var b0 = bottle('he', rk), pOut = rg.set * (1 - rg.droop / 100);
      var pIn = needInletCv('he', mt, rg.Cv, rg.xT, pOut, 400), Tc = 409, qPk = 107;
      var left = rho('he', pIn, Tc) * b0.V, use = b0.m - left;
      return {
        summary: 'A rack of ' + nb + ' K bottles and a Cv ' + rg.Cv + ' regulator, set at ' + rg.set + ' psia (' + rg.droop + ' % droop), between the rack and the injector.',
        steps: [
          { title: 'What the burn uses', text: 'At 300 psia the injector (' + thr.d + ' in, $C_d=' + thr.Cd + '$) is choked, so its flow is fixed by that pressure. Over the ' + m.duration + ' s burn:',
            tex: al('\\dot m&=' + n(thr.Cd, 3) + '\\times' + n(area(thr.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mt, 4) + u('lbm/s') + '=' + n(lbmToScfm('he', mt), 3) + u('scfm'),
              'm_{burn}&=' + n(mt, 4) + '\\times' + m.duration + '=' + n(mBurn, 4) + u('lbm'), '&=' + n(lbmToScf('he', mBurn), 3) + u('scf')) },
          stepBottle('he', rk, b0),
          { title: 'Gas the regulator cannot use', text: 'Per bottle: wide open, the regulator (Cv ' + rg.Cv + ') still has to pass ' + fmt(lbmToScfm('he', mt), 3) + ' scfm with its outlet at $p_{set}(1-\\delta)=' + fmt(pOut, 3) + '\\ \\mathrm{psia}$. That takes about ' + fmt(pIn, 3) + ' psia at its inlet. Below that the regulator is wide open and the injector pressure falls with the rack. The rack is cold by then: a test of the reference rack ends near ' + Tc + ' °R, and cold gas is denser.',
            tex: al('p_{in}&\\approx' + n(pIn, 3) + u('psia'), 'm_{left}&=\\rho(p_{in},T_c)\\,V', '&=' + n(rho('he', pIn, Tc), 4) + '\\times' + n(b0.V, 4), '&=' + n(left, 4) + u('lbm'), 'm_{use}&=' + n(b0.m, 4) + '-' + n(left, 4) + '=' + n(use, 4) + u('lbm')) },
          { title: 'Bottles', text: 'Divide the burn by the usable gas per bottle and round up. Two bottles hold enough helium in total, but not enough usable helium.',
            tex: al('N&\\ge\\frac{m_{burn}}{m_{use}}=\\frac{' + n(mBurn, 4) + '}{' + n(use, 4) + '}=' + n(mBurn / use, 3), '&\\Rightarrow\\ N=' + nb) },
          stepRegFlow(lbmToScfm('he', mt), qPk, rg.Cv, 'The injector takes ' + fmt(lbmToScfm('he', mt), 3) + ' scfm at the start. As the rack blows down the gas reaching it gets colder, and a choked injector passes more of colder gas: a test peaks near ' + qPk + ' scfm at the end of the burn.')],
        alternatives: [{ title: 'Two bottles', stars: 0, text: 'The regulator goes wide open at about 198 s, with the rack near 300 psia, and the injector pressure falls out of the band. About 21 scf is still in the bottles at the end.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'btl'; })[0].params.n = 2; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 301, tol: 0.01 }, { probe: { id: 'btl', qty: 'T' }, at: 'end', approx: Tc, tol: 0.02 },
          { probe: { id: 'btl', qty: 'p' }, at: 'end', approx: 499, tol: 0.03 }, { probe: { id: 'r1', qty: 'mdot' }, at: 'max', approx: qPk, tol: 0.03 }],
        result: 'A test holds PT-1 at 300 to 303 psia for the whole burn. The rack ends near 499 psia and ' + Tc + ' °R, with gas to spare.'
      };
    },

    'purge-cart': function (m) {
      var rg = part(m, 'r1'), rk = part(m, 'rack'), ed = m.solution.edits, nb = ed.rack.n, dNoz = ed.noz.d, Q = 45;
      var mf = stepMassFlow('n2', Q), need = mf.m * m.duration, b0 = bottle('n2', rk);
      var pBack = 29.7, pNoz = 117, rcN = choke('n2', pNoz, 528);
      var c = choke('n2', pNoz, 528), bb = stepBore(mf.m, c, 0.62, 'The reference rounds to ' + dNoz + ' in, near the top of the band, so the small droop as the regulator opens further keeps it inside.');
      var pOut = rg.set * (1 - rg.droop / 100), pIn = needInletCv('n2', mf.m, rg.Cv, rg.xT, pOut, 480), Tc = 479, qPk = 46.4;
      var left = rho('n2', pIn, Tc) * b0.V, use = b0.m - left;
      return {
        summary: nb + ' K bottles, a Cv ' + rg.Cv + ' regulator set at ' + rg.set + ' psia, and the sonic nozzle opened up to ' + dNoz + ' in.',
        steps: [
          { title: 'Gas the purge needs', text: Q + ' scfm for ' + (m.duration / 60) + ' minutes.',
            tex: al('V_s&=' + Q + '\\times' + (m.duration / 60) + '=' + n(Q * m.duration / 60) + u('scf'), 'm&=' + n(need, 4) + u('lbm')) },
          stepBottle('n2', rk, b0),
          { title: 'Keep the nozzle choked', text: 'The enclosure holds ' + pBack + ' psia, and the 33 ft purge line adds its own loss, so the nozzle outlet sits a few psi higher. To stay choked the nozzle inlet must be above $p_{out}/r^*$. Setting the regulator at ' + rg.set + ' psia puts about ' + pNoz + ' psia on the nozzle, about twice what it needs.',
            tex: al('p_{in}&>\\frac{p_{out}}{r^*}=\\frac{' + n(pBack, 3) + '+\\Delta p_{line}}{' + n(rcN.rc, 3) + '}', '&>' + n(pBack / rcN.rc, 3) + u('psia') + '+\\frac{\\Delta p_{line}}{r^*}') },
          stepFlux(c, 'Nozzle flux at ' + pNoz + ' psia'), bb.step,
          { title: 'Gas the regulator cannot use', text: 'Per bottle: wide open, the Cv ' + rg.Cv + ' regulator needs about ' + fmt(pIn, 3) + ' psia at its inlet to pass ' + Q + ' scfm with its outlet at ' + fmt(pOut, 3) + ' psia. That gas stays in the bottles, and the rack is cold by then: a test ends near ' + Tc + ' °R.',
            tex: al('m_{left}&=\\rho(' + n(pIn, 3) + ',\\,' + Tc + ')\\times' + n(b0.V, 4), '&=' + n(left, 4) + u('lbm'), 'm_{use}&=' + n(b0.m, 4) + '-' + n(left, 4) + '=' + n(use, 4) + u('lbm')) },
          { title: 'Bottles', text: 'Three bottles hold ' + fmt(3 * lbmToScf('n2', b0.m), 3) + ' scf, just over the ' + n(Q * m.duration / 60) + ' scf the purge needs, but not once the stranded gas and the cooling are counted.',
            tex: al('N&\\ge\\frac{' + n(need, 4) + '}{' + n(use, 4) + '}=' + n(need / use, 3), '&\\Rightarrow\\ N=' + nb) },
          stepRegFlow(Q, qPk, rg.Cv, 'The regulator passes the purge flow, ' + Q + ' scfm, rising to about ' + qPk + ' scfm as the rack and the gas get colder.')],
        alternatives: [{ title: 'Three bottles', stars: 0, text: 'The regulator goes wide open at about 871 s with the rack near 120 psia. The purge flow sags out of the band before the 15 minutes are up, and the nozzle unchokes at the very end.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'rack'; })[0].params.n = 3; } }],
        checks: [{ probe: { id: 'FM-1', qty: 'mdot' }, at: 'end', approx: 44.9, tol: 0.02 }, { probe: { id: 'rack', qty: 'T' }, at: 'end', approx: Tc, tol: 0.02 },
          { probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: pNoz, tol: 0.02 }, { probe: { id: 'r1', qty: 'mdot' }, at: 'max', approx: qPk, tol: 0.03 }],
        result: 'A test holds the purge at about 45 to 47 scfm with the nozzle choked throughout. The rack ends near 530 psia with about 185 scf still usable.'
      };
    },

    'fail-safe': function (m) {
      var rv = part(m, 'rv'), use = part(m, 'use'), reg = part(m, 'reg'), p1 = part(m, 'p1'), p2 = part(m, 'p2'), cf = cvFlow('n2', 600, 14.696, 528, reg.Cv, reg.xT), mf = cf.m;
      var pr = rv.set * 1.1, cu = choke('n2', pr, 528), md = cu.flux * use.Cd * area(use.d), CdA = (mf - md) / cu.flux;
      var qAir = Comp.reliefCapacity(CdA * 0.0254 * 0.0254, rv.set), ca = choke('air', pr, 519.67);
      return {
        summary: 'A relief valve rated ' + rv.qr + ' scfm of air, set at ' + rv.set + ' psia, on the vessel\'s top port, venting to atmosphere. Its lines matter: ' + p1.L + ' ft of ' + p1.D + ' in bore from the vessel to the valve and ' + p2.L + ' ft of ' + p2.D + ' in bore from the valve to the vent. On the default 0.3 in pipes the valve cannot pass its rated flow, and the vessel goes past 150 psia.',
        steps: [
          { title: 'Worst case: the regulator fails open', text: 'Wide open, the regulator (Cv ' + reg.Cv + ', $x_T=' + reg.xT + '$) is choked from the 600 psia supply, so $Y=2/3$ and $x$ is held at $F_\\gamma x_T$.',
            tex: al.apply(null, cf.tex.concat(['&=' + n(lbmToScfm('n2', mf), 3) + u('scfm')])) },
          { title: 'Set pressure', text: 'The valve is fully open at 10 % over set. That must be at or below the 150 psia rating, and set must sit above the 120 psia normal pressure so nothing is vented in normal running.',
            tex: al('1.1\\,p_{set}&\\le150\\ \\Rightarrow\\ p_{set}\\le136', 'p_{set}&=' + n(rv.set) + ',\\quad 1.1\\,p_{set}=' + n(pr, 4)) },
          { title: 'Relief area', text: 'At ' + fmt(pr, 4) + ' psia the process demand takes ' + fmt(lbmToScfm('n2', md), 3) + ' scfm; the relief takes the rest, choked.',
            tex: al('C_dA&=\\frac{\\dot m_f-\\dot m_{use}}{(\\dot m/C_dA)_{' + n(pr, 3) + '}}', '&=\\frac{' + n(mf, 4) + '-' + n(md, 4) + '}{' + n(cu.flux, 4) + '}=' + n(CdA, 4) + u('in^2')) },
          { title: 'Rated capacity', text: 'Relief valves are bought by capacity in scfm of air at 10 % overpressure, not by bore. The same area passes this much air at ' + fmt(pr, 4) + ' psia and 60 °F. The reference rounds up to ' + rv.qr + ' scfm for the losses in its inlet and vent lines, and those lines have to be large enough: ' + p1.D + ' in in and ' + p2.D + ' in out. A burst disc is not offered here: it would protect the vessel, but it never closes again, so the plant has to shut down to replace it.',
            tex: al('Q_r&=\\frac{60\\,C_dA\\,(\\dot m/C_dA)_{air}}{\\rho_{s,air}}', '&=\\frac{60\\times' + n(CdA, 4) + '\\times' + n(ca.flux, 4) + '}{' + n(rhoS('air'), 4) + '}', '&=' + n(qAir, 3) + u('scfm')) }],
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
        summary: 'Open the existing 260 ft line up from 0.25 in to ' + Dref + ' in bore. Nothing else is needed.',
        steps: [
          { title: 'What the tool draws', text: 'At 100 psia the tool (' + tool.d + ' in, $C_d=' + tool.Cd + '$) is choked.',
            tex: al('\\dot m&=' + n(tool.Cd, 2) + '\\times' + n(area(tool.d), 4) + '\\times' + n(c.flux, 4), '&=' + n(mt, 4) + u('lbm/s') + '=' + n(lbmToScfm('air', mt), 3) + u('scfm')) },
          { title: 'Friction at ' + Dref + ' in', text: 'Smooth copper, $\\varepsilon=0.00006\\ \\mathrm{in}$. Mass flux, Reynolds number and the Haaland friction factor.',
            tex: al('G&=' + n(a.G, 4) + u('lbm/(ft^2 s)'), 'Re&=' + n(a.Re, 4) + ',\\quad f=' + n(a.f, 4), 'f\\frac{L}{D}&=' + n(a.fLD, 4)) },
          { title: 'Pressure at the tool', text: 'Solve the isothermal pipe equation for $p_2$ with $p_1=130\\ \\mathrm{psia}$ and $K=2$ ($Z\\approx1$ here). One size smaller, ' + Dsm + ' in, leaves only ' + fmt(s.p2, 3) + ' psia.',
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
        summary: 'Precool the hydrogen to ' + hx.Tout + ' °R (−40 °F) with a heat exchanger, then fill through a ' + o.d + ' in orifice ($C_d=' + o.Cd + '$).',
        steps: [
          { title: 'Why precool', text: 'Without the cooler, a fill fast enough to finish in time takes the tank to about 738 °R, far over the 645 °R limit: hydrogen warms when throttled and the tank heats by compression. Stations precool to about 420 °R.',
            tex: al('T_{out}&=' + n(hx.Tout) + u('^{\\circ}R') + '=' + n(U.rToF(hx.Tout), 3) + u('^{\\circ}F')) },
          { title: 'Gas needed', text: 'From 300 psia at 528 °R to 4800 psia at about 600 °R (the tank warms as it fills). At this pressure hydrogen is far from ideal: $Z\\approx' + fmt(c.Z, 3) + '$ at the dispenser.',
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
            d.pipes.push({ id: 'p1', a: { c: 'disp', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 3, D: 0.25 } });
          } }],
        checks: [{ probe: { id: 'TC-1', qty: 'T' }, at: 'max', approx: 617, tol: 0.01 }, { probe: { id: 'PT-1', qty: 'p' }, at: 'max', approx: 6248, tol: 0.01 },
          { probe: { id: 'PT-1', qty: 'p' }, at: 'reach', value: 4800, approx: 128, tol: 0.03 }],
        result: 'A test reaches 4800 psia at about 128 s; the tank peaks near 617 °R and 6250 psia.'
      };
    },

    'code-line': function (m) {
      var r1 = part(m, 'sreg'), set = m.solution.edits.sreg.set, rv = part(m, 'rv'), seg = { D: 4.26, t: 0.12, grade: 'b' };
      var P3 = Comp.designPressure(Object.assign(Comp.defaults('pipe'), seg, { F: '0.5' })), P4 = Comp.designPressure(Object.assign(Comp.defaults('pipe'), seg, { t: 0.157, F: '0.5' }));
      var Pb = Comp.allowedBuildup(Object.assign(Comp.defaults('pipe'), seg, { F: '0.5' })), P75 = P3 * 0.75 / 0.5;
      var S = Comp.GRADES.b.smys, Do = seg.D + 2 * seg.t, q = 2500 * rhoS('n2') / 60, cr = cvFlow('n2', 1160, set, 519, r1.Cv, r1.xT), x = q / cr.m;
      var lift = 1.1 * rv.set, cf = cvFlow('n2', 1160, lift, 519, r1.Cv, r1.xT);
      return {
        summary: 'Set the station regulator (Cv ' + r1.Cv + ') to ' + set + ' psia so it locks up below the Class 3 limit, and protect the line against its failure with a relief valve set at ' + rv.set + ' psia, rated ' + rv.qr + ' scfm, on the line inlet.',
        steps: [
          { title: 'The weakest section', text: 'API 5L Grade B, 0.12 in wall, now in Class 3 ($F=0.5$). B31.8 gives a gauge pressure; add 14.7 for the regulator, which is set in psia.',
            tex: al('P&=\\frac{2\\,S\\,t}{D_o}\\,F', '&=\\frac{2\\times' + n(S) + '\\times' + n(seg.t) + '}{' + n(Do, 4) + '}\\times0.5', '&=' + n(P3, 4) + u('psig') + '=' + n(P3 + U.P_ATM_PSIA, 4) + u('psia')) },
          { title: 'Set point', text: 'A regulator locks up at its set pressure when the customer shuts in, so set must be at or below ' + fmt(P3 + U.P_ATM_PSIA, 4) + ' psia. ' + set + ' psia leaves room for the relief above it. At full customer flow the outlet droops by about ' + fmt(r1.droop / 100 * x * set, 2) + ' psi (opening $h$ from the next step), and the line still delivers over 2500 scfm.',
            tex: al('p_{set}&=' + n(set) + '\\le' + n(P3 + U.P_ATM_PSIA, 4) + u('psia'), '\\delta\\,h\\,p_{set}&=' + n(r1.droop / 100, 2) + '\\times' + n(x, 3) + '\\times' + n(set), '&=' + n(r1.droop / 100 * x * set, 3) + u('psi')) },
          { title: 'Regulator opening', text: 'Full-open flow of the Cv ' + r1.Cv + ' regulator from the 1160 psia station to about ' + set + ' psia. That drop is under $F_\\gamma x_T$, so it is not choked. The opening $h$ for 2500 scfm is well under 1, so the regulator has authority to spare.',
            tex: al.apply(null, cr.tex.concat(['\\dot m_{2500}&=' + n(q, 4) + u('lbm/s'), 'h&=\\frac{' + n(q, 4) + '}{' + n(cr.m, 4) + '}=' + n(x, 3)])) },
          { title: 'Allowed buildup', text: 'The station can deliver 1145 psig, more than the Class 3 MAOP, so B31.8 para. 845.1 (and 854.3, for a section whose MAOP was lowered) needs relief or pressure-limiting devices. The Class 3 pipe runs at 50 % of SMYS at its MAOP, at or below 72 %, so para. 845.4.1 lets the pressure build up during the upset to the lesser of MAOP + 10 % and the pressure for 75 % of SMYS.',
            tex: al('p_{allow}&=\\min(1.1\\,P,\\ \\tfrac{0.75}{F}\\,P)', '&=\\min(' + n(1.1 * P3, 4) + ',\\ ' + n(P75, 4) + ')', '&=' + n(Pb, 4) + u('psig') + '=' + n(Pb + U.P_ATM_PSIA, 4) + u('psia')) },
          { title: 'Relief valve', text: 'Set at ' + rv.set + ' psia, above the ' + set + ' psia lock-up so it stays shut in normal running, and fully open at 110 % of set, ' + fmt(lift, 4) + ' psia, below ' + fmt(Pb + U.P_ATM_PSIA, 4) + ' psia. There it must pass the failed-open regulator flow: from the station to ' + fmt(lift, 4) + ' psia that is about ' + fmt(lbmToScfm('n2', cf.m), 3) + ' scfm. A rating of ' + rv.qr + ' scfm (air) leaves a margin for the inlet line.',
            tex: al.apply(null, ['p_{lift}&=1.1\\times' + n(rv.set) + '=' + n(lift, 4) + u('psia')].concat(cf.tex, ['&=' + n(lbmToScfm('n2', cf.m), 3) + u('scfm')])) }],
        alternatives: [{ title: 'A monitor regulator instead', stars: 2,
          text: 'A second regulator, Cv 20, set at 945 psia between the station regulator and the line, stays wide open in normal running and takes over at 945 psia when the station regulator fails (para. 845.4.2). Nothing is vented, but a regulator big enough not to starve the customer costs far more than a relief valve, so it misses the third star.',
          edit: function (d) {
            d.components = d.components.filter(function (c) { return c.id !== 'rv' && c.id !== 'v1'; });
            d.pipes = d.pipes.filter(function (p) { return p.id !== 'p1' && p.id !== 'p2' && p.id !== 'p3'; });
            d.components.push({ id: 'mon', type: 'regulator', x: 265, y: 240, params: { set: 945, Cv: 20 } });
            d.pipes.push({ id: 'p1', a: { c: 'sreg', p: 'out' }, b: { c: 'mon', p: 'in' }, params: { L: 3, D: 2 } },
              { id: 'p2', a: { c: 'mon', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 3, D: 2 } });
          } },
        { title: 'Relay the Class 3 section, 0.157 in wall', stars: 2,
          text: 'A 0.157 in wall raises its design pressure to ' + fmt(P4, 4) + ' psig, above the station\'s 1145 psig, so even a failed regulator cannot overpressure it and no relief is needed. It is the other fix B31.8 allows (para. 854.2(d)), but 650 ft of new pipe costs far more than a relief valve, so it misses the third star.',
          edit: null, alt: true }],
        checks: [{ probe: { id: 'PT-2', qty: 'p' }, at: 'max', approx: 1009, tol: 0.01 }],
        result: 'A test delivers about 2700 scfm and both sections peak at about 910 psig in normal running, under the Class 3 limit of ' + fmt(P3, 4) + ' psig. After the regulator fails at 240 s the relief lifts and the Class 3 section peaks near 994 psig, under its ' + fmt(Pb, 4) + ' psig allowed buildup.'
      };
    },

    'pneumatic-test': function (m) {
      var bd = part(m, 'bd'), regSet = m.solution.edits.reg.set, reg = part(m, 'reg'), cf = cvFlow('n2', 3000, 14.696, 528, reg.Cv, reg.xT), mf = cf.m;
      var tp = regSet - U.P_ATM_PSIA, pr = bd.dp + U.P_ATM_PSIA, cd = choke('n2', pr, 528), CdA = mf / cd.flux, d = bore(CdA, 0.7);
      return {
        summary: 'Set the test regulator to ' + regSet + ' psia, and protect the spool with a ' + bd.d + ' in burst disc rated ' + bd.dp + ' psid, venting through 1 in lines.',
        steps: [
          { title: 'The test window in psia', text: 'B31.3 sets the window in gauge pressure; the regulator works in absolute.',
            tex: al('1.1\\times150&=165\\ \\mathrm{psig}=179.7\\ \\mathrm{psia}', '1.33\\times150&=199.5\\ \\mathrm{psig}=214.2\\ \\mathrm{psia}') },
          { title: 'Regulator set point', text: regSet + ' psia sits in the lower part of the window: high enough to clear 179.7 psia during the fill and to hold it there for the 10 minutes of para. 345.2.2(a), with room above it for the disc.',
            tex: al('179.7&<p_{set}=' + n(regSet) + '<214.2') },
          { title: 'Burst pressure', text: 'The disc sees the spool\'s gauge pressure. It must hold through the test and rupture before 214.2 psia.',
            tex: al('p_{burst}&=' + n(bd.dp) + '+14.7=' + n(pr, 4) + u('psia'), '&' + n(regSet) + '<' + n(pr, 4) + '<214.2') },
          { title: 'Relief set limit', text: 'B31.3 para. 345.5.2 caps a pneumatic test\'s relief device at the test pressure plus the lesser of 50 psi and 10 % of it. The regulator locks up the spool at ' + fmt(tp, 4) + ' psig, so the disc may rupture at no more than ' + fmt(tp + Math.min(50, 0.1 * tp), 4) + ' psig. ' + bd.dp + ' psid clears it; anything near the 199.5 psig limit would not.',
            tex: al('TP&=' + n(regSet) + '-14.7=' + n(tp, 4) + u('psig'), 'p_{rel}&\\le TP+\\min(50,\\ 0.1\\,TP)=' + n(tp + Math.min(50, 0.1 * tp), 4) + u('psig'), '&' + n(bd.dp) + '<' + n(tp + Math.min(50, 0.1 * tp), 4)) },
          { title: 'Disc size', text: 'Failed open, the regulator (Cv ' + reg.Cv + ') is choked from the 3000 psia cart. The disc ($C_d=0.7$) must pass that at its burst pressure. The reference uses ' + bd.d + ' in, about twice this, because the lines to and from the disc lose pressure too.',
            tex: al.apply(null, cf.tex.concat(['&=' + n(lbmToScfm('n2', mf), 3) + u('scfm'), 'd&\\ge\\sqrt{\\frac{4\\times' + n(CdA, 4) + '}{\\pi\\times0.7}}=' + n(d, 3) + u('in')])) }],
        alternatives: [{ title: 'A relief valve instead', stars: 2,
          text: 'A relief rated 600 scfm of air and set at 192 psia (177.3 psig, inside the 345.5.2 limit) also keeps the spool under 214.2 psia, but it costs too much for the third star: a relief valve is the dearer part, and it only reaches full lift 10 % over set, which leaves a narrow window.',
          edit: function (d) { var c = d.components.filter(function (x) { return x.id === 'bd'; })[0]; c.type = 'relief'; c.params = { set: 192, qr: 600 }; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'peak', approx: 203, tol: 0.02 }],
        result: 'A test holds the spool at 188 to 189 psia from 120 s to 720 s, the disc ruptures at about 782 s, just after the regulator fails, and the spool peaks near 203 psia.'
      };
    },

    'strength-test': function (m) {
      var sec = part(m, 'sec'), reg = part(m, 'reg'), ts = m.test, tr = part(m, 'tr');
      var P = Comp.designPressure(Object.assign(Comp.defaults('line'), sec)), S = Comp.GRADES[sec.grade].smys, Do = sec.D + 2 * sec.t, F = parseFloat(sec.F);
      var lo = ts.lo * ts.mop, hi = ts.hi * P, A = U.P_ATM_PSIA, set = reg.set, tp = set - A, maop = Math.min(tp / ts.lo, P);
      var V = area(sec.D) / 144 * sec.L, r1 = rho('air', lo + A, tr.T), r0 = rho('air', A, tr.T), dm = (r1 - r0) * V;
      var c0 = cvFlow('air', tr.p, A, tr.T, reg.Cv, reg.xT), c1 = cvFlow('air', tr.p, lo + A, tr.T, reg.Cv, reg.xT), mAvg = 0.5 * (c0.m + c1.m), tf = dm / mAvg;
      var Q0 = lbmToScfm('air', c0.m);
      return {
        summary: 'Feed the section from the trailer through one regulator, Cv ' + reg.Cv + ', set at ' + set + ' psia. It fills the line inside 30 minutes and then holds it in the test window for the 2 hours.',
        steps: [
          { title: 'Design pressure', text: 'API 5L X42 has SMYS ' + n(S).replace(/\\,/g, ',') + ' psi. The 6.313 in bore with a ' + sec.t + ' in wall gives a ' + fmt(Do, 4) + ' in outside diameter. Class 2 takes $F=' + sec.F + '$, and the gas is at or below 250 °F, so $T=1$.',
            tex: al('P&=\\frac{2\\,S\\,t}{D_o}\\,F', '&=\\frac{2\\times' + n(S) + '\\times' + n(sec.t) + '}{' + n(Do, 4) + '}\\times' + n(F), '&=' + n(P, 5) + u('psig')) },
          { title: 'Test window', text: 'Table 841.3.2-1, Class 2 with air: at least 1.25 times the ' + ts.mop + ' psig MOP, at most 1.25 times the design pressure. The regulator works in psia, so add 14.7.',
            tex: al('p_{min}&=1.25\\times' + n(ts.mop) + '=' + n(lo, 5) + u('psig'), '&=' + n(lo + A, 5) + u('psia'), 'p_{max}&=1.25\\times' + n(P, 5) + '=' + n(hi, 5) + u('psig'), '&=' + n(hi + A, 5) + u('psia')) },
          { title: 'Set point and MAOP', text: 'Once the line is full the regulator locks up at its set pressure, so ' + set + ' psia must sit in the window. The test sets the MAOP: the lesser of the held test pressure ÷ 1.25 and the design pressure. A set near the top of the window keeps the full ' + ts.mop + ' psig MOP with room to spare; a set just above 1389.7 psia would leave an MAOP barely at it.',
            tex: al(n(lo + A, 5) + '&<p_{set}=' + n(set) + '<' + n(hi + A, 5), 'MAOP&=\\min\\left(\\tfrac{' + n(tp, 5) + '}{1.25},\\ ' + n(P, 5) + '\\right)', '&=' + n(maop, 4) + u('psig')) },
          { title: 'Air to fill the section', text: 'The section holds ' + fmt(V, 3) + ' ft³ (' + fmt(sec.L, 4) + ' ft of 6.313 in bore) and starts at atmospheric pressure. The far end must reach 1389.7 psia. The steel wall soaks up the heat of compression, so take the gas at the trailer\'s ' + tr.T + ' °R. The densities come from the Peng-Robinson model.',
            tex: al('m&=(\\rho_1-\\rho_0)\\,V', '&=(' + n(r1, 4) + '-' + n(r0, 4) + ')\\times' + n(V, 4), '&=' + n(dm, 4) + u('lbm') + '=' + n(lbmToScf('air', dm), 4) + u('scf')) },
          { title: 'Fill time', text: 'Wide open from the ' + tr.p + ' psia trailer, the Cv ' + reg.Cv + ' regulator is choked at first. By the time the far end reaches 1389.7 psia it passes ' + fmt(lbmToScfm('air', c1.m), 3) + ' scfm. The average of the two gives an estimate inside the 1800 s the mission allows. A smaller Cv fills more slowly in proportion: below about 0.95 the far end is still short of 1375 psig when the hold starts.',
            tex: al.apply(null, c0.tex.concat(['&=' + n(Q0, 4) + u('scfm'), 't&\\approx\\frac{' + n(dm, 4) + '}{' + n(mAvg, 4) + '}=' + n(tf, 3) + u('s')])) },
          stepRegFlow('air', Q0, reg.Cv, 'The flow peaks at the start, when the regulator is wide open and choked: about ' + fmt(Q0, 3) + ' scfm.') ],
        alternatives: [{ title: 'A bigger regulator, Cv 2', stars: 3,
          text: 'Cv 2 fills the section in about 15 minutes and holds it at 1450 psia. It also earns three stars: a regulator costs little more for a larger Cv, so the reference keeps the smaller one only because it already fills the section inside 30 minutes.',
          edit: function (d) { var c = d.components.filter(function (x) { return x.id === 'reg'; })[0]; c.params.Cv = 2; } },
        { title: 'Set at 1520 psia', stars: 0,
          text: '1520 psia is ' + fmt(1520 - A, 5) + ' psig, over 1.25 times the design pressure. The far end passes the Table 841.3.2-1 maximum during the hold and the code check fails.',
          edit: function (d) { d.components.filter(function (x) { return x.id === 'reg'; })[0].params.set = 1520; } }],
        checks: [{ probe: { id: 'PT-1', qty: 'p' }, at: 'reach', value: lo + A, approx: 1550, tol: 0.03 }, { probe: { id: 'PT-1', qty: 'p' }, at: 'end', approx: 1450, tol: 0.005 },
          { probe: { id: 'reg', qty: 'mdot' }, at: 'max', approx: 1623, tol: 0.02 }],
        result: 'A test run reaches 1389.7 psia at the far end at about 1550 s. The gas, a little warm from the fill, cools back to 528 °R as the regulator tops the line up, and the far end holds 1433 to 1450 psia through the 2 hours. The regulator peaks at about 1623 scfm. The lowest pressure held, 1433 psia (1418 psig), gives an MAOP of about 1135 psig, above the 1100 psig MOP.'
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

  // "What to build": every part the suggested design adds, every value it sets and every pipe
  // with its ports, length and bore, in the order a player would build it. Each value differs
  // from what the game fills in on its own is listed, so following the list rebuilds the
  // reference design exactly (tests/solutions.test.js rebuilds it from this list).
  function val(v) { return typeof v === 'number' ? String(+v.toPrecision(4)) : String(v); }
  function paramText(type, key, v) {
    var q = (type === 'pipe' ? Comp.paramList('pipe') : Comp.paramList(type)).filter(function (x) { return x.key === key; })[0];
    if (!q) return key + ' ' + val(v);
    if (q.options) { var o = q.options.filter(function (x) { return String(x[0]) === String(v); })[0]; return q.label + ' ' + (o ? o[1] : val(v)); }
    return q.label + ' ' + val(v) + (q.unit ? ' ' + q.unit : '');
  }
  function buildList(m) {
    if (!m || !m.solution) return [];
    var start = M.startingDesign(m), sol = M.solvedDesign(m), s = m.solution, out = [];
    var byId = {}; sol.components.forEach(function (c) { byId[c.id] = c; });
    // a part the player adds has no name of its own yet: "the orifice", or "relief valve 2" when there are two
    var added = s.components || [];
    var nameOf = function (id) {
      var c = byId[id]; if (!c) return id;
      if (c.name) return c.name;
      var same = added.filter(function (x) { return x.type === c.type; }), lab = Comp.CATALOG[c.type].label.toLowerCase();
      return same.length > 1 ? lab + ' ' + (same.indexOf(c) + 1) : 'the ' + lab;
    };
    var portName = function (end) {
      var c = byId[end.c] || start.components.filter(function (x) { return x.id === end.c; })[0], ports = c ? Object.keys(Comp.CATALOG[c.type].ports) : [];
      if (ports.length < 2) return nameOf(end.c);
      var words = { in: 'inlet', out: 'outlet', w: 'left port', e: 'right port', n: 'top port', s: 'bottom port' };
      return nameOf(end.c) + ' ' + (words[end.p] || end.p);
    };
    var setText = function (type, P, all) {
      var D = type === 'pipe' ? Comp.defaults('pipe') : Comp.defaults(type);
      return Object.keys(P).filter(function (k) { return all || P[k] !== D[k]; }).map(function (k) { return paramText(type, k, P[k]); });
    };
    Object.keys(s.edits || {}).forEach(function (id) {
      var x = start.components.concat(start.pipes).filter(function (y) { return y.id === id; })[0];
      var isPipe = start.pipes.some(function (y) { return y.id === id; });
      var t = Object.keys(s.edits[id]).map(function (k) { return paramText(isPipe ? 'pipe' : x.type, k, s.edits[id][k]); });
      out.push({ kind: 'edit', id: id, text: 'Set ' + (isPipe ? 'the pipe from ' + portName(x.a) + ' to ' + portName(x.b) : nameOf(id)) + ': ' + t.join(', ') });
    });
    (s.components || []).forEach(function (c) {
      var t = setText(c.type, c.params, true);
      var nm = nameOf(c.id), lab = Comp.CATALOG[c.type].label.toLowerCase();
      nm = nm.indexOf('the ') === 0 ? (/^[aeiou]/.test(lab) ? 'an ' : 'a ') + lab : nm;
      out.push({ kind: 'part', id: c.id, text: 'Add ' + nm + (t.length ? ': ' + t.join(', ') : '') });
    });
    (s.pipes || []).forEach(function (p) {
      var P = Object.assign(Comp.defaults('pipe'), p.params);
      var t = ['Length ' + val(P.L) + ' ft', 'Inner diameter ' + val(P.D) + ' in'].concat(setText('pipe', p.params, false).filter(function (x) { return !/^(Length|Inner diameter) /.test(x); }));
      out.push({ kind: 'pipe', id: p.id, text: 'Pipe from ' + portName(p.a) + ' to ' + portName(p.b) + ': ' + t.join(', ') });
    });
    return out;
  }

  var api = { walkthrough: walkthrough, altDesign: altDesign, choke: choke, buildList: buildList };
  if (isNode) module.exports = api;
  else root.GSSolutions = api;
})(this);
