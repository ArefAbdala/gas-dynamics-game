/*
 * The missions, built from missions/*.json by scripts/build-missions.js. Do not edit this
 * file: change the JSON files and run `node scripts/build-missions.js`. CI and npm test fail
 * when this file and the JSON files differ. missions.js reads the list from here.
 */
(function (root) {
  'use strict';
  var DATA = [
/* 01-first-flow.json */
{
  "id": "first-flow",
  "title": "First Flow",
  "gas": "air",
  "duration": 10,
  "brief": "A wind-tunnel calibration rig needs a steady 50 scfm of air discharged to atmosphere from the 115 psia (100 psig) shop supply. The discharge line to atmosphere is already in, with flow meter FM-1 on it, and so is the calibration orifice that has to set the flow. Pipe the supply through the orifice to the discharge line and pick the stock bore that makes FM-1 read 50 ± 5 scfm with the orifice choked.",
  "concept": "When the downstream pressure is below about half the upstream pressure, the gas reaches the speed of sound in the narrowest section and the flow chokes. The mass flow through a throat of area $A$ at Mach number $M$ is $\\dot m=\\frac{C_dA\\,p_t}{\\sqrt{T_t}}\\sqrt{\\frac{\\gamma}{R}}\\;M\\left(1+\\frac{\\gamma-1}{2}M^2\\right)^{-\\frac{\\gamma+1}{2(\\gamma-1)}}$, with $p_t$ and $T_t$ the upstream total (stagnation) pressure and temperature and $C_d$ the discharge coefficient. Choked, the throat sits at $M=1$, so the flow is set only by $A$, $C_d$, $p_t$ and $T_t$. That form needs consistent units (SI, or slugs). The game shows $p_t$ in psia and $\\dot m$ in lbm/s, and a pound-force is not a pound-mass, so it multiplies $\\gamma/R$ by $g_c=32.174\\ \\mathrm{lbm\\,ft/(lbf\\,s^2)}$, the unit conversion between them, not gravity. It also divides $R$ by the real-gas compressibility $Z$. Open \"Equations & sources\" on any part to see this with your numbers in it.",
  "hints": [
    "The orifice sets the flow only while it is choked. Select it after a run and read its pressure ratio.",
    "Check the pressure ratio across your restriction in the inspector. Below the critical ratio (about 0.53 for air) it is choked, and the flow scales with its area.",
    "The pipes have pressure losses of their own. If you are a little low, the next stock bore up or a shorter, fatter pipe helps. A pipe so thin that it chokes on its own takes the job away from the orifice."
  ],
  "parts": ["line", "valve", "junction"],
  "budget": 40,
  "par": 20,
  "components": [
    { "id": "shop", "type": "supply", "name": "Shop air", "x": 140, "y": 240, "locked": true, "params": { "p": 115, "T": 528 } },
    { "id": "o1", "type": "orifice", "name": "Calibration orifice", "x": 340, "y": 240, "locked": true, "paid": true, "editable": ["d"], "params": { "d": 0.09375, "mfg": "sharp" } },
    { "id": "dis", "type": "line", "name": "Discharge line", "x": 540, "y": 240, "locked": true, "params": { "L": 6.5, "D": 1.049, "t": 0.133, "eps": 0.0018, "K": 0.5 } },
    { "id": "exit", "type": "vent", "name": "Atmosphere", "x": 720, "y": 240, "locked": true, "params": { "p": 14.696 } },
    { "id": "FM-1", "type": "fm", "name": "FM-1", "x": 540, "y": 130, "locked": true, "at": { "c": "dis" }, "params": {} }
  ],
  "pipes": [
    { "id": "tail", "a": { "c": "dis", "p": "out" }, "b": { "c": "exit", "p": "in" }, "locked": true, "params": { "L": 1, "D": 1.049, "t": 0.133, "eps": 0.0018 } }
  ],
  "objectives": [
    { "type": "band", "label": "FM-1 (discharge line to atmosphere) 45 to 55 scfm from 2 s to 10 s", "probe": { "id": "FM-1", "qty": "mdot" }, "min": 45, "max": 55, "from": 2, "to": 10 },
    { "type": "choked", "label": "Calibration orifice stays choked from 2 s to 10 s, so it sets the flow", "probe": { "id": "o1" }, "from": 2, "to": 10 }
  ],
  "solution": {
    "components": [],
    "pipes": [
      { "id": "p1", "a": { "c": "shop", "p": "out" }, "b": { "c": "o1", "p": "in" }, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "o1", "p": "out" }, "b": { "c": "dis", "p": "in" }, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } }
    ],
    "edits": { "o1": { "d": 0.21875 } }
  }
},
/* 02-steady-feed.json */
{
  "id": "steady-feed",
  "title": "Steady Feed",
  "gas": "n2",
  "duration": 45,
  "brief": "Feed nitrogen from the 175 psia header into a 60 gal (8.02 ft³) receiver, which starts at atmospheric pressure (14.7 psia), at a constant 40 ± 4 scfm even as the receiver pressure climbs. The feed orifice is in place: pipe it in and pick the stock bore that gives that flow and stays choked for the whole fill.",
  "concept": "An unchoked restriction passes a flow that depends on the pressure difference, so the flow falls as the receiver fills. A choked restriction does not \"see\" the downstream pressure at all: as long as the receiver stays below the critical pressure ratio, the flow stays constant.",
  "hints": [
    "Compare FM-1 with PT-1 on the chart. If the flow sags as the receiver pressure climbs, the restriction is not choked.",
    "Choking needs the downstream pressure to stay below roughly 0.53 times the upstream pressure. Work out how high the receiver gets in 45 s.",
    "The flow scales with the effective area CₑA. Use the first run to calibrate, then scale the area by the ratio of the flow you want to the flow you got, and take the nearest stock bore."
  ],
  "parts": ["line", "valve", "junction", "check"],
  "budget": 50,
  "par": 25,
  "components": [
    { "id": "header", "type": "supply", "name": "N₂ header", "x": 140, "y": 240, "locked": true, "params": { "p": 175, "T": 528 } },
    { "id": "o1", "type": "orifice", "name": "Feed orifice", "x": 380, "y": 240, "locked": true, "paid": true, "editable": ["d"], "params": { "d": 0.25, "mfg": "sharp" } },
    { "id": "rcv", "type": "tank", "name": "Receiver", "x": 640, "y": 240, "locked": true, "params": { "V": 8.021, "p0": 14.696, "T0": 528, "mawp": 214.7, "heat": "natural" } },
    { "id": "FM-1", "type": "fm", "name": "FM-1", "x": 560, "y": 110, "locked": true, "at": { "c": "rcv" }, "params": {} },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 720, "y": 110, "locked": true, "at": { "c": "rcv" }, "params": {} }
  ],
  "pipes": [],
  "objectives": [
    { "type": "band", "label": "FM-1 (flow into the receiver) 36 to 44 scfm from 2 s to 45 s", "probe": { "id": "FM-1", "qty": "mdot" }, "min": 36, "max": 44, "from": 2, "to": 45 },
    { "type": "choked", "label": "Feed orifice stays choked from 2 s to 45 s", "probe": { "id": "o1" }, "from": 2, "to": 45 }
  ],
  "solution": {
    "components": [],
    "pipes": [
      { "id": "p1", "a": { "c": "header", "p": "out" }, "b": { "c": "o1", "p": "in" }, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "o1", "p": "out" }, "b": { "c": "rcv", "p": "w" }, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } }
    ],
    "edits": { "o1": { "d": 0.15625 } }
  }
},
/* 03-topping-off.json */
{
  "id": "topping-off",
  "title": "Topping Off",
  "gas": "n2",
  "duration": 600,
  "brief": "Charge a 15 gal (2.01 ft³) nitrogen accumulator from the 3000 psia gas bank. It must hold at least 2300 psia after 10 minutes, and the gas in it must never pass 610 °R (150 °F), the limit its liner is rated for.",
  "concept": "Filling a vessel compresses the gas already inside and turns the flow energy of the incoming gas into internal energy: an adiabatic fill ends hotter than the supply (up to $\\gamma$ times the supply temperature from vacuum). Heat leaks out through the walls over time, so the slower the fill, the cooler it stays. A hot vessel also loses pressure as it cools.",
  "hints": [
    "Run a fast fill first and watch the temperature trace. Where does the peak happen?",
    "The walls can only shed heat at a limited rate. Trade fill speed against temperature.",
    "The fill runs right up to the end of the test, so the gas is at its warmest when the final pressure is read. Fill as fast as the temperature limit allows."
  ],
  "parts": ["line", "orifice", "valve", "regulator", "check", "junction"],
  "budget": 80,
  "par": 30,
  "components": [
    { "id": "bank", "type": "supply", "name": "Gas bank", "x": 140, "y": 240, "locked": true, "params": { "p": 3000, "T": 528 } },
    { "id": "acc", "type": "tank", "name": "Accumulator", "x": 640, "y": 240, "locked": true, "params": { "V": 2.005, "p0": 75, "T0": 528, "mawp": 3300, "heat": "natural" } },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 560, "y": 110, "locked": true, "at": { "c": "acc" }, "params": {} },
    { "id": "TC-1", "type": "tc", "name": "TC-1", "x": 720, "y": 110, "locked": true, "at": { "c": "acc" }, "params": {} }
  ],
  "pipes": [],
  "objectives": [
    { "type": "final", "label": "PT-1 (accumulator) at least 2300 psia at 600 s", "probe": { "id": "PT-1", "qty": "p" }, "min": 2300 },
    { "type": "limit", "label": "TC-1 (accumulator) never above 610 °R (150 °F)", "probe": { "id": "TC-1", "qty": "T" }, "max": 610 }
  ],
  "solution": {
    "components": [
      { "id": "o1", "type": "orifice", "x": 380, "y": 240, "params": { "d": 0.03125, "mfg": "sharp" } }
    ],
    "pipes": [
      { "id": "p1", "a": { "c": "bank", "p": "out" }, "b": { "c": "o1", "p": "in" }, "params": { "L": 3, "D": 0.18, "t": 0.035, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "o1", "p": "out" }, "b": { "c": "acc", "p": "w" }, "params": { "L": 3, "D": 0.18, "t": 0.035, "eps": 0.00006 } }
    ]
  }
},
/* 04-pressurant.json */
{
  "id": "pressurant",
  "title": "Pressurant",
  "gas": "he",
  "duration": 270,
  "brief": "A thruster test needs helium at 300 ± 15 psia at its injector inlet for a 270 s burn. The helium comes from a rack of K bottles filled to 2265 psig (2279.7 psia) at 70 °F. Size the rack and its regulator. Every bottle costs money, and a rack that runs short makes the regulator drop out before the burn ends.",
  "concept": "A pressure regulator throttles a high, falling supply down to a steady outlet pressure, and droops a little below its set point as the flow rises. A rack of bottles is a finite supply: its gas mass is $m=\\rho(p,T)\\,V$, with the density from the real-gas equation of state, and its pressure falls as that mass leaves. Not all of it is usable. Once the rack can no longer push the demand through the regulator wide open, the regulator goes full open and its outlet follows the falling rack down. Everything below that pressure stays in the bottles. Blowing down also cools the gas, and cold gas is denser, so even more is left behind than the room-temperature numbers suggest.",
  "hints": [
    "Run it with the 2 bottles you start with, then select the rack: it shows the scf left, the scf still usable, and when the regulator went wide open.",
    "Usable gas is what lies above the rack pressure the regulator needs: roughly its outlet pressure plus the drop it needs to pass the flow wide open, plus the feed line loss. Count the burn's gas in scf and compare it with the usable scf per bottle.",
    "The rack gets very cold as it blows down, so leave a margin. A larger regulator needs less pressure drop at full open, which strands a little less gas."
  ],
  "parts": ["line", "orifice", "valve", "regulator", "check", "junction", "relief"],
  "budget": 260,
  "par": 225,
  "components": [
    {
      "id": "btl",
      "type": "rack",
      "name": "He K-bottle rack",
      "x": 140,
      "y": 240,
      "locked": true,
      "paid": true,
      "editable": ["n"],
      "params": { "n": 2, "Vw": 1.55, "p0": 2279.7, "T0": 529.67, "heat": "natural" }
    },
    { "id": "thr", "type": "orifice", "name": "Thruster injector", "x": 620, "y": 240, "locked": true, "params": { "d": 0.09375, "mfg": "drilled" } },
    { "id": "amb", "type": "vent", "name": "Exhaust", "x": 780, "y": 240, "locked": true, "params": { "p": 14.696 } },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 560, "y": 130, "locked": true, "at": { "c": "thr", "p": "in" }, "params": {} }
  ],
  "pipes": [
    { "id": "tail", "a": { "c": "thr", "p": "out" }, "b": { "c": "amb", "p": "in" }, "locked": true, "params": { "L": 1, "D": 0.402, "t": 0.049, "eps": 0.00006 } }
  ],
  "objectives": [
    { "type": "band", "label": "PT-1 (injector inlet) 285 to 315 psia from 3 s to 270 s", "probe": { "id": "PT-1", "qty": "p" }, "min": 285, "max": 315, "from": 3, "to": 270 }
  ],
  "solution": {
    "components": [
      { "id": "r1", "type": "regulator", "x": 380, "y": 240, "params": { "set": 305, "Cv": 0.5 } }
    ],
    "pipes": [
      { "id": "p1", "a": { "c": "btl", "p": "out" }, "b": { "c": "r1", "p": "in" }, "params": { "L": 3, "D": 0.18, "t": 0.035, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "r1", "p": "out" }, "b": { "c": "thr", "p": "in" }, "params": { "L": 3, "D": 0.305, "t": 0.035, "eps": 0.00006 } }
    ],
    "edits": { "btl": { "n": 3 } }
  }
},
/* 05-fail-safe.json */
{
  "id": "fail-safe",
  "title": "Fail Safe",
  "gas": "n2",
  "duration": 60,
  "brief": "A 600 psia supply feeds a 30 gal process vessel rated 150 psig (164.7 psia) through a regulator set at 120 psia. In this test the regulator fails wide open at 20 s. Protect the vessel without dumping gas during normal running.",
  "concept": "Every vessel that can be fed from a source above its rating needs overpressure protection sized for the worst credible case. A relief valve must pass the full failed-open flow while the vessel pressure is still within its allowed accumulation. That flow is choked through the failed regulator, so you can estimate it from the regulator size and the supply pressure.",
  "hints": [
    "Run without protection first. Put a flow meter on the regulator to read its failed-open flow.",
    "A relief valve is fully open only at 10 % above its set pressure. Set it so that full lift happens below the vessel rating, but high enough that it stays shut during normal running.",
    "The relief must pass at least the failed-open flow at that pressure. Its orifice letter and set pressure give its capacity. Its line losses count too: a hook-up tube that is too small starves it."
  ],
  "parts": ["line", "relief", "orifice", "valve", "check", "junction", "vent"],
  "budget": 120,
  "par": 75,
  "components": [
    { "id": "sup", "type": "supply", "name": "600 psia supply", "x": 100, "y": 240, "locked": true, "params": { "p": 600, "T": 528 } },
    { "id": "reg", "type": "regulator", "name": "Regulator", "x": 260, "y": 240, "locked": true, "params": { "set": 120, "Cv": 0.5, "failOpenAt": 20 } },
    { "id": "ves", "type": "tank", "name": "Process vessel", "x": 460, "y": 240, "locked": true, "params": { "V": 4.01, "p0": 119, "T0": 528, "mawp": 164.7, "heat": "natural" } },
    { "id": "use", "type": "orifice", "name": "Process demand", "x": 640, "y": 240, "locked": true, "params": { "d": 0.0625, "mfg": "sharp" } },
    { "id": "stk", "type": "vent", "name": "Stack", "x": 780, "y": 240, "locked": true, "params": { "p": 14.696 } },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 400, "y": 380, "locked": true, "at": { "c": "ves" }, "params": {} }
  ],
  "pipes": [
    { "id": "l1", "a": { "c": "sup", "p": "out" }, "b": { "c": "reg", "p": "in" }, "locked": true, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } },
    { "id": "l2", "a": { "c": "reg", "p": "out" }, "b": { "c": "ves", "p": "w" }, "locked": true, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } },
    { "id": "l3", "a": { "c": "ves", "p": "e" }, "b": { "c": "use", "p": "in" }, "locked": true, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } },
    { "id": "l4", "a": { "c": "use", "p": "out" }, "b": { "c": "stk", "p": "in" }, "locked": true, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } }
  ],
  "objectives": [
    { "type": "limit", "label": "PT-1 (vessel) never above its 164.7 psia (150 psig) rating", "probe": { "id": "PT-1", "qty": "p" }, "max": 164.7 },
    { "type": "band", "label": "PT-1 (vessel) stays above 110 psia before the failure", "probe": { "id": "PT-1", "qty": "p" }, "min": 110, "max": 164.7, "from": 0, "to": 19.9 }
  ],
  "solution": {
    "components": [
      { "id": "rv", "type": "relief", "x": 460, "y": 80, "rot": 0, "params": { "set": 145, "orf": "D" } },
      { "id": "v2", "type": "vent", "x": 620, "y": 80, "params": { "p": 14.696 } }
    ],
    "pipes": [
      { "id": "p1", "a": { "c": "ves", "p": "n" }, "b": { "c": "rv", "p": "in" }, "params": { "L": 1.5, "D": 0.62, "t": 0.065, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "rv", "p": "out" }, "b": { "c": "v2", "p": "in" }, "params": { "L": 1.5, "D": 0.834, "t": 0.083, "eps": 0.00006 } }
    ]
  }
},
/* 06-long-haul.json */
{
  "id": "long-haul",
  "title": "Long Haul",
  "gas": "air",
  "duration": 30,
  "brief": "A pneumatic tool 260 ft from the compressor needs at least 100 psia at its inlet while it runs. Choose the copper tube size: copper costs money.",
  "concept": "Wall friction costs pressure in proportion to the friction factor, the length over diameter and the dynamic pressure $\\rho V^2/2$. For a fixed mass flow, velocity scales as $1/D^2$, so the pressure drop falls roughly as $1/D^5$. Compressible flow makes it worse: as pressure falls the gas expands and speeds up.",
  "hints": [
    "Select the long line during or after a run and read its velocity, Reynolds number and friction factor.",
    "Halving the diameter costs about 32 times the pressure drop. Small changes in size go a long way.",
    "The tool draws more flow at higher inlet pressure, so the line and the tool interact. Iterate."
  ],
  "parts": [],
  "budget": 150,
  "par": 125,
  "components": [
    { "id": "cmp", "type": "supply", "name": "Compressor", "x": 120, "y": 240, "locked": true, "params": { "p": 130, "T": 537 } },
    { "id": "tool", "type": "orifice", "name": "Tool", "x": 660, "y": 240, "locked": true, "params": { "d": 0.1875, "mfg": "drilled" } },
    { "id": "atm", "type": "vent", "name": "Exhaust", "x": 800, "y": 240, "locked": true, "params": { "p": 14.696 } },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 600, "y": 130, "locked": true, "at": { "c": "tool", "p": "in" }, "params": {} }
  ],
  "pipes": [
    { "id": "line", "a": { "c": "cmp", "p": "out" }, "b": { "c": "tool", "p": "in" }, "locked": true, "editable": ["D", "t", "eps"], "sizes": "copper", "params": { "L": 260, "D": 0.315, "t": 0.03, "eps": 0.00006, "K": 2 } },
    { "id": "tail", "a": { "c": "tool", "p": "out" }, "b": { "c": "atm", "p": "in" }, "locked": true, "params": { "L": 1, "D": 0.545, "t": 0.04, "eps": 0.00006 } }
  ],
  "objectives": [
    { "type": "band", "label": "PT-1 (tool inlet) at least 100 psia from 5 s to 30 s", "probe": { "id": "PT-1", "qty": "p" }, "min": 100, "max": 130, "from": 5, "to": 30 }
  ],
  "solution": { "components": [], "pipes": [], "edits": { "line": { "D": 0.545, "t": 0.04, "eps": 0.00006 } } }
},
/* 07-h2-fuel.json */
{
  "id": "h2-fuel",
  "title": "Hydrogen Fueling",
  "gas": "h2",
  "duration": 180,
  "brief": "Fill a 4.24 ft³ car tank from 300 psia to at least 4800 psia in three minutes. The composite tank must stay below 645 °R (85 °C) and below 6340 psia.",
  "concept": "Hydrogen is unusual: at room temperature it warms when it is throttled (a negative Joule-Thomson coefficient), and fast filling heats the tank by compression as well. Real fueling stations precool the gas, often to −40 °F (420 °R, which is also −40 °C), so the tank can be filled in minutes without overheating.",
  "hints": [
    "Try a fill with just an orifice. How hot does the tank get when it is fast enough?",
    "Slowing the fill does not get you there in three minutes. What else could keep the tank cool?",
    "The dispenser is at 6500 psia, above the tank rating, so the fill has to be stopped or limited somehow. A regulator closes on its own when the tank reaches its set pressure."
  ],
  "parts": ["line", "orifice", "valve", "regulator", "check", "cooler", "junction"],
  "budget": 320,
  "par": 270,
  "components": [
    { "id": "disp", "type": "supply", "name": "Dispenser", "x": 120, "y": 240, "locked": true, "params": { "p": 6500, "T": 528 } },
    { "id": "car", "type": "tank", "name": "Vehicle tank", "x": 700, "y": 240, "locked": true, "params": { "V": 4.238, "p0": 300, "T0": 528, "mawp": 6340, "heat": "natural" } },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 620, "y": 110, "locked": true, "at": { "c": "car" }, "params": {} },
    { "id": "TC-1", "type": "tc", "name": "TC-1", "x": 780, "y": 110, "locked": true, "at": { "c": "car" }, "params": {} }
  ],
  "pipes": [],
  "objectives": [
    { "type": "reach", "label": "PT-1 (tank) reaches 4800 psia within 180 s", "probe": { "id": "PT-1", "qty": "p" }, "min": 4800, "by": 180 },
    { "type": "limit", "label": "TC-1 (tank) never above 645 °R (85 °C)", "probe": { "id": "TC-1", "qty": "T" }, "max": 645 },
    { "type": "limit", "label": "PT-1 (tank) never above 6340 psia", "probe": { "id": "PT-1", "qty": "p" }, "max": 6340 }
  ],
  "solution": {
    "components": [
      { "id": "r1", "type": "regulator", "x": 300, "y": 240, "params": { "set": 5500, "Cv": 0.06 } },
      { "id": "hx", "type": "cooler", "x": 500, "y": 240, "params": { "Tout": 420, "d": 0.18 } }
    ],
    "pipes": [
      { "id": "p1", "a": { "c": "disp", "p": "out" }, "b": { "c": "r1", "p": "in" }, "params": { "L": 3, "D": 0.18, "t": 0.035, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "r1", "p": "out" }, "b": { "c": "hx", "p": "in" }, "params": { "L": 3, "D": 0.18, "t": 0.035, "eps": 0.00006 } },
      { "id": "p3", "a": { "c": "hx", "p": "out" }, "b": { "c": "car", "p": "w" }, "params": { "L": 3, "D": 0.18, "t": 0.035, "eps": 0.00006 } }
    ]
  }
},
/* 08-code-line.json */
{
  "id": "code-line",
  "title": "Code Line",
  "gas": "n2",
  "duration": 320,
  "codeTag": { "code": "ASME B31.8", "paras": "para. 841.1.1 and 845.4.1" },
  "brief": "A 1950 ft steel line runs from the compressor station to a customer. A housing estate has gone up beside its last 650 ft, so that section is now Location Class 3 under ASME B31.8 and its design pressure has fallen below the station's 1160 psia. Connect the station regulator to the line and set it so the customer still gets at least 2500 scfm and both sections stay within their design pressure, also after the customer shuts its valve at 200 s. The regulator is old and will fail wide open at 240 s. B31.8 para. 845 then needs relief or pressure-limiting devices that keep each section within its allowed buildup: for the Class 3 section, its design pressure plus 10 %. (Manifold has no natural gas yet, so nitrogen stands in.)",
  "concept": "B31.8 gives the design pressure of steel gas pipe as $P=\\frac{2St}{D}\\,F\\,E\\,T$, where $S$ is the specified minimum yield strength, $t$ the wall thickness and $D$ the outside diameter. Here $E$ and $T$ are both 1 (seamless pipe, at or below 250 °F). With $S$ in psi the result is in psig. The design factor $F$ falls as more people live near the line: 0.72 in open country (Class 1 Division 2), 0.50 in suburban Class 3. When the class along a line changes, the operator lowers the operating pressure or replaces that section with heavier pipe. A regulator locks up at its set pressure, so it holds the limit with no flow at all. But a regulator can fail wide open, and a section whose MAOP is now below what the station can deliver must then be protected (para. 854.3): every line that a failed pressure control could overpressure needs a relief valve, or a second (monitor) regulator in series that takes over if one stays wide open (paras. 845.1, 845.2.1 and 845.4.2). During that upset the pressure may build up a little: for pipe at or below 72 % of SMYS, to the lesser of the MAOP plus 10 % and the pressure for a hoop stress of 75 % of SMYS; above 72 %, to the MAOP plus 4 % (para. 845.4.1).",
  "ref": { "label": "B31.8 study notes: location classes and the design formula", "url": "https://arefabdala.github.io/ASME-B31/study/b31-8/" },
  "hints": [
    "Select each line section and read its design pressure. Which one sets the limit now?",
    "Design pressures are gauge (psig), and regulator set points are absolute (psia): add 14.7 psi. The regulator must lock up at or below the weakest section's limit. It droops as flow rises, so set it too low and the customer goes short.",
    "Run it once without protection and put a flow meter on the station regulator to read its failed-open flow. A relief valve set just above the lock-up pressure must pass that flow while fully open (10 % over set) below the allowed buildup. A monitor regulator, or a heavier wall on the Class 3 section, also works. Compare the cost."
  ],
  "parts": ["line", "regulator", "relief", "orifice", "valve", "check", "junction", "vent"],
  "budget": 4200,
  "par": 125,
  "components": [
    { "id": "cs", "type": "supply", "name": "Compressor station", "x": 100, "y": 240, "locked": true, "params": { "p": 1160, "T": 519 } },
    {
      "id": "sreg",
      "type": "regulator",
      "name": "Station regulator",
      "x": 210,
      "y": 240,
      "locked": true,
      "editable": ["set"],
      "params": { "set": 1145, "Cv": 16.3, "failOpenAt": 240 }
    },
    { "id": "hdr", "type": "junction", "name": "Line inlet", "x": 320, "y": 240, "locked": true, "params": {} },
    { "id": "mp", "type": "junction", "name": "Estate boundary", "x": 520, "y": 240, "locked": true, "params": {} },
    { "id": "cust", "type": "valve", "name": "Customer valve", "x": 700, "y": 240, "locked": true, "params": { "Cv": 6, "xT": 0.72, "init": "open", "tAct": 200, "stroke": 2 } },
    { "id": "atm", "type": "vent", "name": "Customer", "x": 840, "y": 240, "locked": true, "params": { "p": 14.696 } },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 320, "y": 130, "locked": true, "at": { "c": "hdr" }, "params": {} },
    { "id": "PT-2", "type": "pt", "name": "PT-2", "x": 520, "y": 130, "locked": true, "at": { "c": "mp" }, "params": {} },
    { "id": "FM-1", "type": "fm", "name": "FM-1", "x": 700, "y": 130, "locked": true, "at": { "c": "cust" }, "params": {} }
  ],
  "pipes": [
    { "id": "feed", "a": { "c": "cs", "p": "out" }, "b": { "c": "sreg", "p": "in" }, "locked": true, "params": { "L": 6.5, "D": 2.067, "t": 0.154, "eps": 0.0018 } },
    {
      "id": "seg1",
      "a": { "c": "hdr", "p": "e" },
      "b": { "c": "mp", "p": "w" },
      "locked": true,
      "existing": true,
      "editable": ["grade", "D", "t"],
      "sizes": "nps4",
      "params": { "L": 1300, "D": 4.26, "eps": 0.0018, "K": 0.5, "grade": "b", "t": 0.12, "F": "0.72" }
    },
    {
      "id": "seg2",
      "a": { "c": "mp", "p": "e" },
      "b": { "c": "cust", "p": "in" },
      "locked": true,
      "existing": true,
      "editable": ["grade", "D", "t"],
      "sizes": "nps4",
      "params": { "L": 650, "D": 4.26, "eps": 0.0018, "K": 0.5, "grade": "b", "t": 0.12, "F": "0.5" }
    },
    { "id": "tail", "a": { "c": "cust", "p": "out" }, "b": { "c": "atm", "p": "in" }, "locked": true, "params": { "L": 3, "D": 2.067, "t": 0.154, "eps": 0.0018 } }
  ],
  "objectives": [
    { "type": "band", "label": "FM-1 (customer valve) at least 2500 scfm from 150 s to 199 s", "probe": { "id": "FM-1", "qty": "mdot" }, "min": 2500, "max": 9000, "from": 150, "to": 199 },
    { "type": "rated", "label": "Pipe from Line inlet to Estate boundary (Class 1) within its design pressure, and its allowed buildup after the regulator fails", "probe": { "id": "seg1" } },
    { "type": "rated", "label": "Pipe from Estate boundary to Customer valve (Class 3) within its design pressure, and its allowed buildup after the regulator fails", "probe": { "id": "seg2" } }
  ],
  "solution": {
    "components": [
      { "id": "rv", "type": "relief", "x": 420, "y": 90, "params": { "set": 940, "orf": "G" } },
      { "id": "v1", "type": "vent", "x": 560, "y": 90, "params": { "p": 14.696 } }
    ],
    "pipes": [
      { "id": "p1", "a": { "c": "sreg", "p": "out" }, "b": { "c": "hdr", "p": "w" }, "params": { "L": 6.5, "D": 2.067, "t": 0.154, "eps": 0.0018 } },
      { "id": "p2", "a": { "c": "hdr", "p": "n" }, "b": { "c": "rv", "p": "in" }, "params": { "L": 3, "D": 3.068, "t": 0.216, "eps": 0.0018 } },
      { "id": "p3", "a": { "c": "rv", "p": "out" }, "b": { "c": "v1", "p": "in" }, "params": { "L": 3, "D": 4.026, "t": 0.237, "eps": 0.0018 } }
    ],
    "edits": { "sreg": { "set": 925 } }
  },
  "altSolution": {
    "components": [],
    "pipes": [
      { "id": "p1", "a": { "c": "sreg", "p": "out" }, "b": { "c": "hdr", "p": "w" }, "params": { "L": 6.5, "D": 2.067, "t": 0.154, "eps": 0.0018 } }
    ],
    "edits": { "seg2": { "D": 4.188, "t": 0.156 } }
  },
  "notes": {
    "altSolution": "The other fix B31.8 allows: relay the Class 3 section with a heavier wall, good for the full station pressure, so a failed regulator cannot overpressure it. It works but costs far more."
  }
},
/* 09-pneumatic-test.json */
{
  "id": "pneumatic-test",
  "title": "Pneumatic Test",
  "gas": "n2",
  "duration": 900,
  "codeTag": { "code": "ASME B31.3", "paras": "para. 345.2.2(a), 345.5.2 and 345.5.4" },
  "brief": "A new process spool, designed for 150 psig under ASME B31.3, has to be leak tested with nitrogen. Bring it into the pneumatic test window, 165 to 199.5 psig (179.7 to 214.2 psia), and hold it there for the 10 minutes B31.3 asks for before the leak examination, from 120 s to 720 s. The test regulator has a worn seat and will fail wide open at 780 s: make sure the spool never goes above 199.5 psig (214.2 psia), and that the relief device on it is set no higher than B31.3 allows for the pressure you test at.",
  "concept": "B31.3 lets a system be leak tested with gas instead of water, at no less than 1.1 times its design pressure and no more than 1.33 times, with extra precautions: the test pressure is held for at least 10 minutes before the joints are examined (para. 345.2.2(a)), and a pressure relief device protects the system, set no higher than the test pressure plus the lesser of 50 psi and 10 % of it (para. 345.5.2). Those precautions matter because a gas test stores far more energy than a water test: gas is compressible, so the spool holds a charge that a rupture would release at once. Watch your units too. Design and test pressures are gauge (psig), the regulator is set in psia, and a burst disc ruptures on the pressure difference across it, which here is the gauge pressure in the spool.",
  "ref": { "label": "B31.3 study notes: fluid service and leak tests", "url": "https://arefabdala.github.io/ASME-B31/study/b31-3-b31-12/" },
  "test": { "c": "spool", "code": "B31.3", "design": 150, "lo": 1.1, "hi": 1.33, "from": 120, "to": 720 },
  "hints": [
    "Convert first: add 14.7 psi, so 165 to 199.5 psig is 179.7 to 214.2 psia. Where should the regulator lock up?",
    "When the regulator fails open, the spool climbs fast. A burst disc to atmosphere has to rupture above the hold pressure but below the 1.33 limit, and B31.3 also caps it at the test pressure plus the lesser of 50 psi and 10 %: about 17 psi above a 170 psig test. Discs come in stock ratings, so pick the rating first and set the regulator to suit it.",
    "Once it ruptures, the disc must pass more than the failed regulator delivers. Read that flow from a run without protection. The pipes to and from the disc count too: a thin vent line chokes it."
  ],
  "parts": ["line", "burst", "relief", "valve", "orifice", "check", "junction", "vent"],
  "budget": 120,
  "par": 45,
  "components": [
    { "id": "cart", "type": "supply", "name": "N₂ test cart", "x": 100, "y": 240, "locked": true, "params": { "p": 3000, "T": 528 } },
    {
      "id": "reg",
      "type": "regulator",
      "name": "Test regulator",
      "x": 280,
      "y": 240,
      "locked": true,
      "editable": ["set"],
      "params": { "set": 115, "Cv": 0.2, "failOpenAt": 780 }
    },
    { "id": "spool", "type": "tank", "name": "Spool under test", "x": 520, "y": 240, "locked": true, "params": { "V": 14.13, "p0": 14.696, "T0": 528, "mawp": 214.2, "heat": "natural" } },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 660, "y": 150, "locked": true, "at": { "c": "spool" }, "params": {} }
  ],
  "pipes": [
    { "id": "t1", "a": { "c": "cart", "p": "out" }, "b": { "c": "reg", "p": "in" }, "locked": true, "params": { "L": 6.5, "D": 0.18, "t": 0.035, "eps": 0.00006 } },
    { "id": "t2", "a": { "c": "reg", "p": "out" }, "b": { "c": "spool", "p": "w" }, "locked": true, "params": { "L": 10, "D": 0.402, "t": 0.049, "eps": 0.00006 } }
  ],
  "objectives": [
    { "type": "reach", "label": "PT-1 (spool) reaches 179.7 psia (165 psig, 1.1 × design) within 120 s", "probe": { "id": "PT-1", "qty": "p" }, "min": 179.7, "by": 120 },
    {
      "type": "band",
      "label": "PT-1 (spool) held at 179.7 to 214.2 psia (165 to 199.5 psig) from 120 s to 720 s (10 min)",
      "probe": { "id": "PT-1", "qty": "p" },
      "min": 179.7,
      "max": 214.2,
      "from": 120,
      "to": 720
    },
    { "type": "limit", "label": "PT-1 (spool) never above 214.2 psia (199.5 psig, 1.33 × design)", "probe": { "id": "PT-1", "qty": "p" }, "max": 214.2 }
  ],
  "solution": {
    "components": [
      { "id": "bd", "type": "burst", "x": 520, "y": 80, "params": { "dp": 175, "d": 1 } },
      { "id": "v1", "type": "vent", "x": 680, "y": 80, "params": { "p": 14.696 } }
    ],
    "pipes": [
      { "id": "p1", "a": { "c": "spool", "p": "n" }, "b": { "c": "bd", "p": "in" }, "params": { "L": 1.5, "D": 0.834, "t": 0.083, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "bd", "p": "out" }, "b": { "c": "v1", "p": "in" }, "params": { "L": 1.5, "D": 0.834, "t": 0.083, "eps": 0.00006 } }
    ],
    "edits": { "reg": { "set": 185 } }
  },
  "notes": {
    "test": "B31.3 para. 345.5.4 pneumatic leak test of the spool: 1.1 to 1.33 x its 150 psig design pressure, checked every step by the network (never above; not below during the hold). The hold is 600 s, the 10 minutes of para. 345.2.2(a). When it ends, every relief device on the spool is checked against para. 345.5.2 for the pressure actually held."
  }
},
/* 10-purge-cart.json */
{
  "id": "purge-cart",
  "title": "Purge Cart",
  "gas": "n2",
  "duration": 900,
  "brief": "An electronics enclosure on the pad must be purged with 45 ± 4 scfm of nitrogen for 15 minutes, while its vent valve holds it at 15 psig (29.7 psia). The nitrogen comes from a rack of K bottles at 2265 psig (2279.7 psia) through a sonic nozzle, which must stay choked the whole time so the purge flow never follows the enclosure pressure. Fit a regulator, pick a stock nozzle size, and decide how many bottles to bring: each one costs money.",
  "concept": "A choked (sonic) nozzle passes a mass flow set only by its upstream pressure and temperature, so a regulator ahead of it turns a falling bottle pressure into a constant flow. One K bottle at 2265 psig and 70 °F holds about 235 scf of nitrogen, from $m=\\rho(p,T)\\,V$ with the real-gas density. You cannot use all of it. The nozzle stays choked only while its inlet is above $p_{back}/r^*$, about 1.9 times the enclosure pressure. The regulator holds its outlet only while the rack can still push the flow through it wide open. Below the higher of those two pressures the gas is stranded. A lower set point strands less gas but leaves less margin on the choke. The rack also cools as it blows down, and cold gas is denser, so more stays behind.",
  "hints": [
    "Work out the gas the purge needs: scfm times minutes. Then select the rack to read its starting scf. Is the total enough? Is the usable part enough?",
    "Select the nozzle during a run: its pressure ratio must stay below the critical ratio, about 0.53 for nitrogen. The enclosure plus the purge line set its outlet pressure. The flow scales with the nozzle area and with the regulator set pressure, so fine-tune a stock nozzle with the regulator.",
    "After a run the rack shows when the regulator went wide open and when the nozzle unchoked, and at what rack pressure. That pressure, at the rack's cold end temperature, is what you strand in the bottles."
  ],
  "parts": ["line", "regulator", "orifice", "valve", "check", "junction"],
  "budget": 280,
  "par": 250,
  "components": [
    {
      "id": "rack",
      "type": "rack",
      "name": "N₂ K-bottle rack",
      "x": 120,
      "y": 240,
      "locked": true,
      "paid": true,
      "editable": ["n"],
      "params": { "n": 2, "Vw": 1.55, "p0": 2279.7, "T0": 529.67, "heat": "natural" }
    },
    { "id": "noz", "type": "orifice", "name": "Sonic nozzle", "x": 500, "y": 240, "locked": true, "editable": ["d"], "params": { "d": 0.125, "mfg": "nozzle" } },
    { "id": "enc", "type": "vent", "name": "Enclosure (15 psig)", "x": 800, "y": 240, "locked": true, "params": { "p": 29.7 } },
    { "id": "FM-1", "type": "fm", "name": "FM-1", "x": 500, "y": 110, "locked": true, "at": { "c": "noz" }, "params": {} },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 400, "y": 110, "locked": true, "at": { "c": "noz", "p": "in" }, "params": {} }
  ],
  "pipes": [
    { "id": "purge", "a": { "c": "noz", "p": "out" }, "b": { "c": "enc", "p": "in" }, "locked": true, "params": { "L": 33, "D": 0.62, "t": 0.065, "eps": 0.00006 } }
  ],
  "objectives": [
    { "type": "band", "label": "FM-1 (purge flow) 41 to 49 scfm from 10 s to 900 s", "probe": { "id": "FM-1", "qty": "mdot" }, "min": 41, "max": 49, "from": 10, "to": 900 },
    { "type": "choked", "label": "Sonic nozzle stays choked from 10 s to 900 s", "probe": { "id": "noz" }, "from": 10, "to": 900 }
  ],
  "solution": {
    "components": [
      { "id": "r1", "type": "regulator", "x": 310, "y": 240, "params": { "set": 120, "Cv": 0.5 } }
    ],
    "pipes": [
      { "id": "p1", "a": { "c": "rack", "p": "out" }, "b": { "c": "r1", "p": "in" }, "params": { "L": 6.5, "D": 0.18, "t": 0.035, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "r1", "p": "out" }, "b": { "c": "noz", "p": "in" }, "params": { "L": 3, "D": 0.402, "t": 0.049, "eps": 0.00006 } }
    ],
    "edits": { "rack": { "n": 4 }, "noz": { "d": 0.15625 } }
  },
  "notes": {
    "cd": "The sonic nozzle is an ISO 9300 critical-flow nozzle (construction 'nozzle', Cd 0.98), so the bore that passes 45 scfm is smaller than a sharp-edged plate (Cd 0.62) would need."
  }
},
/* 11-strength-test.json */
{
  "id": "strength-test",
  "title": "Strength Test",
  "gas": "air",
  "duration": 9300,
  "codeTag": { "code": "ASME B31.8", "paras": "Table 841.3.2-1 and para. 841.3.2(d)" },
  "brief": "A new section of gas pipeline, 2000 ft of 6.625 in API 5L X42 line pipe with a 0.156 in wall in a Class 2 location, has to pass its ASME B31.8 strength test before it can run at 1100 psig. Test it with air from the 2400 psia trailer. The far end must reach at least $1.25\\times1100=1375\\ \\mathrm{psig}$ (1389.7 psia) within 30 minutes, then hold 1375 to 1483.5 psig (1389.7 to 1498.2 psia) for 2 hours, from 1800 s to 9000 s. Never go above 1.25 × the pipe's 1187 psig design pressure. A run covers 2 h 35 min of test time, so the speed starts at Max.",
  "concept": "B31.8 proves a new steel pipeline with a strength test before it goes into service: at least 2 hours at the test pressure, after temperatures have settled (para. 841.3.2(d)). Table 841.3.2-1 sets the test by location class. Water is the recommended medium and the only one allowed in Class 3 and 4; in Class 1 Division 2 and Class 2, air may be used. The minimum is 1.25 times the maximum operating pressure. With air the maximum is 1.25 times the design pressure, which in Class 2 ($F=0.6$) is a hoop stress of 75 % of SMYS, the Table 841.3.3-1 limit for an air test there. The test sets the line's MAOP: the lesser of the test pressure ÷ 1.25 and the design pressure. Hold the test lower and the line may never run at the pressure it was built for. Air stores far more energy than water at the same pressure, which is why the code caps it. The section here trades heat with its steel wall: gas warmed by the fill cools back toward 528 °R, its pressure sags, and the regulator tops it up. That is why the code starts the clock once temperatures have settled.",
  "ref": { "label": "B31.8 study notes: design, testing and MAOP", "url": "https://arefabdala.github.io/ASME-B31/study/b31-8/" },
  "test": { "c": "sec", "code": "B31.8", "mop": 1100, "lo": 1.25, "hi": 1.25, "from": 1800, "to": 9000 },
  "hints": [
    "The window is in gauge pressure: at least $1.25\\times1100=1375\\ \\mathrm{psig}$, at most $1.25\\times1186.8=1483.5\\ \\mathrm{psig}$. The regulator is set in psia, so add 14.7.",
    "A regulator locks up at its set pressure once the line is full, so set it inside the window. While the line is still filling, its outlet droops below set.",
    "The section holds about 435 ft³. The regulator's Cv sets how fast it fills: too small and the far end is still below 1375 psig when the hold starts at 1800 s."
  ],
  "parts": ["regulator", "valve", "orifice", "check", "junction", "relief", "burst", "vent"],
  "budget": 300,
  "par": 215,
  "components": [
    { "id": "tr", "type": "supply", "name": "Air trailer", "x": 100, "y": 240, "locked": true, "params": { "p": 2400, "T": 528 } },
    {
      "id": "sec",
      "type": "line",
      "name": "New section (Class 2)",
      "x": 560,
      "y": 240,
      "locked": true,
      "params": { "L": 2000, "D": 6.313, "eps": 0.0018, "K": 0.5, "grade": "x42", "t": 0.156, "F": "0.6", "heat": "wall" }
    },
    { "id": "PT-1", "type": "pt", "name": "PT-1", "x": 700, "y": 150, "locked": true, "at": { "c": "sec", "p": "out" }, "params": {} }
  ],
  "pipes": [],
  "objectives": [
    { "type": "reach", "label": "PT-1 (far end) reaches 1389.7 psia (1375 psig, 1.25 × MOP) within 1800 s", "probe": { "id": "PT-1", "qty": "p" }, "min": 1389.7, "by": 1800 },
    {
      "type": "band",
      "label": "PT-1 (far end) held at 1389.7 to 1498.2 psia (1375 to 1483.5 psig) from 1800 s to 9000 s (2 h)",
      "probe": { "id": "PT-1", "qty": "p" },
      "min": 1389.7,
      "max": 1498.2,
      "from": 1800,
      "to": 9000
    }
  ],
  "solution": {
    "components": [
      { "id": "reg", "type": "regulator", "x": 300, "y": 240, "params": { "set": 1450, "Cv": 1 } }
    ],
    "pipes": [
      { "id": "p1", "a": { "c": "tr", "p": "out" }, "b": { "c": "reg", "p": "in" }, "params": { "L": 10, "D": 0.834, "t": 0.083, "eps": 0.00006 } },
      { "id": "p2", "a": { "c": "reg", "p": "out" }, "b": { "c": "sec", "p": "in" }, "params": { "L": 10, "D": 0.834, "t": 0.083, "eps": 0.00006 } }
    ]
  },
  "notes": {
    "test": "B31.8 strength test of the new section (Table 841.3.2-1, Class 2 with air): at least 1.25 x MOP (1100 psig) through the 2 h hold of para. 841.3.2(d), and never above 1.25 x its design pressure, which the network takes from the section's rating."
  }
}
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  else root.GSMissionData = DATA;
})(this);
