/*
 * Missions: a fixed starting diagram, objectives, a budget and teaching notes.
 * Also the objective evaluator shared by the game and the tests.
 *
 * Probe quantities: 'p' (bar a), 'pin' / 'pout' (device inlet / outlet, bar a),
 * 'T' (deg C), 'mdot' (g/s). Objective types:
 *   band   value stays within [min, max] for from <= t <= to
 *   reach  value reaches min (or falls to max) no later than `by`
 *   limit  value never goes above max (or below min) during the whole test
 *   final  value at the end of the test is >= min (and/or <= max)
 */
(function (root) {
  'use strict';

  var MISSIONS = [
    {
      id: 'first-flow', title: 'First Flow', gas: 'air', duration: 10,
      brief: 'A wind-tunnel calibration rig needs a steady 30 g/s of air from the 8 bar shop supply, dumped to atmosphere. Build the line.',
      concept: 'When the downstream pressure is below about half the upstream pressure, the gas reaches the speed of sound in the narrowest section and the flow chokes. The mass flow is then set only by the throat area, the discharge coefficient and the upstream pressure and temperature: ṁ = CₑA·p₀·√(γ/RT₀)·(2/(γ+1))^((γ+1)/(2(γ−1))).',
      hints: [
        'Connecting the supply straight to the vent with a pipe lets far too much air through. Something has to set the flow.',
        'Check the pressure ratio across your restriction in the inspector. Below the critical ratio (about 0.53 for air) it is choked, and the flow scales with its area.',
        'The pipes have pressure losses of their own. If you are a little low, a slightly larger bore or a shorter, fatter pipe helps.'
      ],
      parts: ['line', 'orifice', 'valve', 'junction'],
      budget: 40, par: 20,
      components: [
        { id: 'shop', type: 'supply', name: 'Shop air', x: 140, y: 240, locked: true, params: { p: 8, T: 20 } },
        { id: 'exit', type: 'vent', name: 'Atmosphere', x: 640, y: 240, locked: true, params: { p: 1.013 } },
        { id: 'FM-1', type: 'fm', name: 'FM-1', x: 140, y: 130, locked: true, at: { c: 'shop' }, params: {} }
      ],
      pipes: [],
      objectives: [
        { type: 'band', label: 'FM-1 (supply flow) 27 to 33 g/s from 2 s to 10 s', probe: { id: 'FM-1', qty: 'mdot' }, min: 27, max: 33, from: 2, to: 10 }
      ],
      solution: {
        components: [{ id: 'o1', type: 'orifice', x: 380, y: 240, params: { d: 5.8, Cd: 0.62 } }],
        pipes: [{ id: 'p1', a: { c: 'shop', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 1, D: 10 } },
          { id: 'p2', a: { c: 'o1', p: 'out' }, b: { c: 'exit', p: 'in' }, params: { L: 1, D: 10 } }]
      }
    },
    {
      id: 'steady-feed', title: 'Steady Feed', gas: 'n2', duration: 45,
      brief: 'Feed nitrogen from the 12 bar header into an empty 200 L receiver at a constant 20 g/s, even as the receiver pressure climbs.',
      concept: 'A plain pipe passes a flow that depends on the pressure difference, so the flow falls as the receiver fills. A choked restriction does not "see" the downstream pressure at all: as long as the receiver stays below the critical pressure ratio, the flow stays constant.',
      hints: [
        'Compare FM-1 with PT-1 on the chart. If the flow sags as the receiver pressure climbs, the restriction is not choked.',
        'Choking needs the downstream pressure to stay below roughly 0.53 times the upstream pressure. Work out how high the receiver gets in 45 s.',
        'The flow scales with the effective area CₑA. Use the first run to calibrate, then scale the area by the ratio of the flow you want to the flow you got.'
      ],
      parts: ['line', 'orifice', 'valve', 'junction', 'check'],
      budget: 50, par: 25,
      components: [
        { id: 'header', type: 'supply', name: 'N₂ header', x: 140, y: 240, locked: true, params: { p: 12, T: 20 } },
        { id: 'rcv', type: 'tank', name: 'Receiver', x: 640, y: 240, locked: true, params: { V: 200, p0: 1.013, T0: 20, mawp: 15, heat: 'natural' } },
        { id: 'FM-1', type: 'fm', name: 'FM-1', x: 560, y: 110, locked: true, at: { c: 'rcv' }, params: {} },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 720, y: 110, locked: true, at: { c: 'rcv' }, params: {} }
      ],
      pipes: [],
      objectives: [
        { type: 'band', label: 'FM-1 (flow into the receiver) 18 to 22 g/s from 2 s to 45 s', probe: { id: 'FM-1', qty: 'mdot' }, min: 18, max: 22, from: 2, to: 45 },
        { type: 'limit', label: 'PT-1 (receiver) stays below its 15 bar rating', probe: { id: 'PT-1', qty: 'p' }, max: 15 }
      ],
      solution: {
        components: [{ id: 'o1', type: 'orifice', x: 380, y: 240, params: { d: 3.8, Cd: 0.62 } }],
        pipes: [{ id: 'p1', a: { c: 'header', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 1, D: 10 } },
          { id: 'p2', a: { c: 'o1', p: 'out' }, b: { c: 'rcv', p: 'w' }, params: { L: 1, D: 10 } }]
      }
    },
    {
      id: 'topping-off', title: 'Topping Off', gas: 'n2', duration: 600,
      brief: 'Charge a 50 L nitrogen accumulator from the 200 bar gas bank. It must hold at least 120 bar after 10 minutes, and its liner must never pass 65 °C.',
      concept: 'Filling a vessel compresses the gas already inside and turns the flow energy of the incoming gas into internal energy: an adiabatic fill ends hotter than the supply (up to γ times the supply temperature from vacuum). Heat leaks out through the walls over time, so the slower the fill, the cooler it stays. A hot vessel also loses pressure as it cools.',
      hints: [
        'Run a fast fill first and watch the temperature trace. Where does the peak happen?',
        'The walls can only shed heat at a limited rate. Trade fill speed against temperature.',
        'The pressure that counts is the one at the end, after some cooling.'
      ],
      parts: ['line', 'orifice', 'valve', 'regulator', 'check', 'junction'],
      budget: 80, par: 30,
      components: [
        { id: 'bank', type: 'supply', name: 'Gas bank', x: 140, y: 240, locked: true, params: { p: 200, T: 20 } },
        { id: 'acc', type: 'tank', name: 'Accumulator', x: 640, y: 240, locked: true, params: { V: 50, p0: 5, T0: 20, mawp: 220, heat: 'natural' } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 560, y: 110, locked: true, at: { c: 'acc' }, params: {} },
        { id: 'TC-1', type: 'tc', name: 'TC-1', x: 720, y: 110, locked: true, at: { c: 'acc' }, params: {} }
      ],
      pipes: [],
      objectives: [
        { type: 'final', label: 'PT-1 (accumulator) at least 120 bar at 600 s', probe: { id: 'PT-1', qty: 'p' }, min: 120 },
        { type: 'limit', label: 'TC-1 (accumulator) never above 65 °C', probe: { id: 'TC-1', qty: 'T' }, max: 65 },
        { type: 'limit', label: 'PT-1 (accumulator) never above its 220 bar rating', probe: { id: 'PT-1', qty: 'p' }, max: 220 }
      ],
      solution: {
        components: [{ id: 'o1', type: 'orifice', x: 380, y: 240, params: { d: 0.72, Cd: 0.62 } }],
        pipes: [{ id: 'p1', a: { c: 'bank', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 1, D: 6 } },
          { id: 'p2', a: { c: 'o1', p: 'out' }, b: { c: 'acc', p: 'w' }, params: { L: 1, D: 6 } }]
      }
    },
    {
      id: 'pressurant', title: 'Pressurant', gas: 'he', duration: 90,
      brief: 'A thruster test needs helium at 20 ± 1 bar at its inlet for a 90 s burn. All you have is a 300 bar, 40 L bottle that will blow down as you use it.',
      concept: 'A pressure regulator throttles a high, falling supply down to a steady outlet pressure. It works like a spring-loaded orifice: it only opens further when the outlet pressure drops, so a real regulator "droops" below its set point as the flow rises. Size it so the droop at your flow stays small, and set it with the droop in mind.',
      hints: [
        'Run once with a straight pipe and watch PT-1 track the bottle pressure as it empties. Add your own transducer on the bottle to compare.',
        'The regulator’s outlet sits a little below its set pressure when it is passing flow. A larger regulator needs to open less for the same flow.',
        'Helium has a much higher speed of sound than air, so for the same area and pressure it passes less mass but far more volume.'
      ],
      parts: ['line', 'orifice', 'valve', 'regulator', 'check', 'junction', 'relief'],
      budget: 180, par: 120,
      components: [
        { id: 'btl', type: 'tank', name: 'He bottle', x: 140, y: 240, locked: true, params: { V: 40, p0: 300, T0: 20, mawp: 330, heat: 'natural' } },
        { id: 'thr', type: 'orifice', name: 'Thruster injector', x: 620, y: 240, locked: true, params: { d: 2.5, Cd: 0.8 } },
        { id: 'amb', type: 'vent', name: 'Exhaust', x: 780, y: 240, locked: true, params: { p: 1.013 } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 560, y: 130, locked: true, at: { c: 'thr', p: 'in' }, params: {} }
      ],
      pipes: [
        { id: 'tail', a: { c: 'thr', p: 'out' }, b: { c: 'amb', p: 'in' }, locked: true, params: { L: 0.3, D: 12 } }
      ],
      objectives: [
        { type: 'band', label: 'PT-1 (injector inlet) 19 to 21 bar from 3 s to 90 s', probe: { id: 'PT-1', qty: 'p' }, min: 19, max: 21, from: 3, to: 90 }
      ],
      solution: {
        components: [{ id: 'r1', type: 'regulator', x: 380, y: 240, params: { set: 20.5, d: 4, droop: 5 } }],
        pipes: [{ id: 'p1', a: { c: 'btl', p: 'e' }, b: { c: 'r1', p: 'in' }, params: { L: 1, D: 6 } },
          { id: 'p2', a: { c: 'r1', p: 'out' }, b: { c: 'thr', p: 'in' }, params: { L: 1, D: 8 } }]
      }
    },
    {
      id: 'fail-safe', title: 'Fail Safe', gas: 'n2', duration: 60,
      brief: 'A 40 bar supply feeds a 10 bar-rated process vessel through a regulator. Tonight the regulator will fail wide open at 20 s. Protect the vessel without dumping gas during normal running.',
      concept: 'Every vessel that can be fed from a source above its rating needs overpressure protection sized for the worst credible case. A relief valve must pass the full failed-open flow while the vessel pressure is still within its allowed accumulation. That flow is choked through the failed regulator, so you can estimate it from the regulator size and the supply pressure.',
      hints: [
        'Run without protection first. Put a flow meter on the regulator to read its failed-open flow.',
        'A relief valve is fully open only at 10 % above its set pressure. Set it so that full lift happens below the vessel rating, but high enough that it stays shut during normal running.',
        'The relief must pass at least the failed-open flow at that pressure. Its line losses count too.'
      ],
      parts: ['line', 'relief', 'burst', 'orifice', 'valve', 'check', 'junction', 'vent'],
      budget: 120, par: 75,
      components: [
        { id: 'sup', type: 'supply', name: '40 bar supply', x: 100, y: 240, locked: true, params: { p: 40, T: 20 } },
        { id: 'reg', type: 'regulator', name: 'Regulator', x: 260, y: 240, locked: true, params: { set: 8, d: 3, droop: 5, failOpenAt: 20 } },
        { id: 'ves', type: 'tank', name: 'Process vessel', x: 460, y: 240, locked: true, params: { V: 100, p0: 7.9, T0: 20, mawp: 10, heat: 'natural' } },
        { id: 'use', type: 'orifice', name: 'Process demand', x: 640, y: 240, locked: true, params: { d: 1.5, Cd: 0.62 } },
        { id: 'stk', type: 'vent', name: 'Stack', x: 780, y: 240, locked: true, params: { p: 1.013 } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 400, y: 380, locked: true, at: { c: 'ves' }, params: {} }
      ],
      pipes: [
        { id: 'l1', a: { c: 'sup', p: 'out' }, b: { c: 'reg', p: 'in' }, locked: true, params: { L: 1, D: 10 } },
        { id: 'l2', a: { c: 'reg', p: 'out' }, b: { c: 'ves', p: 'w' }, locked: true, params: { L: 1, D: 10 } },
        { id: 'l3', a: { c: 'ves', p: 'e' }, b: { c: 'use', p: 'in' }, locked: true, params: { L: 1, D: 10 } },
        { id: 'l4', a: { c: 'use', p: 'out' }, b: { c: 'stk', p: 'in' }, locked: true, params: { L: 1, D: 10 } }
      ],
      objectives: [
        { type: 'limit', label: 'PT-1 (vessel) never above its 10 bar rating', probe: { id: 'PT-1', qty: 'p' }, max: 10 },
        { type: 'band', label: 'PT-1 (vessel) stays above 7.5 bar before the failure', probe: { id: 'PT-1', qty: 'p' }, min: 7.5, max: 10, from: 0, to: 19.9 }
      ],
      solution: {
        components: [{ id: 'rv', type: 'relief', x: 460, y: 80, rot: 0, params: { set: 8.8, d: 7 } },
          { id: 'v2', type: 'vent', x: 620, y: 80, params: { p: 1.013 } }],
        pipes: [{ id: 'p1', a: { c: 'ves', p: 'n' }, b: { c: 'rv', p: 'in' }, params: { L: 0.5, D: 12 } },
          { id: 'p2', a: { c: 'rv', p: 'out' }, b: { c: 'v2', p: 'in' }, params: { L: 0.5, D: 16 } }]
      }
    },
    {
      id: 'long-haul', title: 'Long Haul', gas: 'air', duration: 30,
      brief: 'A pneumatic tool 80 m from the compressor needs at least 7 bar at its inlet while it runs. Choose the line size: copper costs money.',
      concept: 'Wall friction costs pressure in proportion to the friction factor, the length over diameter and the dynamic pressure ρV²/2. For a fixed mass flow, velocity scales as 1/D², so the pressure drop falls roughly as 1/D⁵. Compressible flow makes it worse: as pressure falls the gas expands and speeds up.',
      hints: [
        'Select the long line during or after a run and read its velocity, Reynolds number and friction factor.',
        'Halving the diameter costs about 32 times the pressure drop. Small changes in size go a long way.',
        'The tool draws more flow at higher inlet pressure, so the line and the tool interact. Iterate.'
      ],
      parts: [],
      budget: 150, par: 125,
      components: [
        { id: 'cmp', type: 'supply', name: 'Compressor', x: 120, y: 240, locked: true, params: { p: 9, T: 25 } },
        { id: 'tool', type: 'orifice', name: 'Tool', x: 660, y: 240, locked: true, params: { d: 5, Cd: 0.8 } },
        { id: 'atm', type: 'vent', name: 'Exhaust', x: 800, y: 240, locked: true, params: { p: 1.013 } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 600, y: 130, locked: true, at: { c: 'tool', p: 'in' }, params: {} }
      ],
      pipes: [
        { id: 'line', a: { c: 'cmp', p: 'out' }, b: { c: 'tool', p: 'in' }, locked: true, editable: ['D', 'eps'], params: { L: 80, D: 6, eps: 1.5, K: 2 } },
        { id: 'tail', a: { c: 'tool', p: 'out' }, b: { c: 'atm', p: 'in' }, locked: true, params: { L: 0.3, D: 12 } }
      ],
      objectives: [
        { type: 'band', label: 'PT-1 (tool inlet) at least 7 bar from 5 s to 30 s', probe: { id: 'PT-1', qty: 'p' }, min: 7, max: 9, from: 5, to: 30 }
      ],
      solution: { components: [], pipes: [], edits: { line: { D: 14 } } }
    },
    {
      id: 'h2-fuel', title: 'Hydrogen Fueling', gas: 'h2', duration: 180,
      brief: 'Fill a 120 L car tank from 20 bar to at least 330 bar in three minutes. The composite tank must stay below 85 °C and below 437 bar.',
      concept: 'Hydrogen is unusual: at room temperature it warms when it is throttled (a negative Joule-Thomson coefficient), and fast filling heats the tank by compression as well. Real fueling stations precool the gas, often to −40 °C, so the tank can be filled in minutes without overheating.',
      hints: [
        'Try a fill with just an orifice. How hot does the tank get when it is fast enough?',
        'Slowing the fill does not get you there in three minutes. What else could keep the tank cool?',
        'The dispenser is at 450 bar, above the tank rating, so the fill has to be stopped or limited somehow.'
      ],
      parts: ['line', 'orifice', 'valve', 'regulator', 'check', 'cooler', 'junction'],
      budget: 260, par: 215,
      components: [
        { id: 'disp', type: 'supply', name: 'Dispenser', x: 120, y: 240, locked: true, params: { p: 450, T: 20 } },
        { id: 'car', type: 'tank', name: 'Vehicle tank', x: 700, y: 240, locked: true, params: { V: 120, p0: 20, T0: 20, mawp: 437, heat: 'natural' } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 620, y: 110, locked: true, at: { c: 'car' }, params: {} },
        { id: 'TC-1', type: 'tc', name: 'TC-1', x: 780, y: 110, locked: true, at: { c: 'car' }, params: {} }
      ],
      pipes: [],
      objectives: [
        { type: 'reach', label: 'PT-1 (tank) reaches 330 bar within 180 s', probe: { id: 'PT-1', qty: 'p' }, min: 330, by: 180 },
        { type: 'limit', label: 'TC-1 (tank) never above 85 °C', probe: { id: 'TC-1', qty: 'T' }, max: 85 },
        { type: 'limit', label: 'PT-1 (tank) never above 437 bar', probe: { id: 'PT-1', qty: 'p' }, max: 437 }
      ],
      solution: {
        components: [{ id: 'hx', type: 'cooler', x: 300, y: 240, params: { Tout: -40, d: 10 } },
          { id: 'o1', type: 'orifice', x: 500, y: 240, params: { d: 1.1, Cd: 0.62 } }],
        pipes: [{ id: 'p1', a: { c: 'disp', p: 'out' }, b: { c: 'hx', p: 'in' }, params: { L: 1, D: 6 } },
          { id: 'p2', a: { c: 'hx', p: 'out' }, b: { c: 'o1', p: 'in' }, params: { L: 1, D: 6 } },
          { id: 'p3', a: { c: 'o1', p: 'out' }, b: { c: 'car', p: 'w' }, params: { L: 1, D: 6 } }]
      }
    },
    {
      id: 'code-line', title: 'Code Line', gas: 'n2', duration: 260,
      brief: 'A 600 m steel line runs from the compressor station to a customer. A housing estate has gone up beside its last 200 m, so that section is now Location Class 3 under ASME B31.8 and its design pressure has fallen below the station\'s 80 bar. Reconnect the station so the customer still gets at least 1.4 kg/s, and keep both sections within their design pressure, also after the customer shuts its valve at 200 s. (Manifold has no natural gas yet, so nitrogen stands in.)',
      concept: 'B31.8 gives the design pressure of steel gas pipe as P = (2 S t / D) × F × E × T, where S is the specified minimum yield strength, t the wall thickness and D the outside diameter. Here E and T are both 1 (seamless pipe, below 121 °C). The design factor F falls as more people live near the line: 0.72 in open country (Class 1 Division 2), 0.50 in suburban Class 3. When the class along a line changes, the operator lowers the operating pressure or replaces that section with heavier pipe. A fixed restriction lowers the pressure only while gas flows: once the customer stops drawing, the line packs up to full station pressure. A regulator locks up at its set pressure, so it holds the limit with no flow at all.',
      ref: { label: 'B31.8 study notes: location classes and the design formula', url: 'https://arefabdala.github.io/ASME-B31/study/b31-8/' },
      hints: [
        'Select each line section and read its design pressure. Which one sets the limit now?',
        'Design pressures are gauge, and regulator set points are absolute: add about 1 bar. The regulator must lock up at or below the weakest section\'s limit.',
        'A regulator droops as flow rises, so set it too low and the customer goes short. Relaying the Class 3 section with a heavier wall also works. Compare the cost.'
      ],
      parts: ['line', 'regulator', 'relief', 'orifice', 'valve', 'check', 'junction'],
      budget: 4200, par: 200,
      components: [
        { id: 'cs', type: 'supply', name: 'Compressor station', x: 100, y: 240, locked: true, params: { p: 80, T: 15 } },
        { id: 'hdr', type: 'junction', name: 'Line inlet', x: 320, y: 240, locked: true, params: {} },
        { id: 'mp', type: 'junction', name: 'Estate boundary', x: 520, y: 240, locked: true, params: {} },
        { id: 'cust', type: 'valve', name: 'Customer valve', x: 700, y: 240, locked: true, params: { d: 15, Cd: 0.62, init: 'open', tAct: 200, stroke: 2 } },
        { id: 'atm', type: 'vent', name: 'Customer', x: 840, y: 240, locked: true, params: { p: 1.013 } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 320, y: 130, locked: true, at: { c: 'hdr' }, params: {} },
        { id: 'PT-2', type: 'pt', name: 'PT-2', x: 520, y: 130, locked: true, at: { c: 'mp' }, params: {} },
        { id: 'FM-1', type: 'fm', name: 'FM-1', x: 700, y: 130, locked: true, at: { c: 'cust' }, params: {} }
      ],
      pipes: [
        { id: 'seg1', a: { c: 'hdr', p: 'e' }, b: { c: 'mp', p: 'w' }, locked: true, existing: true, editable: ['grade', 't'],
          params: { L: 400, D: 108.2, eps: 45, K: 0.5, grade: 'b', t: 3.05, F: '0.72' } },
        { id: 'seg2', a: { c: 'mp', p: 'e' }, b: { c: 'cust', p: 'in' }, locked: true, existing: true, editable: ['grade', 't'],
          params: { L: 200, D: 108.2, eps: 45, K: 0.5, grade: 'b', t: 3.05, F: '0.5' } },
        { id: 'tail', a: { c: 'cust', p: 'out' }, b: { c: 'atm', p: 'in' }, locked: true, params: { L: 1, D: 50 } }
      ],
      objectives: [
        { type: 'band', label: 'FM-1 (customer valve) at least 1.4 kg/s from 150 s to 199 s', probe: { id: 'FM-1', qty: 'mdot' }, min: 1400, max: 5000, from: 150, to: 199 },
        { type: 'rated', label: 'Pipe from Line inlet to Estate boundary (Class 1) within its design pressure', probe: { id: 'seg1' } },
        { type: 'rated', label: 'Pipe from Estate boundary to Customer valve (Class 3) within its design pressure', probe: { id: 'seg2' } }
      ],
      solution: {
        components: [{ id: 'r1', type: 'regulator', x: 210, y: 240, params: { set: 64, d: 20, droop: 5 } }],
        pipes: [{ id: 'p1', a: { c: 'cs', p: 'out' }, b: { c: 'r1', p: 'in' }, params: { L: 2, D: 50 } },
          { id: 'p2', a: { c: 'r1', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 2, D: 50 } }]
      },
      // The other fix B31.8 allows: relay the Class 3 section with a heavier wall. It works but costs far more.
      altSolution: {
        components: [],
        pipes: [{ id: 'p1', a: { c: 'cs', p: 'out' }, b: { c: 'hdr', p: 'w' }, params: { L: 5, D: 50 } }],
        edits: { seg2: { t: 4 } }
      }
    },
    {
      id: 'pneumatic-test', title: 'Pneumatic Test', gas: 'n2', duration: 300,
      brief: 'A new process spool, designed for 10 bar(g) under ASME B31.3, has to be leak tested with nitrogen. Bring it into the pneumatic test window, 11.0 to 13.3 bar(g), and hold it there. The test regulator has a worn seat and will fail wide open at 240 s: make sure the spool never goes above 13.3 bar(g).',
      concept: 'B31.3 lets a system be leak tested with gas instead of water, at no less than 1.1 times its design pressure and no more than 1.33 times, with extra precautions. Those precautions matter because a gas test stores far more energy than a water test: gas is compressible, so the spool holds a charge that a rupture would release at once. Watch your units too. Design and test pressures are gauge, the regulator is set in absolute bar, and a burst disc ruptures on the pressure difference across it, which here is the gauge pressure in the spool.',
      ref: { label: 'B31.3 study notes: fluid service and leak tests', url: 'https://arefabdala.github.io/ASME-B31/study/b31-3-b31-12/' },
      hints: [
        'Convert first: 11.0 to 13.3 bar(g) is about 12.0 to 14.3 bar(a). Where should the regulator lock up?',
        'When the regulator fails open, the spool climbs fast. A burst disc to atmosphere has to rupture above the hold pressure but below the 1.33 limit.',
        'Once it ruptures, the disc must pass more than the failed regulator delivers. Read that flow from a run without protection. The pipes to and from the disc count too: a thin vent line chokes it.'
      ],
      parts: ['line', 'burst', 'relief', 'valve', 'orifice', 'check', 'junction', 'vent'],
      budget: 120, par: 45,
      components: [
        { id: 'cart', type: 'supply', name: 'N₂ test cart', x: 100, y: 240, locked: true, params: { p: 200, T: 20 } },
        { id: 'reg', type: 'regulator', name: 'Test regulator', x: 280, y: 240, locked: true, editable: ['set'], params: { set: 8, d: 2.5, droop: 5, failOpenAt: 240 } },
        { id: 'spool', type: 'tank', name: 'Spool under test', x: 520, y: 240, locked: true, params: { V: 400, p0: 1.013, T0: 20, mawp: 14.3, heat: 'natural' } },
        { id: 'PT-1', type: 'pt', name: 'PT-1', x: 660, y: 150, locked: true, at: { c: 'spool' }, params: {} }
      ],
      pipes: [
        { id: 't1', a: { c: 'cart', p: 'out' }, b: { c: 'reg', p: 'in' }, locked: true, params: { L: 2, D: 6 } },
        { id: 't2', a: { c: 'reg', p: 'out' }, b: { c: 'spool', p: 'w' }, locked: true, params: { L: 3, D: 10 } }
      ],
      objectives: [
        { type: 'reach', label: 'PT-1 (spool) reaches 11.0 bar(g) (12.0 bar(a)) within 120 s', probe: { id: 'PT-1', qty: 'p' }, min: 12.0, by: 120 },
        { type: 'band', label: 'PT-1 (spool) held at 11.0 to 13.3 bar(g) from 120 s to 235 s', probe: { id: 'PT-1', qty: 'p' }, min: 12.0, max: 14.3, from: 120, to: 235 },
        { type: 'limit', label: 'PT-1 (spool) never above 1.33 × design, 13.3 bar(g) (14.3 bar(a))', probe: { id: 'PT-1', qty: 'p' }, max: 14.3 }
      ],
      solution: {
        components: [{ id: 'bd', type: 'burst', x: 520, y: 80, params: { dp: 12.5, d: 20 } },
          { id: 'v1', type: 'vent', x: 680, y: 80, params: { p: 1.013 } }],
        pipes: [{ id: 'p1', a: { c: 'spool', p: 'n' }, b: { c: 'bd', p: 'in' }, params: { L: 0.5, D: 25 } },
          { id: 'p2', a: { c: 'bd', p: 'out' }, b: { c: 'v1', p: 'in' }, params: { L: 0.5, D: 25 } }],
        edits: { reg: { set: 12.6 } }
      }
    }
  ];

  var SANDBOX = {
    id: 'sandbox', title: 'Sandbox', gas: 'n2', duration: 30, sandbox: true,
    brief: 'Build anything. Pick a working gas, place parts, connect ports with pipes and run a test.',
    parts: null, components: [], pipes: [], objectives: []
  };

  /* ---------- building a system from a mission (+ player additions) ---------- */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function startingDesign(m) {
    var d = { gas: m.gas, duration: m.duration, components: clone(m.components), pipes: clone(m.pipes) };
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

  /* ---------- objectives ---------- */

  var UNITS = { p: 'bar', pin: 'bar', pout: 'bar', T: '°C', mdot: 'g/s' };
  function toDisplay(qty, v) {
    if (qty === 'T') return v - 273.15;
    if (qty === 'mdot') return v * 1000;
    return v / 1e5;
  }

  // Series of display values for a probe.
  function probeSeries(net, probe) {
    var raw = net.series(probe.id, probe.qty);
    if (!raw) return null;
    return raw.map(function (v) { return toDisplay(probe.qty, v); });
  }

  // Extremes tracked every time step (not just at samples) for single-node probes.
  function probeExtremes(net, probe) {
    if (probe.qty !== 'p' && probe.qty !== 'T') return null;
    var k = null, cn = net.compNodes[probe.id];
    if (cn && cn.main !== undefined) k = cn.main;
    else if (net.sensorNode) k = net.sensorNode(probe.id);
    if (k === null || k === undefined) return null;
    var n = net.nodes[k];
    if (probe.qty === 'p') return { max: n.pMax / 1e5, min: null };
    return { max: n.TMax - 273.15, min: n.TMin - 273.15 };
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
      var peak = (L.pMax - net.pamb) / 1e5, limit = L.pDesign / 1e5;
      r.detail = 'Peak ' + fmt(peak) + ' bar(g), design pressure ' + fmt(limit) + ' bar(g)';
      if (peak > limit) { r.status = 'fail'; return r; }
      if (final) { r.pass = true; r.status = 'pass'; }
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

  function sameParams(a, b) {
    return Object.keys(a).concat(Object.keys(b)).every(function (k) { return a[k] === b[k]; });
  }

  // Build cost of a design: player-placed parts only (locked mission parts are free).
  function designCost(design, Comp) {
    var c = 0;
    design.components.forEach(function (x) { if (!x.locked) c += Comp.cost(x.type, Object.assign(Comp.defaults(x.type), x.params)); });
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

  var api = { mergeDesign: mergeDesign, MISSIONS: MISSIONS, SANDBOX: SANDBOX, startingDesign: startingDesign, solvedDesign: solvedDesign,
    evaluate: evaluate, probeSeries: probeSeries, toDisplay: toDisplay, UNITS: UNITS, designCost: designCost, stars: stars };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GSMissions = api;
})(this);
