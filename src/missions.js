/*
 * Missions: a fixed starting diagram, objectives, a budget and teaching notes.
 * Also the objective evaluator shared by the game and the tests.
 *
 * Probe quantities: 'p' (psia), 'pin' / 'pout' (device inlet / outlet, psia),
 * 'T' (deg R), 'mdot' (scfm at 14.696 psia, 60 deg F). Objective types:
 *   band   value stays within [min, max] for from <= t <= to
 *   reach  value reaches min (or falls to max) no later than `by`
 *   limit  value never goes above max (or below min) during the whole test
 *   final  value at the end of the test is >= min (and/or <= max)
 *   choked a restriction (probe.id) stays choked for from <= t <= to
 *   rated  a B31-rated pipe stays within its design pressure, and within the B31.8
 *          para. 845.4.1 buildup once a regulator has failed open
 *   ratings every regulator and relief valve stays within its data-sheet rating
 *           (added to each mission that has, or offers, either part)
 *   code   no ASME B31 code violation (src/codes.js) during the test; added by
 *          objectivesFor() whenever the B31 checks apply to the design
 */
(function (root) {
  'use strict';

  var U = (typeof module !== 'undefined' && module.exports) ? require('./units.js') : root.GSUnits;
  var Comp = (typeof module !== 'undefined' && module.exports) ? require('./components.js') : root.GSComponents;
  var Flow = (typeof module !== 'undefined' && module.exports) ? require('./flow.js') : root.GSFlow;
  var Codes = (typeof module !== 'undefined' && module.exports) ? require('./codes.js') : root.GSCodes;

  var MISSIONS = [
    {
      id: 'first-flow', title: 'First Flow', gas: 'air', duration: 10,
      brief: 'A wind-tunnel calibration rig needs a steady 50 scfm of air discharged to atmosphere from the 115 psia (100 psig) shop supply. The discharge line to atmosphere is already in, with flow meter FM-1 on it, and so is the calibration orifice that has to set the flow. Pipe the supply through the orifice to the discharge line and size its bore so that FM-1 reads 50 scfm with the orifice choked.',
      concept: 'When the downstream pressure is below about half the upstream pressure, the gas reaches the speed of sound in the narrowest section and the flow chokes. The mass flow through a throat of area $A$ at Mach number $M$ is $\\dot m=\\frac{C_dA\\,p_t}{\\sqrt{T_t}}\\sqrt{\\frac{\\gamma}{R}}\\;M\\left(1+\\frac{\\gamma-1}{2}M^2\\right)^{-\\frac{\\gamma+1}{2(\\gamma-1)}}$, with $p_t$ and $T_t$ the upstream total (stagnation) pressure and temperature and $C_d$ the discharge coefficient. Choked, the throat sits at $M=1$, so the flow is set only by $A$, $C_d$, $p_t$ and $T_t$. That form needs consistent units (SI, or slugs). The game shows $p_t$ in psia and $\\dot m$ in lbm/s, and a pound-force is not a pound-mass, so it multiplies $\\gamma/R$ by $g_c=32.174\\ \\mathrm{lbm\\,ft/(lbf\\,s^2)}$, the unit conversion between them, not gravity. It also divides $R$ by the real-gas compressibility $Z$. Open "Equations & sources" on any part to see this with your numbers in it.',
      hints: [
        'The orifice sets the flow only while it is choked. Select it after a run and read its pressure ratio.',
        'Check the pressure ratio across your restriction in the inspector. Below the critical ratio (about 0.53 for air) it is choked, and the flow scales with its area.',
        'The pipes have pressure losses of their own. If you are a little low, a slightly larger bore or a shorter, fatter pipe helps. A pipe so thin that it chokes on its own takes the job away from the orifice.'
      ],
      parts: ['line', 'valve', 'junction'],
      budget: 40, par: 20,
      components: [
        { id: 'shop', type: 'supply', name: 'Shop air', x: 140, y: 240, locked: true, params: { p: 115, T: 528 } },
        { id: 'o1', type: 'orifice', name: 'Calibration orifice', x: 340, y: 240, locked: true, paid: true, editable: ['d'], params: { d: 0.1, Cd: 0.62 } },
        { id: 'dis', type: 'line', name: 'Discharge line', x: 540, y: 240, locked: true, params: { L: 6.5, D: 1, eps: 0.0018, K: 0.5 } },
        { id: 'exit', type: 'vent', name: 'Atmosphere', x: 720, y: 240, locked: true, params: { p: 14.696 } },
        { id: 'FM-1', type: 'fm', name: 'FM-1', x: 540, y: 130, locked: true, at: { c: 'dis' }, params: {} }
      ],
      pipes: [
        { id: 'tail', a: { c: 'dis', p: 'out' }, b: { c: 'exit', p: 'in' }, locked: true, params: { L: 1, D: 1 } }
      ],
      objectives: [
        { type: 'band', label: 'FM-1 (discharge line to atmosphere) 45 to 55 scfm from 2 s to 10 s', probe: { id: 'FM-1', qty: 'mdot' }, min: 45, max: 55, from: 2, to: 10 },
        { type: 'choked', label: 'Calibration orifice stays choked from 2 s to 10 s, so it sets the flow', probe: { id: 'o1' }, from: 2, to: 10 }
      ],
      solution: {
        components: [],
        pipes: [{ id: 'p1', a: { c: 'shop', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 3, D: 0.4 } },
          { id: 'p2', a: { c: 'o1', p: 'out' }, b: { c: 'dis', p: 'in' }, params: { L: 3, D: 0.4 } }],
        edits: { o1: { d: 0.226 } }
      }
    },
    {
      id: 'steady-feed', title: 'Steady Feed', gas: 'n2', duration: 45,
      brief: 'Feed nitrogen from the 175 psia header into a 7.06 ft³ receiver, which starts at atmospheric pressure (14.7 psia), at a constant 35 scfm even as the receiver pressure climbs. The feed orifice is in place: pipe it in and size its bore so it stays choked for the whole fill.',
      concept: 'An unchoked restriction passes a flow that depends on the pressure difference, so the flow falls as the receiver fills. A choked restriction does not "see" the downstream pressure at all: as long as the receiver stays below the critical pressure ratio, the flow stays constant.',
      hints: [
        'Compare FM-1 with PT-1 on the chart. If the flow sags as the receiver pressure climbs, the restriction is not choked.',
        'Choking needs the downstream pressure to stay below roughly 0.53 times the upstream pressure. Work out how high the receiver gets in 45 s.',
        'The flow scales with the effective area CₑA. Use the first run to calibrate, then scale the area by the ratio of the flow you want to the flow you got.'
      ],
      parts: ['line', 'valve', 'junction', 'check'],
      budget: 50, par: 25,
      components: [
        { id: 'header', type: 'supply', name: 'N₂ header', x: 140, y: 240, locked: true, params: { p: 175, T: 528 } },
        { id: 'o1', type: 'orifice', name: 'Feed orifice', x: 380, y: 240, locked: true, paid: true, editable: ['d'], params: { d: 0.25, Cd: 0.62 } },
        { id: 'rcv', type: 'tank', name: 'Receiver', x: 640, y: 240, locked: true, params: { V: 7.063, p0: 14.696, T0: 528, mawp: 220, heat: 'natural' } },
        { id: 'FM-1', type: 'fm', name: 'FM-1', x: 560, y: 110, locked: true, at: { c: 'rcv' }, params: {} },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 720, y: 110, locked: true, at: { c: 'rcv' }, params: {} }
      ],
      pipes: [],
      objectives: [
        { type: 'band', label: 'FM-1 (flow into the receiver) 32 to 38 scfm from 2 s to 45 s', probe: { id: 'FM-1', qty: 'mdot' }, min: 32, max: 38, from: 2, to: 45 },
        { type: 'choked', label: 'Feed orifice stays choked from 2 s to 45 s', probe: { id: 'o1' }, from: 2, to: 45 }
      ],
      solution: {
        components: [],
        pipes: [{ id: 'p1', a: { c: 'header', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 3, D: 0.4 } },
          { id: 'p2', a: { c: 'o1', p: 'out' }, b: { c: 'rcv', p: 'w' }, params: { L: 3, D: 0.4 } }],
        edits: { o1: { d: 0.15 } }
      }
    },
    {
      id: 'topping-off', title: 'Topping Off', gas: 'n2', duration: 600,
      brief: 'Charge a 1.77 ft³ nitrogen accumulator from the 3000 psia gas bank. It must hold at least 2400 psia after 10 minutes, and the gas in it must never pass 610 °R (150 °F), the limit its liner is rated for.',
      concept: 'Filling a vessel compresses the gas already inside and turns the flow energy of the incoming gas into internal energy: an adiabatic fill ends hotter than the supply (up to $\\gamma$ times the supply temperature from vacuum). Heat leaks out through the walls over time, so the slower the fill, the cooler it stays. A hot vessel also loses pressure as it cools.',
      hints: [
        'Run a fast fill first and watch the temperature trace. Where does the peak happen?',
        'The walls can only shed heat at a limited rate. Trade fill speed against temperature.',
        'The fill runs right up to the end of the test, so the gas is at its warmest when the final pressure is read. Fill as fast as the temperature limit allows.'
      ],
      parts: ['line', 'orifice', 'valve', 'regulator', 'check', 'junction'],
      budget: 80, par: 30,
      components: [
        { id: 'bank', type: 'supply', name: 'Gas bank', x: 140, y: 240, locked: true, params: { p: 3000, T: 528 } },
        { id: 'acc', type: 'tank', name: 'Accumulator', x: 640, y: 240, locked: true, params: { V: 1.766, p0: 75, T0: 528, mawp: 3300, heat: 'natural' } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 560, y: 110, locked: true, at: { c: 'acc' }, params: {} },
        { id: 'TC-1', type: 'tc', name: 'TC-1', x: 720, y: 110, locked: true, at: { c: 'acc' }, params: {} }
      ],
      pipes: [],
      objectives: [
        { type: 'final', label: 'PT-1 (accumulator) at least 2400 psia at 600 s', probe: { id: 'PT-1', qty: 'p' }, min: 2400 },
        { type: 'limit', label: 'TC-1 (accumulator) never above 610 °R (150 °F)', probe: { id: 'TC-1', qty: 'T' }, max: 610 }
      ],
      solution: {
        components: [{ id: 'o1', type: 'orifice', x: 380, y: 240, params: { d: 0.0295, Cd: 0.62 } }],
        pipes: [{ id: 'p1', a: { c: 'bank', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 3, D: 0.25 } },
          { id: 'p2', a: { c: 'o1', p: 'out' }, b: { c: 'acc', p: 'w' }, params: { L: 3, D: 0.25 } }]
      }
    },
    {
      id: 'pressurant', title: 'Pressurant', gas: 'he', duration: 270,
      brief: 'A thruster test needs helium at 300 ± 15 psia at its injector inlet for a 270 s burn. The helium comes from a rack of K bottles filled to 2265 psig (2279.7 psia) at 70 °F. Size the rack and its regulator. Every bottle costs money, and a rack that runs short makes the regulator drop out before the burn ends.',
      concept: 'A pressure regulator throttles a high, falling supply down to a steady outlet pressure, and droops a little below its set point as the flow rises. A rack of bottles is a finite supply: its gas mass is $m=\\rho(p,T)\\,V$, with the density from the real-gas equation of state, and its pressure falls as that mass leaves. Not all of it is usable. Once the rack can no longer push the demand through the regulator wide open, the regulator goes full open and its outlet follows the falling rack down. Everything below that pressure stays in the bottles. Blowing down also cools the gas, and cold gas is denser, so even more is left behind than the room-temperature numbers suggest.',
      hints: [
        'Run it with the 2 bottles you start with, then select the rack: it shows the scf left, the scf still usable, and when the regulator went wide open.',
        'Usable gas is what lies above the rack pressure the regulator needs: roughly its outlet pressure plus the drop it needs to pass the flow wide open, plus the feed line loss. Count the burn\'s gas in scf and compare it with the usable scf per bottle.',
        'The rack gets very cold as it blows down, so leave a margin. A larger regulator needs less pressure drop at full open, which strands a little less gas.'
      ],
      parts: ['line', 'orifice', 'valve', 'regulator', 'check', 'junction', 'relief'],
      budget: 260, par: 225,
      components: [
        { id: 'btl', type: 'rack', name: 'He K-bottle rack', x: 140, y: 240, locked: true, paid: true, editable: ['n'], params: { n: 2, Vw: 1.55, p0: 2279.7, T0: 529.67, heat: 'natural' } },
        { id: 'thr', type: 'orifice', name: 'Thruster injector', x: 620, y: 240, locked: true, params: { d: 0.0984, Cd: 0.8 } },
        { id: 'amb', type: 'vent', name: 'Exhaust', x: 780, y: 240, locked: true, params: { p: 14.696 } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 560, y: 130, locked: true, at: { c: 'thr', p: 'in' }, params: {} }
      ],
      pipes: [
        { id: 'tail', a: { c: 'thr', p: 'out' }, b: { c: 'amb', p: 'in' }, locked: true, params: { L: 1, D: 0.5 } }
      ],
      objectives: [
        { type: 'band', label: 'PT-1 (injector inlet) 285 to 315 psia from 3 s to 270 s', probe: { id: 'PT-1', qty: 'p' }, min: 285, max: 315, from: 3, to: 270 }
      ],
      solution: {
        components: [{ id: 'r1', type: 'regulator', x: 380, y: 240, params: { set: 307, Cv: 0.5, xT: 0.72, droop: 5, qr: 120 } }],
        pipes: [{ id: 'p1', a: { c: 'btl', p: 'out' }, b: { c: 'r1', p: 'in' }, params: { L: 3, D: 0.25 } },
          { id: 'p2', a: { c: 'r1', p: 'out' }, b: { c: 'thr', p: 'in' }, params: { L: 3, D: 0.315 } }],
        edits: { btl: { n: 3 } }
      }
    },
    {
      id: 'fail-safe', title: 'Fail Safe', gas: 'n2', duration: 60,
      brief: 'A 600 psia supply feeds a process vessel rated 150 psia through a regulator set at 120 psia. In this test the regulator fails wide open at 20 s. Protect the vessel without dumping gas during normal running.',
      concept: 'Every vessel that can be fed from a source above its rating needs overpressure protection sized for the worst credible case. A relief valve must pass the full failed-open flow while the vessel pressure is still within its allowed accumulation. That flow is choked through the failed regulator, so you can estimate it from the regulator size and the supply pressure.',
      hints: [
        'Run without protection first. Put a flow meter on the regulator to read its failed-open flow.',
        'A relief valve is fully open only at 10 % above its set pressure. Set it so that full lift happens below the vessel rating, but high enough that it stays shut during normal running.',
        'The relief must pass at least the failed-open flow at that pressure. Its line losses count too.'
      ],
      parts: ['line', 'relief', 'orifice', 'valve', 'check', 'junction', 'vent'],
      budget: 120, par: 75,
      components: [
        { id: 'sup', type: 'supply', name: '600 psia supply', x: 100, y: 240, locked: true, params: { p: 600, T: 528 } },
        { id: 'reg', type: 'regulator', name: 'Regulator', x: 260, y: 240, locked: true, params: { set: 120, Cv: 0.29, xT: 0.72, droop: 5, qr: 25, failOpenAt: 20 } },
        { id: 'ves', type: 'tank', name: 'Process vessel', x: 460, y: 240, locked: true, params: { V: 3.531, p0: 119, T0: 528, mawp: 150, heat: 'natural' } },
        { id: 'use', type: 'orifice', name: 'Process demand', x: 640, y: 240, locked: true, params: { d: 0.06, Cd: 0.62 } },
        { id: 'stk', type: 'vent', name: 'Stack', x: 780, y: 240, locked: true, params: { p: 14.696 } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 400, y: 380, locked: true, at: { c: 'ves' }, params: {} }
      ],
      pipes: [
        { id: 'l1', a: { c: 'sup', p: 'out' }, b: { c: 'reg', p: 'in' }, locked: true, params: { L: 3, D: 0.4 } },
        { id: 'l2', a: { c: 'reg', p: 'out' }, b: { c: 'ves', p: 'w' }, locked: true, params: { L: 3, D: 0.4 } },
        { id: 'l3', a: { c: 'ves', p: 'e' }, b: { c: 'use', p: 'in' }, locked: true, params: { L: 3, D: 0.4 } },
        { id: 'l4', a: { c: 'use', p: 'out' }, b: { c: 'stk', p: 'in' }, locked: true, params: { L: 3, D: 0.4 } }
      ],
      objectives: [
        { type: 'limit', label: 'PT-1 (vessel) never above its 150 psia rating', probe: { id: 'PT-1', qty: 'p' }, max: 150 },
        { type: 'band', label: 'PT-1 (vessel) stays above 110 psia before the failure', probe: { id: 'PT-1', qty: 'p' }, min: 110, max: 150, from: 0, to: 19.9 }
      ],
      solution: {
        components: [{ id: 'rv', type: 'relief', x: 460, y: 80, rot: 0, params: { set: 130, qr: 130 } },
          { id: 'v2', type: 'vent', x: 620, y: 80, params: { p: 14.696 } }],
        pipes: [{ id: 'p1', a: { c: 'ves', p: 'n' }, b: { c: 'rv', p: 'in' }, params: { L: 1.5, D: 0.5 } },
          { id: 'p2', a: { c: 'rv', p: 'out' }, b: { c: 'v2', p: 'in' }, params: { L: 1.5, D: 0.625 } }]
      }
    },
    {
      id: 'long-haul', title: 'Long Haul', gas: 'air', duration: 30,
      brief: 'A pneumatic tool 260 ft from the compressor needs at least 100 psia at its inlet while it runs. Choose the line size: copper costs money.',
      concept: 'Wall friction costs pressure in proportion to the friction factor, the length over diameter and the dynamic pressure $\\rho V^2/2$. For a fixed mass flow, velocity scales as $1/D^2$, so the pressure drop falls roughly as $1/D^5$. Compressible flow makes it worse: as pressure falls the gas expands and speeds up.',
      hints: [
        'Select the long line during or after a run and read its velocity, Reynolds number and friction factor.',
        'Halving the diameter costs about 32 times the pressure drop. Small changes in size go a long way.',
        'The tool draws more flow at higher inlet pressure, so the line and the tool interact. Iterate.'
      ],
      parts: [],
      budget: 150, par: 125,
      components: [
        { id: 'cmp', type: 'supply', name: 'Compressor', x: 120, y: 240, locked: true, params: { p: 130, T: 537 } },
        { id: 'tool', type: 'orifice', name: 'Tool', x: 660, y: 240, locked: true, params: { d: 0.2, Cd: 0.8 } },
        { id: 'atm', type: 'vent', name: 'Exhaust', x: 800, y: 240, locked: true, params: { p: 14.696 } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 600, y: 130, locked: true, at: { c: 'tool', p: 'in' }, params: {} }
      ],
      pipes: [
        { id: 'line', a: { c: 'cmp', p: 'out' }, b: { c: 'tool', p: 'in' }, locked: true, editable: ['D', 'eps'], params: { L: 260, D: 0.25, eps: 0.00006, K: 2 } },
        { id: 'tail', a: { c: 'tool', p: 'out' }, b: { c: 'atm', p: 'in' }, locked: true, params: { L: 1, D: 0.5 } }
      ],
      objectives: [
        { type: 'band', label: 'PT-1 (tool inlet) at least 100 psia from 5 s to 30 s', probe: { id: 'PT-1', qty: 'p' }, min: 100, max: 130, from: 5, to: 30 }
      ],
      solution: { components: [], pipes: [], edits: { line: { D: 0.55 } } }
    },
    {
      id: 'h2-fuel', title: 'Hydrogen Fueling', gas: 'h2', duration: 180,
      brief: 'Fill a 4.24 ft³ car tank from 300 psia to at least 4800 psia in three minutes. The composite tank must stay below 645 °R (85 °C) and below 6340 psia.',
      concept: 'Hydrogen is unusual: at room temperature it warms when it is throttled (a negative Joule-Thomson coefficient), and fast filling heats the tank by compression as well. Real fueling stations precool the gas, often to −40 °F (420 °R, which is also −40 °C), so the tank can be filled in minutes without overheating.',
      hints: [
        'Try a fill with just an orifice. How hot does the tank get when it is fast enough?',
        'Slowing the fill does not get you there in three minutes. What else could keep the tank cool?',
        'The dispenser is at 6500 psia, above the tank rating, so the fill has to be stopped or limited somehow.'
      ],
      parts: ['line', 'orifice', 'valve', 'regulator', 'check', 'cooler', 'junction'],
      budget: 260, par: 215,
      components: [
        { id: 'disp', type: 'supply', name: 'Dispenser', x: 120, y: 240, locked: true, params: { p: 6500, T: 528 } },
        { id: 'car', type: 'tank', name: 'Vehicle tank', x: 700, y: 240, locked: true, params: { V: 4.238, p0: 300, T0: 528, mawp: 6340, heat: 'natural' } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 620, y: 110, locked: true, at: { c: 'car' }, params: {} },
        { id: 'TC-1', type: 'tc', name: 'TC-1', x: 780, y: 110, locked: true, at: { c: 'car' }, params: {} }
      ],
      pipes: [],
      objectives: [
        { type: 'reach', label: 'PT-1 (tank) reaches 4800 psia within 180 s', probe: { id: 'PT-1', qty: 'p' }, min: 4800, by: 180 },
        { type: 'limit', label: 'TC-1 (tank) never above 645 °R (85 °C)', probe: { id: 'TC-1', qty: 'T' }, max: 645 },
        { type: 'limit', label: 'PT-1 (tank) never above 6340 psia', probe: { id: 'PT-1', qty: 'p' }, max: 6340 }
      ],
      solution: {
        components: [{ id: 'hx', type: 'cooler', x: 300, y: 240, params: { Tout: 420, d: 0.4 } },
          { id: 'o1', type: 'orifice', x: 500, y: 240, params: { d: 0.043, Cd: 0.62 } }],
        pipes: [{ id: 'p1', a: { c: 'disp', p: 'out' }, b: { c: 'hx', p: 'in' }, params: { L: 3, D: 0.25 } },
          { id: 'p2', a: { c: 'hx', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 3, D: 0.25 } },
          { id: 'p3', a: { c: 'o1', p: 'out' }, b: { c: 'car', p: 'w' }, params: { L: 3, D: 0.25 } }]
      }
    },
    {
      id: 'code-line', title: 'Code Line', gas: 'n2', duration: 320,
      codeTag: { code: 'ASME B31.8', paras: 'para. 841.1.1 and 845.4.1' },
      brief: 'A 1950 ft steel line runs from the compressor station to a customer. A housing estate has gone up beside its last 650 ft, so that section is now Location Class 3 under ASME B31.8 and its design pressure has fallen below the station\'s 1160 psia. Connect the station regulator to the line and set it so the customer still gets at least 2500 scfm and both sections stay within their design pressure, also after the customer shuts its valve at 200 s. The regulator is old and will fail wide open at 240 s. B31.8 para. 845 then needs relief or pressure-limiting devices that keep each section within its allowed buildup: for the Class 3 section, its design pressure plus 10 %. (Manifold has no natural gas yet, so nitrogen stands in.)',
      concept: 'B31.8 gives the design pressure of steel gas pipe as $P=\\frac{2St}{D}\\,F\\,E\\,T$, where $S$ is the specified minimum yield strength, $t$ the wall thickness and $D$ the outside diameter. Here $E$ and $T$ are both 1 (seamless pipe, at or below 250 °F). With $S$ in psi the result is in psig. The design factor $F$ falls as more people live near the line: 0.72 in open country (Class 1 Division 2), 0.50 in suburban Class 3. When the class along a line changes, the operator lowers the operating pressure or replaces that section with heavier pipe. A regulator locks up at its set pressure, so it holds the limit with no flow at all. But a regulator can fail wide open, and a section whose MAOP is now below what the station can deliver must then be protected (para. 854.3): every line that a failed pressure control could overpressure needs a relief valve, or a second (monitor) regulator in series that takes over if one stays wide open (paras. 845.1, 845.2.1 and 845.4.2). During that upset the pressure may build up a little: for pipe at or below 72 % of SMYS, to the lesser of the MAOP plus 10 % and the pressure for a hoop stress of 75 % of SMYS; above 72 %, to the MAOP plus 4 % (para. 845.4.1).',
      ref: { label: 'B31.8 study notes: location classes and the design formula', url: 'https://arefabdala.github.io/ASME-B31/study/b31-8/' },
      hints: [
        'Select each line section and read its design pressure. Which one sets the limit now?',
        'Design pressures are gauge (psig), and regulator set points are absolute (psia): add 14.7 psi. The regulator must lock up at or below the weakest section\'s limit. It droops as flow rises, so set it too low and the customer goes short.',
        'Run it once without protection and put a flow meter on the station regulator to read its failed-open flow. A relief valve set just above the lock-up pressure must pass that flow while fully open (10 % over set) below the allowed buildup. A monitor regulator, or a heavier wall on the Class 3 section, also works. Compare the cost.'
      ],
      parts: ['line', 'regulator', 'relief', 'orifice', 'valve', 'check', 'junction', 'vent'],
      budget: 4200, par: 125,
      components: [
        { id: 'cs', type: 'supply', name: 'Compressor station', x: 100, y: 240, locked: true, params: { p: 1160, T: 519 } },
        { id: 'sreg', type: 'regulator', name: 'Station regulator', x: 210, y: 240, locked: true, editable: ['set'], params: { set: 1145, Cv: 13, xT: 0.72, droop: 5, qr: 10000, failOpenAt: 240 } },
        { id: 'hdr', type: 'junction', name: 'Line inlet', x: 320, y: 240, locked: true, params: {} },
        { id: 'mp', type: 'junction', name: 'Estate boundary', x: 520, y: 240, locked: true, params: {} },
        { id: 'cust', type: 'valve', name: 'Customer valve', x: 700, y: 240, locked: true, params: { Cv: 5.5, xT: 0.72, init: 'open', tAct: 200, stroke: 2 } },
        { id: 'atm', type: 'vent', name: 'Customer', x: 840, y: 240, locked: true, params: { p: 14.696 } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 320, y: 130, locked: true, at: { c: 'hdr' }, params: {} },
        { id: 'PT-2', type: 'pt', name: 'PT-2', x: 520, y: 130, locked: true, at: { c: 'mp' }, params: {} },
        { id: 'FM-1', type: 'fm', name: 'FM-1', x: 700, y: 130, locked: true, at: { c: 'cust' }, params: {} }
      ],
      pipes: [
        { id: 'feed', a: { c: 'cs', p: 'out' }, b: { c: 'sreg', p: 'in' }, locked: true, params: { L: 6.5, D: 2 } },
        { id: 'seg1', a: { c: 'hdr', p: 'e' }, b: { c: 'mp', p: 'w' }, locked: true, existing: true, editable: ['grade', 't'],
          params: { L: 1300, D: 4.26, eps: 0.0018, K: 0.5, grade: 'b', t: 0.12, F: '0.72' } },
        { id: 'seg2', a: { c: 'mp', p: 'e' }, b: { c: 'cust', p: 'in' }, locked: true, existing: true, editable: ['grade', 't'],
          params: { L: 650, D: 4.26, eps: 0.0018, K: 0.5, grade: 'b', t: 0.12, F: '0.5' } },
        { id: 'tail', a: { c: 'cust', p: 'out' }, b: { c: 'atm', p: 'in' }, locked: true, params: { L: 3, D: 2 } }
      ],
      objectives: [
        { type: 'band', label: 'FM-1 (customer valve) at least 2500 scfm from 150 s to 199 s', probe: { id: 'FM-1', qty: 'mdot' }, min: 2500, max: 9000, from: 150, to: 199 },
        { type: 'rated', label: 'Pipe from Line inlet to Estate boundary (Class 1) within its design pressure, and its allowed buildup after the regulator fails', probe: { id: 'seg1' } },
        { type: 'rated', label: 'Pipe from Estate boundary to Customer valve (Class 3) within its design pressure, and its allowed buildup after the regulator fails', probe: { id: 'seg2' } }
      ],
      solution: {
        components: [{ id: 'rv', type: 'relief', x: 420, y: 90, params: { set: 940, qr: 7000 } },
          { id: 'v1', type: 'vent', x: 560, y: 90, params: { p: 14.696 } }],
        pipes: [{ id: 'p1', a: { c: 'sreg', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 6.5, D: 2 } },
          { id: 'p2', a: { c: 'hdr', p: 'n' }, b: { c: 'rv', p: 'in' }, params: { L: 3, D: 3 } },
          { id: 'p3', a: { c: 'rv', p: 'out' }, b: { c: 'v1', p: 'in' }, params: { L: 3, D: 4 } }],
        edits: { sreg: { set: 925 } }
      },
      // The other fix B31.8 allows: relay the Class 3 section with a heavier wall, good for the
      // full station pressure, so a failed regulator cannot overpressure it. It works but costs far more.
      altSolution: {
        components: [],
        pipes: [{ id: 'p1', a: { c: 'sreg', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 6.5, D: 2 } }],
        edits: { seg2: { t: 0.157 } }
      }
    },
    {
      id: 'pneumatic-test', title: 'Pneumatic Test', gas: 'n2', duration: 900,
      codeTag: { code: 'ASME B31.3', paras: 'para. 345.2.2(a), 345.5.2 and 345.5.4' },
      brief: 'A new process spool, designed for 150 psig under ASME B31.3, has to be leak tested with nitrogen. Bring it into the pneumatic test window, 165 to 199.5 psig (179.7 to 214.2 psia), and hold it there for the 10 minutes B31.3 asks for before the leak examination, from 120 s to 720 s. The test regulator has a worn seat and will fail wide open at 780 s: make sure the spool never goes above 199.5 psig (214.2 psia), and that the relief device on it is set no higher than B31.3 allows for the pressure you test at.',
      concept: 'B31.3 lets a system be leak tested with gas instead of water, at no less than 1.1 times its design pressure and no more than 1.33 times, with extra precautions: the test pressure is held for at least 10 minutes before the joints are examined (para. 345.2.2(a)), and a pressure relief device protects the system, set no higher than the test pressure plus the lesser of 50 psi and 10 % of it (para. 345.5.2). Those precautions matter because a gas test stores far more energy than a water test: gas is compressible, so the spool holds a charge that a rupture would release at once. Watch your units too. Design and test pressures are gauge (psig), the regulator is set in psia, and a burst disc ruptures on the pressure difference across it, which here is the gauge pressure in the spool.',
      ref: { label: 'B31.3 study notes: fluid service and leak tests', url: 'https://arefabdala.github.io/ASME-B31/study/b31-3-b31-12/' },
      // B31.3 para. 345.5.4 pneumatic leak test of the spool: 1.1 to 1.33 x its 150 psig design
      // pressure, checked every step by the network (never above; not below during the hold).
      // The hold is 600 s, the 10 minutes of para. 345.2.2(a). When it ends, every relief
      // device on the spool is checked against para. 345.5.2 for the pressure actually held.
      test: { c: 'spool', code: 'B31.3', design: 150, lo: 1.1, hi: 1.33, from: 120, to: 720 },
      hints: [
        'Convert first: add 14.7 psi, so 165 to 199.5 psig is 179.7 to 214.2 psia. Where should the regulator lock up?',
        'When the regulator fails open, the spool climbs fast. A burst disc to atmosphere has to rupture above the hold pressure but below the 1.33 limit, and B31.3 also caps it at the test pressure plus the lesser of 50 psi and 10 %: about 17 psi above a 175 psig test.',
        'Once it ruptures, the disc must pass more than the failed regulator delivers. Read that flow from a run without protection. The pipes to and from the disc count too: a thin vent line chokes it.'
      ],
      parts: ['line', 'burst', 'relief', 'valve', 'orifice', 'check', 'junction', 'vent'],
      budget: 120, par: 45,
      components: [
        { id: 'cart', type: 'supply', name: 'N₂ test cart', x: 100, y: 240, locked: true, params: { p: 3000, T: 528 } },
        { id: 'reg', type: 'regulator', name: 'Test regulator', x: 280, y: 240, locked: true, editable: ['set'], params: { set: 115, Cv: 0.2, xT: 0.72, droop: 5, qr: 200, failOpenAt: 780 } },
        { id: 'spool', type: 'tank', name: 'Spool under test', x: 520, y: 240, locked: true, params: { V: 14.13, p0: 14.696, T0: 528, mawp: 214.2, heat: 'natural' } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 660, y: 150, locked: true, at: { c: 'spool' }, params: {} }
      ],
      pipes: [
        { id: 't1', a: { c: 'cart', p: 'out' }, b: { c: 'reg', p: 'in' }, locked: true, params: { L: 6.5, D: 0.25 } },
        { id: 't2', a: { c: 'reg', p: 'out' }, b: { c: 'spool', p: 'w' }, locked: true, params: { L: 10, D: 0.4 } }
      ],
      objectives: [
        { type: 'reach', label: 'PT-1 (spool) reaches 179.7 psia (165 psig, 1.1 × design) within 120 s', probe: { id: 'PT-1', qty: 'p' }, min: 179.7, by: 120 },
        { type: 'band', label: 'PT-1 (spool) held at 179.7 to 214.2 psia (165 to 199.5 psig) from 120 s to 720 s (10 min)', probe: { id: 'PT-1', qty: 'p' }, min: 179.7, max: 214.2, from: 120, to: 720 },
        { type: 'limit', label: 'PT-1 (spool) never above 214.2 psia (199.5 psig, 1.33 × design)', probe: { id: 'PT-1', qty: 'p' }, max: 214.2 }
      ],
      solution: {
        components: [{ id: 'bd', type: 'burst', x: 520, y: 80, params: { dp: 188, d: 0.8 } },
          { id: 'v1', type: 'vent', x: 680, y: 80, params: { p: 14.696 } }],
        pipes: [{ id: 'p1', a: { c: 'spool', p: 'n' }, b: { c: 'bd', p: 'in' }, params: { L: 1.5, D: 1 } },
          { id: 'p2', a: { c: 'bd', p: 'out' }, b: { c: 'v1', p: 'in' }, params: { L: 1.5, D: 1 } }],
        edits: { reg: { set: 189 } }
      }
    },
    {
      id: 'purge-cart', title: 'Purge Cart', gas: 'n2', duration: 900,
      brief: 'An electronics enclosure on the pad must be purged with 45 ± 2 scfm of nitrogen for 15 minutes, while its vent valve holds it at 15 psig (29.7 psia). The nitrogen comes from a rack of K bottles at 2265 psig (2279.7 psia) through a sonic nozzle, which must stay choked the whole time so the purge flow never follows the enclosure pressure. Fit a regulator, size the nozzle, and decide how many bottles to bring: each one costs money.',
      concept: 'A choked (sonic) nozzle passes a mass flow set only by its upstream pressure and temperature, so a regulator ahead of it turns a falling bottle pressure into a constant flow. One K bottle at 2265 psig and 70 °F holds about 235 scf of nitrogen, from $m=\\rho(p,T)\\,V$ with the real-gas density. You cannot use all of it. The nozzle stays choked only while its inlet is above $p_{back}/r^*$, about 1.9 times the enclosure pressure. The regulator holds its outlet only while the rack can still push the flow through it wide open. Below the higher of those two pressures the gas is stranded. A lower set point strands less gas but leaves less margin on the choke. The rack also cools as it blows down, and cold gas is denser, so more stays behind.',
      hints: [
        'Work out the gas the purge needs: scfm times minutes. Then select the rack to read its starting scf. Is the total enough? Is the usable part enough?',
        'Select the nozzle during a run: its pressure ratio must stay below the critical ratio, about 0.53 for nitrogen. The enclosure plus the purge line set its outlet pressure.',
        'After a run the rack shows when the regulator went wide open and when the nozzle unchoked, and at what rack pressure. That pressure, at the rack\'s cold end temperature, is what you strand in the bottles.'
      ],
      parts: ['line', 'regulator', 'orifice', 'valve', 'check', 'junction'],
      budget: 280, par: 250,
      components: [
        { id: 'rack', type: 'rack', name: 'N₂ K-bottle rack', x: 120, y: 240, locked: true, paid: true, editable: ['n'], params: { n: 2, Vw: 1.55, p0: 2279.7, T0: 529.67, heat: 'natural' } },
        { id: 'noz', type: 'orifice', name: 'Sonic nozzle', x: 500, y: 240, locked: true, editable: ['d'], params: { d: 0.157, Cd: 0.62 } },
        { id: 'enc', type: 'vent', name: 'Enclosure (15 psig)', x: 800, y: 240, locked: true, params: { p: 29.7 } },
        { id: 'FM-1', type: 'fm', name: 'FM-1', x: 500, y: 110, locked: true, at: { c: 'noz' }, params: {} },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 400, y: 110, locked: true, at: { c: 'noz', p: 'in' }, params: {} }
      ],
      pipes: [
        { id: 'purge', a: { c: 'noz', p: 'out' }, b: { c: 'enc', p: 'in' }, locked: true, params: { L: 33, D: 0.5 } }
      ],
      objectives: [
        { type: 'band', label: 'FM-1 (purge flow) 43 to 47 scfm from 10 s to 900 s', probe: { id: 'FM-1', qty: 'mdot' }, min: 43, max: 47, from: 10, to: 900 },
        { type: 'choked', label: 'Sonic nozzle stays choked from 10 s to 900 s', probe: { id: 'noz' }, from: 10, to: 900 }
      ],
      solution: {
        components: [{ id: 'r1', type: 'regulator', x: 310, y: 240, params: { set: 120, Cv: 1.1, xT: 0.72, droop: 5, qr: 50 } }],
        pipes: [{ id: 'p1', a: { c: 'rack', p: 'out' }, b: { c: 'r1', p: 'in' }, params: { L: 6.5, D: 0.25 } },
          { id: 'p2', a: { c: 'r1', p: 'out' }, b: { c: 'noz', p: 'in' }, params: { L: 3, D: 0.4 } }],
        edits: { rack: { n: 4 }, noz: { d: 0.2 } }
      }
    },
    {
      id: 'strength-test', title: 'Strength Test', gas: 'air', duration: 9300,
      codeTag: { code: 'ASME B31.8', paras: 'Table 841.3.2-1 and para. 841.3.2(d)' },
      brief: 'A new section of gas pipeline, 2000 ft of 6.625 in API 5L X42 line pipe with a 0.156 in wall in a Class 2 location, has to pass its ASME B31.8 strength test before it can run at 1100 psig. Test it with air from the 2400 psia trailer. The far end must reach at least $1.25\\times1100=1375\\ \\mathrm{psig}$ (1389.7 psia) within 30 minutes, then hold 1375 to 1483.5 psig (1389.7 to 1498.2 psia) for 2 hours, from 1800 s to 9000 s. Never go above 1.25 × the pipe\'s 1187 psig design pressure. A run covers 2 h 35 min of test time, so the speed starts at Max.',
      concept: 'B31.8 proves a new steel pipeline with a strength test before it goes into service: at least 2 hours at the test pressure, after temperatures have settled (para. 841.3.2(d)). Table 841.3.2-1 sets the test by location class. Water is the recommended medium and the only one allowed in Class 3 and 4; in Class 1 Division 2 and Class 2, air may be used. The minimum is 1.25 times the maximum operating pressure. With air the maximum is 1.25 times the design pressure, which in Class 2 ($F=0.6$) is a hoop stress of 75 % of SMYS, the Table 841.3.3-1 limit for an air test there. The test sets the line\'s MAOP: the lesser of the test pressure ÷ 1.25 and the design pressure. Hold the test lower and the line may never run at the pressure it was built for. Air stores far more energy than water at the same pressure, which is why the code caps it. The section here trades heat with its steel wall: gas warmed by the fill cools back toward 528 °R, its pressure sags, and the regulator tops it up. That is why the code starts the clock once temperatures have settled.',
      ref: { label: 'B31.8 study notes: design, testing and MAOP', url: 'https://arefabdala.github.io/ASME-B31/study/b31-8/' },
      // B31.8 strength test of the new section (Table 841.3.2-1, Class 2 with air): at least
      // 1.25 x MOP (1100 psig) through the 2 h hold of para. 841.3.2(d), and never above
      // 1.25 x its design pressure, which the network takes from the section's rating.
      test: { c: 'sec', code: 'B31.8', mop: 1100, lo: 1.25, hi: 1.25, from: 1800, to: 9000 },
      hints: [
        'The window is in gauge pressure: at least $1.25\\times1100=1375\\ \\mathrm{psig}$, at most $1.25\\times1186.8=1483.5\\ \\mathrm{psig}$. The regulator is set in psia, so add 14.7.',
        'A regulator locks up at its set pressure once the line is full, so set it inside the window. While the line is still filling, its outlet droops below set.',
        'The section holds about 435 ft³. The regulator\'s Cv sets how fast it fills: too small and the far end is still below 1375 psig when the hold starts at 1800 s.'
      ],
      parts: ['regulator', 'valve', 'orifice', 'check', 'junction', 'relief', 'burst', 'vent'],
      budget: 300, par: 215,
      components: [
        { id: 'tr', type: 'supply', name: 'Air trailer', x: 100, y: 240, locked: true, params: { p: 2400, T: 528 } },
        { id: 'sec', type: 'line', name: 'New section (Class 2)', x: 560, y: 240, locked: true, params: { L: 2000, D: 6.313, eps: 0.0018, K: 0.5, grade: 'x42', t: 0.156, F: '0.6', heat: 'wall' } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 700, y: 150, locked: true, at: { c: 'sec', p: 'out' }, params: {} }
      ],
      pipes: [],
      objectives: [
        { type: 'reach', label: 'PT-1 (far end) reaches 1389.7 psia (1375 psig, 1.25 × MOP) within 1800 s', probe: { id: 'PT-1', qty: 'p' }, min: 1389.7, by: 1800 },
        { type: 'band', label: 'PT-1 (far end) held at 1389.7 to 1498.2 psia (1375 to 1483.5 psig) from 1800 s to 9000 s (2 h)', probe: { id: 'PT-1', qty: 'p' }, min: 1389.7, max: 1498.2, from: 1800, to: 9000 }
      ],
      solution: {
        components: [{ id: 'reg', type: 'regulator', x: 300, y: 240, params: { set: 1450, Cv: 1.1, xT: 0.72, droop: 5, qr: 1700 } }],
        pipes: [{ id: 'p1', a: { c: 'tr', p: 'out' }, b: { c: 'reg', p: 'in' }, params: { L: 10, D: 1 } },
          { id: 'p2', a: { c: 'reg', p: 'out' }, b: { c: 'sec', p: 'in' }, params: { L: 10, D: 1 } }]
      }
    }
  ];

  // A part run past its data-sheet rating fails the mission: a regulator passing more than its
  // rated flow, or a relief valve whose inlet climbs above 110 % of set because the flow is
  // more than its rated relieving capacity.
  var RATINGS = { type: 'ratings', label: 'Regulators and relief valves stay within their rated flow', probe: {} };
  MISSIONS.forEach(function (m) {
    var has = function (t) { return (m.parts || []).indexOf(t) >= 0 || m.components.some(function (c) { return c.type === t; }); };
    if (has('regulator') || has('relief')) m.objectives.push(RATINGS);
  });

  var SANDBOX = {
    id: 'sandbox', title: 'Sandbox', gas: 'n2', duration: 30, sandbox: true,
    brief: 'Build anything. Pick a working gas, place parts, connect ports with pipes and run a test.',
    parts: null, components: [], pipes: [], objectives: []
  };

  /* ---------- building a system from a mission (+ player additions) ---------- */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function startingDesign(m) {
    // units: 'us' marks the parameters as psia / degR, sizes: 'in-ft3' marks diameters as inches and volumes as ft3
    // (valves and regulators by Cv) and lengths: 'ft' marks pipe lengths in feet, so a saved copy is never converted again
    var d = { gas: m.gas, duration: m.duration, units: 'us', sizes: 'in-ft3', lengths: 'ft', components: clone(m.components), pipes: clone(m.pipes) };
    if (m.test) d.test = clone(m.test);
    // pipes already in the ground are paid for only if the player changes them
    d.pipes.forEach(function (x) { if (x.existing) x.orig = clone(x.params); });
    return d;
  }

  function solvedDesign(m, alt) {
    var d = startingDesign(m), s = (alt ? m.altSolution : m.solution) || { components: [], pipes: [] };
    d.components = d.components.concat(clone(s.components));
    d.pipes = d.pipes.concat(clone(s.pipes));
    var ed = s.edits || {};
    Object.keys(ed).forEach(function (id) {
      d.components.concat(d.pipes).forEach(function (x) { if (x.id === id) Object.assign(x.params, ed[id]); });
    });
    return d;
  }

  // "Delete all": every part and pipe the player can remove goes; the mission's fixed
  // parts and pipes stay. A suggested design on the diagram is cleared back to the
  // mission's own fixed parts and settings, so none of the suggestion is left behind.
  function clearedDesign(d, m) {
    var base = d.assisted && m && !m.sandbox ? startingDesign(m) : d;
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    delete out.assisted;
    var keep = {};
    out.components = base.components.filter(function (c) { return c.locked; });
    out.components.forEach(function (c) { keep[c.id] = 1; });
    out.pipes = base.pipes.filter(function (p) { return p.locked && keep[p.a.c] && keep[p.b.c]; });
    out.pipes.forEach(function (p) { keep[p.id] = 1; });
    out.components.forEach(function (c) { if (c.at && !(keep[c.at.c] || keep[c.at.pipe])) c.at = null; });
    return out;
  }

  // How many parts and pipes "Delete all" would remove.
  function removableCount(d) {
    return d.components.filter(function (c) { return !c.locked; }).length + d.pipes.filter(function (p) { return !p.locked; }).length;
  }

  /* ---------- objectives ---------- */

  var UNITS = U.LABEL;
  // SI value -> display units (psia, degR, scfm). Flow needs the gas for scfm.
  function toDisplay(qty, v, gasId) { return U.toDisplay(qty, v, gasId); }

  // Series of display values for a probe.
  function probeSeries(net, probe) {
    var raw = net.series(probe.id, probe.qty);
    if (!raw) return null;
    var gid = net.gas && net.gas.id;
    return raw.map(function (v) { return toDisplay(probe.qty, v, gid); });
  }

  // Extremes tracked every time step (not just at samples) for single-node probes.
  function probeExtremes(net, probe) {
    if (probe.qty !== 'p' && probe.qty !== 'T') return null;
    var k = null, cn = net.compNodes[probe.id];
    if (cn && cn.main !== undefined) k = cn.main;
    else if (net.sensorNode) k = net.sensorNode(probe.id);
    if (k === null || k === undefined) return null;
    var n = net.nodes[k];
    if (probe.qty === 'p') return { max: U.paToPsia(n.pMax), min: null };
    return { max: U.kToR(n.TMax), min: U.kToR(n.TMin) };
  }

  function fmt(v) { return Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2); }

  // Evaluate one objective. `final` = the test ran to its full duration.
  function evaluate(obj, net, final) {
    var r = { pass: false, status: 'pending', detail: '' };
    if (obj.type === 'rated') {
      // a rated pipe must stay at or below its B31 design pressure for the whole test
      var li = net.pipeLink[obj.probe.id] !== undefined ? net.pipeLink[obj.probe.id] : net.compLink[obj.probe.id];
      var L = li === undefined ? null : net.links[li];
      if (!L) { r.status = 'fail'; r.detail = 'Pipe not found'; return r; }
      if (L.pDesign === undefined) { r.status = 'fail'; r.detail = 'This pipe has no material, so it has no design pressure'; return r; }
      // normal running: the design pressure; after a pressure control failure: the B31.8
      // para. 845.4.1 buildup the relief or pressure-limiting devices must hold it to
      var peak = U.paToPsia(L.pMaxN - net.pamb), limit = U.paToPsia(L.pDesign);
      r.detail = 'Peak ' + fmt(peak) + ' psig, design pressure ' + fmt(limit) + ' psig (' + fmt(limit + U.P_ATM_PSIA) + ' psia)';
      var bad = peak > limit;
      if (L.pMaxU > -Infinity) {
        var pu = U.paToPsia(L.pMaxU - net.pamb), lu = U.paToPsia(L.pBuildup);
        r.detail += '; after the regulator failed, peak ' + fmt(pu) + ' psig, allowed ' + fmt(lu) + ' psig';
        if (pu > lu) bad = true;
      }
      if (bad) { r.status = 'fail'; return r; }
      if (final) { r.pass = true; r.status = 'pass'; }
      return r;
    }
    if (obj.type === 'choked') return evalChoked(obj, net, final, r);
    if (obj.type === 'ratings') return evalRatings(net, final, r);
    if (obj.type === 'code') {
      var vs = Codes.violations(net);
      if (vs.length) {
        r.status = 'fail';
        r.detail = vs.length + (vs.length === 1 ? ' violation: ' : ' violations, first: ') + vs[0].code + ' ' + vs[0].para + ', ' + vs[0].name + ' at ' + vs[0].t.toFixed(1) + ' s';
        return r;
      }
      r.detail = 'None so far';
      if (final) { r.pass = true; r.status = 'pass'; r.detail = 'None'; }
      // A finished B31.8 strength test sets the line's MAOP (Table 841.3.2-1).
      var ct = net.codeTest;
      if (final && ct && ct.maop !== undefined) r.detail += '. The test supports an MAOP of ' + Math.round(ct.maop / U.PSI) + ' psig';
      return r;
    }
    var t = net.history.t, v = probeSeries(net, obj.probe), u = UNITS[obj.probe.qty];
    if (!v) { r.status = 'fail'; r.detail = 'Probe not found'; return r; }
    var tNow = t[t.length - 1];
    if (obj.type === 'band') {
      var lo = Infinity, hi = -Infinity, bad = null;
      for (var i = 0; i < t.length; i++) {
        if (t[i] < obj.from - 1e-9 || t[i] > obj.to + 1e-9) continue;
        if (v[i] < lo) lo = v[i];
        if (v[i] > hi) hi = v[i];
        if (bad === null && ((obj.min !== undefined && v[i] < obj.min) || (obj.max !== undefined && v[i] > obj.max))) bad = t[i];
      }
      if (lo === Infinity) { r.detail = 'Window starts at ' + obj.from + ' s'; return r; }
      r.detail = 'Range in window: ' + fmt(lo) + ' to ' + fmt(hi) + ' ' + u;
      if (bad !== null) { r.status = 'fail'; r.detail += ' (left the band at ' + bad.toFixed(1) + ' s)'; return r; }
      if (tNow >= obj.to - 1e-9 || final) { r.pass = true; r.status = 'pass'; }
      return r;
    }
    if (obj.type === 'limit') {
      var mx = -Infinity, mn = Infinity;
      for (var j = 0; j < v.length; j++) { if (v[j] > mx) mx = v[j]; if (v[j] < mn) mn = v[j]; }
      var ex = probeExtremes(net, obj.probe);
      if (ex && ex.max !== null && ex.max > mx) mx = ex.max;
      if (ex && ex.min !== null && ex.min < mn) mn = ex.min;
      var broke = (obj.max !== undefined && mx > obj.max) || (obj.min !== undefined && mn < obj.min);
      r.detail = obj.max !== undefined ? 'Peak ' + fmt(mx) + ' ' + u : 'Lowest ' + fmt(mn) + ' ' + u;
      if (broke) { r.status = 'fail'; return r; }
      if (final) { r.pass = true; r.status = 'pass'; }
      return r;
    }
    if (obj.type === 'reach') {
      for (var k = 0; k < v.length; k++) {
        var ok = obj.min !== undefined ? v[k] >= obj.min : v[k] <= obj.max;
        if (ok) {
          r.detail = 'Reached at ' + t[k].toFixed(1) + ' s';
          if (t[k] <= obj.by + 1e-9) { r.pass = true; r.status = 'pass'; } else r.status = 'fail';
          return r;
        }
      }
      r.detail = 'Now ' + fmt(v[v.length - 1]) + ' ' + u;
      if (tNow > obj.by + 1e-9 || final) r.status = 'fail';
      return r;
    }
    if (obj.type === 'final') {
      var last = v[v.length - 1];
      r.detail = (final ? 'Final ' : 'Now ') + fmt(last) + ' ' + u;
      if (!final) return r;
      var okF = (obj.min === undefined || last >= obj.min) && (obj.max === undefined || last <= obj.max);
      r.pass = okF; r.status = okF ? 'pass' : 'fail';
      return r;
    }
    r.detail = 'Unknown objective';
    return r;
  }

  // A restriction stays choked: forward flow with p_out / p_in at or below the critical
  // ratio of the gas at its inlet, at every sample in the window.
  function evalChoked(obj, net, final, r) {
    var li = net.compLink[obj.probe.id], L = li === undefined ? null : net.links[li];
    if (!L) { r.status = 'fail'; r.detail = 'Part not found'; return r; }
    var H = net.history, t = H.t, worst = -Infinity, rcAt = null, bad = null;
    for (var i = 0; i < t.length; i++) {
      if (t[i] < obj.from - 1e-9 || t[i] > obj.to + 1e-9) continue;
      var pa = H.p[L.a][i], pb = H.p[L.b][i], F = H.F[li][i];
      var rc = Flow.criticalRatio(Flow.kappaEff(net.gas, pa, H.T[L.a][i])), ratio = F > 0 && pa > pb ? pb / pa : 1;
      if (ratio - rc > worst) { worst = ratio - rc; rcAt = { r: ratio, rc: rc }; }
      if (bad === null && ratio > rc) bad = t[i];
    }
    if (!rcAt) { r.detail = 'Window starts at ' + obj.from + ' s'; return r; }
    r.detail = 'Highest pressure ratio ' + rcAt.r.toFixed(3) + ' (critical ' + rcAt.rc.toFixed(3) + ')';
    if (bad !== null) { r.status = 'fail'; r.detail += ', unchoked at ' + bad.toFixed(1) + ' s'; return r; }
    if (t[t.length - 1] >= obj.to - 1e-9 || final) { r.pass = true; r.status = 'pass'; }
    return r;
  }

  // Every regulator and relief valve stays within its rating (see Network.trackRatings).
  function evalRatings(net, final, r) {
    var gid = net.gas && net.gas.id, over = net.events.filter(function (e) { return e.kind === 'overrated'; });
    var parts = net.links.filter(function (L) { return L.kind === 'device' && (L.type === 'regulator' || L.type === 'relief'); });
    if (!parts.length) { r.detail = 'No regulator or relief valve in the design'; if (final) { r.pass = true; r.status = 'pass'; } return r; }
    if (over.length) {
      var e = over[0], L = net.links[net.compLink[e.comp]];
      r.status = 'fail';
      r.detail = e.type === 'regulator'
        ? e.comp + ' passed ' + fmt(U.kgsToScfm(e.val, gid)) + ' scfm at ' + e.t.toFixed(1) + ' s, rated ' + fmt(L.qr) + ' scfm'
        : e.comp + ' inlet reached ' + fmt(U.paToPsia(e.val)) + ' psia at ' + e.t.toFixed(1) + ' s, above 110 % of its ' + fmt(U.paToPsia(L.setP)) + ' psia set: more than its ' + fmt(L.qr) + ' scfm capacity';
      return r;
    }
    r.detail = parts.map(function (L) {
      if (L.type === 'relief') return L.id + ' inlet peak ' + fmt(U.paToPsia(L.held || 0)) + ' psia, limit ' + fmt(1.1 * U.paToPsia(L.setP)) + ' psia';
      return L.id + ' peak ' + fmt(U.kgsToScfm(L.held || 0, gid)) + ' of ' + fmt(L.qr) + ' scfm';
    }).join(', ');
    if (final) { r.pass = true; r.status = 'pass'; }
    return r;
  }

  // The objectives a run of `design` is scored on: the mission's own, plus "no B31 code
  // violations" whenever the B31 checks apply (a rated pipe, or a code pressure test).
  var CODE_OBJECTIVE = { type: 'code', label: 'No ASME B31 code violations (see Code check)', probe: {} };
  function objectivesFor(m, design) {
    var list = (m.objectives || []).slice();
    if (!m.sandbox && Codes.applies(design)) list.push(CODE_OBJECTIVE);
    return list;
  }

  function sameParams(a, b) {
    return Object.keys(a).concat(Object.keys(b)).every(function (k) { return a[k] === b[k]; });
  }

  // Build cost of a design: player-placed parts only (locked mission parts are free).
  function designCost(design, Comp) {
    var c = 0;
    design.components.forEach(function (x) { if (!x.locked || x.paid) c += Comp.cost(x.type, Object.assign(Comp.defaults(x.type), x.params)); });
    design.pipes.forEach(function (x) {
      if (x.existing && x.orig && sameParams(x.params, x.orig)) return;
      if (!x.locked || (x.editable && x.editable.length)) c += Comp.cost('pipe', Object.assign(Comp.defaults('pipe'), x.params));
    });
    return c;
  }

  // Stars: 1 = all objectives met, 2 = also within budget, 3 = also at or below par.
  function stars(m, results, cost) {
    if (!results.every(function (r) { return r.pass; })) return 0;
    if (cost > m.budget) return 1;
    return cost <= m.par ? 3 : 2;
  }

  // Rebuild a saved design on top of the mission's current fixed parts, keeping the
  // player's own parts and pipes (used when a mission's starting diagram changes).
  function mergeDesign(m, saved) {
    var d = startingDesign(m);
    var ids = {}; d.components.concat(d.pipes).forEach(function (x) { ids[x.id] = 1; });
    (saved.components || []).forEach(function (c) { if (!c.locked && !ids[c.id]) { d.components.push(c); ids[c.id] = 1; } });
    var used = {};
    d.pipes.forEach(function (p) { used[p.a.c + '.' + p.a.p] = used[p.b.c + '.' + p.b.p] = 1; });
    var has = function (id) { return d.components.some(function (c) { return c.id === id; }); };
    (saved.pipes || []).forEach(function (p) {
      if (p.locked || ids[p.id] || !has(p.a.c) || !has(p.b.c) || used[p.a.c + '.' + p.a.p] || used[p.b.c + '.' + p.b.p]) return;
      d.pipes.push(p); ids[p.id] = 1; used[p.a.c + '.' + p.a.p] = used[p.b.c + '.' + p.b.p] = 1;
    });
    if (saved.gas && m.sandbox) d.gas = saved.gas;
    if (saved.duration && m.sandbox) d.duration = saved.duration;
    return d;
  }

  // Fingerprint of a mission's fixed layout: a saved design is reused as is only while it matches.
  function signature(m) { return JSON.stringify([m.gas, m.components, m.pipes]); }

  // The design to open for mission m, from the saved copy in the current store ({sig, design},
  // always psia / degR) or, failing that, one from the old store (bar / degC, converted once).
  function restoreDesign(m, saved, old) {
    if (saved && saved.design && saved.design.components) {
      var d = saved.design;
      if (!d.units) d.units = 'us';          // saved before designs were marked: already in psia / degR
      var fixed = U.repairDesign(d);         // converted a second time by mistake: undo it
      if (Comp.toInches(d)) fixed = true;    // saved with sizes in mm: to inches and Cv, once
      if (Comp.lengthsToFeet(d)) fixed = true; // saved with pipe lengths in m: to ft, once
      // a repaired design or a changed mission takes the mission's own fixed parts and keeps the player's
      d = saved.sig === signature(m) && !fixed ? d : mergeDesign(m, d);
      if (m.test) d.test = clone(m.test); else delete d.test; // the test spec is the mission's, never a saved copy
      return d;
    }
    if (old && old.design && old.design.components) {
      var od = U.migrateDesign(old.design);
      Comp.toInches(od);
      Comp.lengthsToFeet(od);
      return mergeDesign(m, od);
    }
    var s = startingDesign(m);
    if (m.sandbox) s.gas = 'n2';
    return s;
  }

  var api = { mergeDesign: mergeDesign, signature: signature, restoreDesign: restoreDesign, MISSIONS: MISSIONS, SANDBOX: SANDBOX, startingDesign: startingDesign, solvedDesign: solvedDesign,
    clearedDesign: clearedDesign, removableCount: removableCount,
    evaluate: evaluate, objectivesFor: objectivesFor, probeSeries: probeSeries, probeExtremes: probeExtremes, toDisplay: toDisplay, UNITS: UNITS, designCost: designCost, stars: stars };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GSMissions = api;
})(this);
