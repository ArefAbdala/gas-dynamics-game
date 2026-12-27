/*
 * Component catalog: parameters (in display units), ports, symbol sizes and costs.
 * Shared by the network builder, the editor and the missions.
 *
 * Parameter units are what the player sees: psia (psi for a difference), deg R, in, ft, ft3, s, scfm.
 * Diameters and wall thicknesses are in inches; valves and regulators are sized by Cv; a relief
 * valve by its rated capacity in scfm of air at 10 % overpressure.
 */
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var U = isNode ? require('./units.js') : root.GSUnits;
  var Flow = isNode ? require('./flow.js') : root.GSFlow;
  var Gas = isNode ? require('./gas.js') : root.GSGas;
  var B31 = isNode ? require('./b31-data.js') : root.GSB31;   // the B31 numbers, shared with the study guide
  var Stock = isNode ? require('./stock.js') : root.GSStock;  // off-the-shelf sizes
  var MM = 25.4, FT3_L = 28.316846592; // mm per inch, L per ft3
  // Orifice construction: the discharge coefficient comes from how the hole is made, never typed in.
  // One constant C_d per construction (sources in reference.js). cost is the part price.
  var ORIFICE_TYPES = {
    sharp:   { label: 'Sharp-edged thin plate',          Cd: 0.62, cost: 10 },
    drilled: { label: 'Drilled hole (short bore)',       Cd: 0.80, cost: 12 },
    rounded: { label: 'Rounded or chamfered inlet',      Cd: 0.90, cost: 20 },
    nozzle:  { label: 'Critical-flow nozzle (ISO 9300)', Cd: 0.98, cost: 40 }
  };
  var ORIFICE_OPTIONS = Object.keys(ORIFICE_TYPES).map(function (k) {
    return [k, ORIFICE_TYPES[k].label + ' (Cd ' + ORIFICE_TYPES[k].Cd.toFixed(2) + ')'];
  });
  function orificeCd(P) { return (ORIFICE_TYPES[P && P.mfg] || ORIFICE_TYPES.sharp).Cd; }
  // A regulator's x_T and droop are not inputs: its capacity follows from Cv and the inlet pressure.
  // Assumptions: x_T as for a globe-type seat, and 5 % of set pressure droop at full open.
  var REG_XT = 0.72, REG_DROOP = 0.05;
  // A regulator's flow capacity is not an input: it follows from Cv. Reported as the flow it
  // passes wide open with the inlet at 2 x set (psia, 519.67 degR) and the outlet at set less the
  // droop. The 2 x set inlet is an assumption: a data sheet gives the inlet its flow is read at.
  var REG_RATING_INLET = 2;
  function regulatorCapacity(Cv, set, gasId) {
    gasId = gasId || 'air';
    var g = Gas.gas(gasId), K = 519.67 / 1.8, p1 = REG_RATING_INLET * set * U.PSI, p2 = set * (1 - REG_DROOP) * U.PSI;
    var rho = g.density(p1, K), st = { zrt: p1 / rho, kappa: Flow.kappaEff(g, p1, K), mu: 0 };
    return U.kgsToScfm(Cv * Flow.cvFlow(p1, p2, st, st, REG_XT), gasId);
  }
  var XT_DEF = 0.72; // IEC 60534-2-1 Table 2: globe, single port, contoured plug, flow-to-open
  // Bore (mm) of a C_d 0.8 port with the same choked flow as Cv at x_T 0.72: what costs scale with.
  function cvBoreMm(Cv) { return Math.sqrt(4 * Flow.cvToArea(Cv, XT_DEF) / (0.8 * Math.PI)) * 1000; }

  // Relief valve capacity. Relief valves are rated by capacity in scfm of air at 10 %
  // overpressure (ASME Section VIII; maker's catalogs state it for air). The game turns that
  // rating into the effective flow area C_dA (m^2) that passes exactly that air flow, choked,
  // from 1.1 x set at 60 F with the game's own real-gas air, and uses that area for every gas.
  var reliefFluxCache = {};
  function reliefCdA(qr, set) {
    var p1 = 1.1 * set * U.PSI, f = reliefFluxCache[p1];
    if (f === undefined) {
      var g = Gas.gas('air'), K = 519.67 / 1.8, rho = g.density(p1, K);
      var st = { zrt: p1 / rho, kappa: Flow.kappaEff(g, p1, K), mu: 0 };
      f = reliefFluxCache[p1] = Flow.orificeFlux(p1, 0.2 * p1, st, st); // choked: any outlet below r* p1
    }
    return U.scfmToKgs(qr, 'air') / f;
  }
  function reliefCapacity(CdA, set) { return CdA / reliefCdA(1, set); } // scfm of air for an area C_dA (m^2)
  // Relief valves are picked by API 526 orifice letter. The rated air capacity at a set pressure
  // follows from the letter: 0.9 (the ASME derating) x 0.975 (API 520's effective K_d for gas) x
  // the API 526 effective area. 'rated' (free build only) takes a typed capacity qr instead.
  var RELIEF_K = 0.9 * 0.975;
  function reliefQr(P) {
    var A = Stock.RELIEF[P.orf];
    return A ? reliefCapacity(RELIEF_K * A * 0.0254 * 0.0254, P.set) : P.qr;
  }
  function reliefBoreMm(qr, set) { return Math.sqrt(4 * reliefCdA(qr, set) / (0.8 * Math.PI)) * 1000; }

  var RELIEF_OPTIONS = Object.keys(Stock.RELIEF).map(function (k) { return [k, k + ' (' + Stock.RELIEF[k].toFixed(3) + ' in²)']; })
    .concat([['rated', 'Custom: by rated capacity']]);

  // Port positions are in local symbol coordinates (before rotation), symbol centred at 0,0.
  var CATALOG = {
    supply: {
      label: 'Supply', group: 'Boundaries', desc: 'Large gas reservoir held at a fixed pressure and temperature (a header or a bank of bottles).',
      w: 60, h: 60, ports: { out: [30, 0] }, node: 'boundary',
      params: [
        { key: 'p', label: 'Pressure', unit: 'psia', min: 15, max: 13000, step: 1, def: 300 },
        { key: 'T', label: 'Temperature', unit: '°R', min: 380, max: 760, step: 1, def: 528 }
      ],
      cost: function () { return 50; }
    },
    vent: {
      label: 'Vent', group: 'Boundaries', desc: 'Discharge to a fixed back pressure, usually the atmosphere.',
      w: 50, h: 50, ports: { in: [-25, 0] }, node: 'boundary',
      params: [
        { key: 'p', label: 'Back pressure', unit: 'psia', min: 0.7, max: 4400, step: 0.001, def: 14.696 }
      ],
      cost: function () { return 5; }
    },
    rack: {
      label: 'K-bottle rack', group: 'Boundaries', desc: 'A rack of standard K (size 200) gas cylinders manifolded to one outlet. A finite supply: its pressure and temperature fall as it blows down, and the inspector shows how many scf are left and how many are still usable.',
      w: 80, h: 80, ports: { out: [40, 0] }, node: 'volume',
      params: [
        { key: 'n', label: 'Number of bottles', unit: '', min: 1, max: 48, step: 1, def: 6 },
        { key: 'Vw', label: 'Water volume per bottle', unit: 'ft³', min: 0.05, max: 20, step: 0.01, def: 1.55 },
        { key: 'p0', label: 'Fill pressure', unit: 'psia', min: 15, max: 13000, step: 0.1, def: 2279.7 },
        { key: 'T0', label: 'Fill temperature', unit: '°R', min: 380, max: 760, step: 0.01, def: 529.67 },
        { key: 'heat', label: 'Wall heat transfer', type: 'select', options: [['adiabatic', 'None (adiabatic)'], ['natural', 'Natural convection']], def: 'natural' }
      ],
      cost: function (p) { return Math.round(20 + 25 * p.n); }
    },
    tank: {
      label: 'Tank', group: 'Volumes', desc: 'Pressure vessel. Its gas mass, energy, pressure and temperature evolve as it fills or blows down.',
      w: 60, h: 90, ports: { w: [-30, 0], e: [30, 0], n: [0, -45], s: [0, 45] }, node: 'volume',
      params: [
        { key: 'V', label: 'Volume', unit: 'ft³', min: 0.004, max: 700, step: 0.001, def: 1.55 },
        { key: 'p0', label: 'Initial pressure', unit: 'psia', min: 0.7, max: 13000, step: 0.001, def: 14.696 },
        { key: 'T0', label: 'Initial temperature', unit: '°R', min: 380, max: 760, step: 1, def: 528 },
        { key: 'mawp', label: 'Max. allowable pressure', unit: 'psia', min: 15, max: 14500, step: 1, def: 3600 },
        { key: 'heat', label: 'Wall heat transfer', type: 'select', options: [['adiabatic', 'None (adiabatic)'], ['natural', 'Natural convection']], def: 'natural' }
      ],
      cost: function (p) { return Math.round(20 + 0.004 * p.V * FT3_L * p.mawp * U.PSI / 1e5); }
    },
    junction: {
      label: 'Tee', group: 'Volumes', desc: 'Joins up to four lines at one pressure.',
      w: 40, h: 40, ports: { w: [-20, 0], e: [20, 0], n: [0, -20], s: [0, 20] }, node: 'volume', params: [],
      cost: function () { return 5; }
    },
    line: {
      label: 'Pipe', group: 'Lines', desc: 'A run of pipe you place on its own. Connect either end to other parts; an end left unconnected is capped (a dead leg).',
      w: 120, h: 24, ports: { in: [-60, 0], out: [60, 0] }, node: 'device',
      params: null, // uses the pipe parameters (set below)
      cost: function (p) { return pipeCost(p); }
    },
    orifice: {
      label: 'Orifice', group: 'Restrictions', desc: 'Fixed sharp-edged restriction. Chokes when the pressure ratio across it is large enough.',
      w: 50, h: 40, ports: { in: [-25, 0], out: [25, 0] }, node: 'device',
      params: [
        { key: 'd', label: 'Bore diameter', unit: 'in', min: 0.004, max: 4, step: 0.0001, def: 0.078125 },
        { key: 'mfg', label: 'Construction', type: 'select', options: ORIFICE_OPTIONS, def: 'sharp' }
      ],
      cost: function (p) { return (ORIFICE_TYPES[p.mfg] || ORIFICE_TYPES.sharp).cost; }
    },
    valve: {
      label: 'Valve', group: 'Valves', desc: 'Actuated on/off valve. It can open or close at a set time with a finite stroke.',
      w: 50, h: 44, ports: { in: [-25, 0], out: [25, 0] }, node: 'device',
      params: [
        { key: 'Cv', label: 'Flow coefficient $C_v$', unit: '', min: 0.001, max: 400, step: 0.001, def: 0.6 },
        { key: 'xT', label: 'Pressure drop ratio factor $x_T$', unit: '', min: 0.1, max: 0.9, step: 0.01, def: XT_DEF },
        { key: 'init', label: 'Initially', type: 'select', options: [['open', 'Open'], ['closed', 'Closed']], def: 'closed' },
        { key: 'tAct', label: 'Actuate at', unit: 's', min: 0, max: 3600, step: 0.1, def: 1 },
        { key: 'stroke', label: 'Stroke time', unit: 's', min: 0.01, max: 60, step: 0.01, def: 0.2 }
      ],
      cost: function (p) { return Math.round(30 + 1.5 * cvBoreMm(p.Cv)); }
    },
    check: {
      label: 'Check valve', group: 'Valves', desc: 'Lets gas pass only in the arrow direction, once the cracking pressure is exceeded.',
      w: 50, h: 40, ports: { in: [-25, 0], out: [25, 0] }, node: 'device',
      params: [
        { key: 'd', label: 'Port diameter', unit: 'in', min: 0.02, max: 4, step: 0.001, def: 0.181 },
        { key: 'crack', label: 'Cracking pressure', unit: 'psi', min: 0.1, max: 300, step: 0.1, def: 5 }
      ],
      cost: function (p) { return Math.round(20 + p.d * MM); }
    },
    regulator: {
      label: 'Regulator', group: 'Valves', desc: 'Pressure-reducing regulator. Throttles to hold its outlet at the set pressure; outlet pressure droops as flow rises.',
      w: 56, h: 56, ports: { in: [-28, 0], out: [28, 0] }, node: 'device',
      params: [
        { key: 'set', label: 'Set pressure', unit: 'psia', min: 17, max: 5800, step: 1, def: 150 },
        { key: 'Cv', label: 'Flow coefficient $C_v$ (full open)', unit: '', min: 0.001, max: 100, step: 0.001, def: 0.5 },
      ],
      cost: function (p) { return Math.round(90 + 5 * cvBoreMm(p.Cv)); }
    },
    relief: {
      label: 'Relief valve', group: 'Safety', desc: 'Opens when its inlet passes the set pressure and is fully open at 10 % overpressure.',
      w: 50, h: 50, ports: { in: [-25, 0], out: [25, 0] }, node: 'device',
      params: [
        { key: 'set', label: 'Set pressure', unit: 'psia', min: 16, max: 13000, step: 1, def: 175 },
        { key: 'orf', label: 'Orifice (API 526 letter)', type: 'select', options: RELIEF_OPTIONS, def: 'D' },
        { key: 'qr', label: 'Rated capacity (air, 10 % over set)', unit: 'scfm', min: 1, max: 50000, step: 1, def: 150, custom: true }
      ],
      cost: function (p) { return Math.round(40 + 2 * reliefBoreMm(reliefQr(p), p.set)); }
    },
    cooler: {
      label: 'Heat exchanger', group: 'Thermal', desc: 'Brings the gas passing through it to a set outlet temperature (a precooler or heater).',
      w: 56, h: 44, ports: { in: [-28, 0], out: [28, 0] }, node: 'device',
      params: [
        { key: 'Tout', label: 'Outlet temperature', unit: '°R', min: 380, max: 760, step: 1, def: 450 },
        { key: 'd', label: 'Tube connection', unit: 'in', min: 0.04, max: 4, step: 0.001, def: 0.402 }
      ],
      cost: function () { return 160; }
    },
    burst: {
      label: 'Burst disc', group: 'Safety', desc: 'Ruptures once, permanently, when the pressure difference across it reaches the burst rating.',
      w: 44, h: 44, ports: { in: [-22, 0], out: [22, 0] }, node: 'device',
      params: [
        { key: 'dp', label: 'Burst pressure (differential)', unit: 'psi', min: 7, max: 13000, step: 1, def: 200 },
        { key: 'd', label: 'Bore diameter', unit: 'in', min: 0.04, max: 4, step: 0.01, def: 0.5 }
      ],
      cost: function (p) { return Math.round(15 + 0.5 * p.d * MM); }
    },
    // Instruments read the system without touching the flow. Each one is attached
    // (comp.at) to a part {c}, a device port {c, p} or a pipe {pipe}.
    pt: {
      label: 'Pressure transducer', short: 'PT', group: 'Instruments', qty: 'p', unit: 'psia',
      desc: 'Reads absolute pressure (psia) where it is attached: a tank or tee, a device inlet or outlet, or the middle of a pipe.',
      w: 34, h: 34, ports: {}, node: 'sensor', params: [], cost: function () { return 0; }
    },
    tc: {
      label: 'Thermocouple', short: 'TC', group: 'Instruments', qty: 'T', unit: '°R',
      desc: 'Reads gas temperature (°R) where it is attached. On a pipe it reads the gas entering the pipe.',
      w: 34, h: 34, ports: {}, node: 'sensor', params: [], cost: function () { return 0; }
    },
    fm: {
      label: 'Flow meter', short: 'FM', group: 'Instruments', qty: 'mdot', unit: 'scfm',
      desc: 'Reads gas flow in scfm (mass flow at 14.696 psia, 60 °F) through a pipe or a device, out of a supply, into a vent, or the net flow into a tank.',
      w: 34, h: 34, ports: {}, node: 'sensor', params: [], cost: function () { return 0; }
    }
  };
  var INSTRUMENTS = ['pt', 'tc', 'fm'];
  function isSensor(type) { return !!CATALOG[type] && CATALOG[type].node === 'sensor'; }
  // Can an instrument of `type` be attached to target `at` in `design`?
  function canAttach(type, at, design) {
    if (!at) return false;
    if (at.pipe) return design.pipes.some(function (p) { return p.id === at.pipe; });
    var c = null;
    design.components.forEach(function (x) { if (x.id === at.c) c = x; });
    if (!c || isSensor(c.type)) return false;
    var def = CATALOG[c.type];
    if (at.p && def.node !== 'device') return false;
    if (at.p && !def.ports[at.p]) return false;
    if (type === 'fm') return c.type !== 'junction' && !at.p;
    return true;
  }

  // Line pipe grades for the B31 pressure rating: specified minimum yield strength,
  // the API 5L / ISO 3183 US-customary values in psi (B31.line_pipe_smys_psi). 'none'
  // leaves the pipe unrated.
  var SMYS = B31.line_pipe_smys_psi;
  function grade(key, name) { return { label: 'API 5L ' + name + ' (SMYS ' + SMYS[key].toLocaleString('en-US') + ' psi)', smys: SMYS[key] }; }
  var GRADES = {
    none: { label: 'Unrated', smys: 0 },
    b: grade('B', 'Grade B'),
    x42: grade('X42', 'X42'),
    x52: grade('X52', 'X52'),
    x60: grade('X60', 'X60'),
    x70: grade('X70', 'X70')
  };
  // B31.8 design factor by location class (Table 841.1.6-1).
  var F = B31.b31_8.design_factor_F.values;
  function fOpt(k, name) { return [String(F[k]), name + ' (F ' + F[k].toFixed(2) + ')']; }
  var DESIGN_FACTORS = [fOpt('1-1', 'Class 1 Div. 1'), fOpt('1-2', 'Class 1 Div. 2'),
    fOpt('2', 'Class 2'), fOpt('3', 'Class 3'), fOpt('4', 'Class 4')];

  var PIPE_PARAMS = [
    { key: 'L', label: 'Length', unit: 'ft', min: 0.2, max: 6500, step: 0.1, def: 3 },
    { key: 'D', label: 'Inner diameter', unit: 'in', min: 0.02, max: 12, step: 0.001, def: 0.305 },
    { key: 'eps', label: 'Wall roughness', unit: 'in', min: 0, max: 0.02, step: 0.00001, def: 0.00006 },
    { key: 'K', label: 'Fittings loss $K$', unit: '', min: 0, max: 50, step: 0.1, def: 0.5 },
    { key: 'grade', label: 'Material', type: 'select', options: Object.keys(GRADES).map(function (k) { return [k, GRADES[k].label]; }), def: 'none' },
    { key: 't', label: 'Wall thickness', unit: 'in', min: 0.02, max: 1.6, step: 0.001, def: 0.035, rated: true },
    { key: 'F', label: 'Location class', type: 'select', options: DESIGN_FACTORS, def: '0.72', rated: true }
  ];

  // Standard K (size 200) cylinder, Airgas specialty gas cylinder chart: DOT 3AA2265,
  // 9 in x 51 in nominal (outside, without valve and cap), 1.55 ft3 (43.9 L) internal volume.
  var K_BOTTLE = { OD_IN: 9, H_IN: 51, V_FT3: 1.55, SERVICE_PSIG: 2265 };
  // Outside wall area of one bottle (m^2): side plus both ends, as a plain cylinder.
  function bottleArea() {
    var D = K_BOTTLE.OD_IN * U.IN, H = K_BOTTLE.H_IN * U.IN;
    return Math.PI * D * H + 2 * Math.PI / 4 * D * D;
  }

  function isRated(p) { return !!p.grade && p.grade !== 'none' && !!GRADES[p.grade]; }

  // B31.8 Table 841.1.8-1, temperature derating factor T for steel pipe by design
  // temperature: 1.000 at 250 degF and below, then 0.967 at 300, 0.933 at 350, 0.900 at
  // 400 and 0.867 at 450 degF, interpolated in between. The table stops at 450 degF, so a
  // hotter design temperature returns null (outside the table).
  var TT = B31.b31_8.temperature_factor_T;
  var T_TABLE = TT.degF.map(function (d, i) { return [d, TT.T[i]]; });
  function tempFactor(degF) {
    if (degF <= T_TABLE[0][0]) return T_TABLE[0][1];
    if (degF > T_TABLE[T_TABLE.length - 1][0] + 1e-9) return null;
    for (var i = 1; i < T_TABLE.length; i++) {
      if (degF <= T_TABLE[i][0] + 1e-9) {
        var a = T_TABLE[i - 1], b = T_TABLE[i];
        return a[1] + (b[1] - a[1]) * (degF - a[0]) / (b[0] - a[0]);
      }
    }
    return null;
  }

  // B31.8 steel pipe design pressure P = (2 S t / D) F E T (para. 841.1.1), in psig, with
  // D the outside diameter (inner diameter + 2 t), both in inches. E = 1 (seamless); T is
  // the temperature derating factor (default 1, at or below 250 degF; a run derates a pipe
  // fed by hotter gas with tempFactor). Returns null for an unrated pipe.
  function designPressure(p, T) {
    if (!isRated(p)) return null;
    var S = GRADES[p.grade].smys, OD = p.D + 2 * p.t;
    return 2 * S * p.t / OD * parseFloat(p.F) * (T === undefined ? 1 : T);
  }

  // B31.8 para. 845.4.1(a): how far the relief or pressure-limiting devices may let a rated
  // pipe rise once pressure control has failed, in psig. Its hoop stress at the design
  // pressure is F x T x SMYS (E = 1). Over 72 % SMYS: MAOP + 4 %. At or below: the lesser
  // of MAOP + 10 % and the pressure that makes a hoop stress of 75 % SMYS. The MAOP is
  // taken as the design pressure (para. 845.2.2(a)). Null for an unrated pipe.
  function allowedBuildup(p, T) {
    T = T === undefined ? 1 : T;
    var Pd = designPressure(p, T);
    if (Pd === null) return null;
    var hoop = parseFloat(p.F) * T;
    var BU = B31.b31_8.overpressure_buildup;
    if (hoop > 0.72) return BU.above_72pct_smys_x_maop * Pd;
    return Math.min(BU.at_or_below_72pct_smys_x_maop * Pd, Pd * BU.at_or_below_72pct_hoop_pct_smys / 100 / hoop);
  }

  // Unrated pipe: a generic cost. Rated steel pipe adds its steel mass (kg/m), so a
  // heavier wall costs more. Sizes are converted to mm, the scale the costs were set in.
  function pipeCost(p) {
    var D = p.D * MM, t = p.t * MM;
    var perM = 0.4 + 0.08 * D;
    if (isRated(p)) perM += 7850 * Math.PI * t * (D + t) * 1e-6;
    return Math.round(2 + p.L * U.FT * perM); // L in ft; costs were set per metre
  }
  CATALOG.line.params = PIPE_PARAMS.map(function (q) { return Object.assign({}, q, q.key === 'L' ? { def: 16 } : {}); });
  // A line can also trade heat with its steel wall, held at ambient: a long line has a large
  // wall area and far more heat capacity in its steel than in its gas, so a slow fill or a
  // long hold settles back to the ground temperature. Off by default, as before.
  CATALOG.line.params.push({ key: 'heat', label: 'Wall heat transfer', type: 'select', options: [['adiabatic', 'None (adiabatic)'], ['wall', 'Steel wall at ambient']], def: 'adiabatic' });

  var PALETTE = ['supply', 'rack', 'vent', 'tank', 'line', 'junction', 'orifice', 'valve', 'check', 'regulator', 'relief', 'burst', 'cooler'];

  function defaults(type) {
    var out = {}, list = type === 'pipe' ? PIPE_PARAMS : CATALOG[type].params;
    list.forEach(function (p) { out[p.key] = p.def; });
    return out;
  }
  function paramList(type) { return type === 'pipe' ? PIPE_PARAMS : CATALOG[type].params; }
  function cost(type, params) { return type === 'pipe' ? pipeCost(params) : CATALOG[type].cost(params); }

  // Designs saved before sizes went to inches held diameters and wall thickness in mm,
  // roughness in µm, and sized valves and regulators by a port diameter (mm) and C_d.
  // toInches converts such a design in place, once: it marks the design sizes: 'in-ft3',
  // and a marked design is never converted again. Valves and regulators get the Cv with
  // the same choked flow (at x_T 0.72) as their old port.
  var MM_KEYS = { orifice: ['d'], check: ['d'], cooler: ['d'], burst: ['d'], line: ['D', 't'], pipe: ['D', 't'] };
  function r(x, dp) { var f = Math.pow(10, dp); return Math.round(x * f) / f; }
  function sig(x, n) { return +x.toPrecision(n); }
  function paramsToInches(type, P) {
    if (!P) return;
    (MM_KEYS[type] || []).forEach(function (k) { if (typeof P[k] === 'number') P[k] = r(P[k] / MM, 4); });
    if ((type === 'line' || type === 'pipe') && typeof P.eps === 'number') P.eps = r(P.eps / 1000 / MM, 6);
    if ((type === 'valve' || type === 'regulator') && P.Cv === undefined && typeof P.d === 'number') {
      var Cd = type === 'valve' && typeof P.Cd === 'number' ? P.Cd : 0.8;
      P.Cv = sig(Flow.areaToCv(Cd * Math.PI / 4 * Math.pow(P.d / 1000, 2), XT_DEF), 3);
    }
    if (type === 'valve' || type === 'regulator') { delete P.d; delete P.Cd; }
    if (type === 'relief' && P.qr === undefined && typeof P.d === 'number') {
      P.qr = sig(reliefCapacity(0.8 * Math.PI / 4 * Math.pow(P.d / 1000, 2), typeof P.set === 'number' ? P.set : 175), 3);
    }
    if (type === 'relief') delete P.d;
    if (type === 'tank' && typeof P.V === 'number') P.V = sig(P.V / FT3_L, 4);
  }
  // The isentropic nozzle (the game's orifice model) with the same choked flow as Cv:
  // C_dA in in^2, and the bore in inches at C_d 0.8. kappa defaults to 1.4 (air, N2).
  function cvEquivalent(Cv, xT, kappa) {
    var CdA = Flow.cvToArea(Cv, xT, kappa) / (0.0254 * 0.0254);
    return { CdA: CdA, d: Math.sqrt(4 * CdA / (0.8 * Math.PI)) };
  }
  // A relief valve's rated capacity as a nozzle: C_dA in in^2 and the bore in inches at C_d 0.8.
  function reliefEquivalent(qr, set) {
    var CdA = reliefCdA(qr, set) / (0.0254 * 0.0254);
    return { CdA: CdA, d: Math.sqrt(4 * CdA / (0.8 * Math.PI)) };
  }
  function toInches(d) {
    if (!d || d.sizes === 'in-ft3') return false;
    (d.components || []).forEach(function (c) { paramsToInches(c.type, c.params); });
    (d.pipes || []).forEach(function (p) { paramsToInches('pipe', p.params); paramsToInches('pipe', p.orig); });
    d.sizes = 'in-ft3';
    return true;
  }

  // Designs saved before pipe lengths went to feet held them in metres. lengthsToFeet
  // converts such a design in place, once: it marks it lengths: 'ft', and a marked design
  // is never converted again. Lengths keep 4 significant figures, so a 1 m pipe becomes 3.281 ft.
  function lengthsToFeet(d) {
    if (!d || d.lengths === 'ft') return false;
    function ft(P) { if (P && typeof P.L === 'number') P.L = sig(P.L / U.FT, 4); }
    (d.components || []).forEach(function (c) { if (c.type === 'line') ft(c.params); });
    (d.pipes || []).forEach(function (p) { ft(p.params); ft(p.orig); });
    d.lengths = 'ft';
    return true;
  }

  // Designs saved before orifices were chosen by construction held a typed discharge coefficient.
  // orificesToMfg replaces it, once, with the nearest construction (and so that one's C_d), and
  // marks the design orifices: 'mfg'. A marked design is never converted again.
  function orificesToMfg(d) {
    if (!d || d.orifices === 'mfg') return false;
    (d.components || []).forEach(function (c) {
      if (c.type !== 'orifice' || !c.params) return;
      var cd = c.params.Cd;
      if (c.params.mfg === undefined && typeof cd === 'number') c.params.mfg = cd < 0.71 ? 'sharp' : cd < 0.85 ? 'drilled' : cd < 0.94 ? 'rounded' : 'nozzle';
      delete c.params.Cd;
    });
    d.orifices = 'mfg';
    return true;
  }

  // Designs saved before regulators were rated by Cv alone held x_T, droop and a rated flow as
  // inputs. regulatorsToCv drops them, once (the game now fixes x_T and droop, and a regulator's
  // capacity follows from Cv and the inlet pressure), and marks the design regulators: 'cv'.
  function regulatorsToCv(d) {
    if (!d || d.regulators === 'cv') return false;
    (d.components || []).forEach(function (c) {
      if (c.type !== 'regulator' || !c.params) return;
      delete c.params.xT; delete c.params.droop; delete c.params.qr;
    });
    d.regulators = 'cv';
    return true;
  }

  // Designs saved before parts came in stock sizes held any typed bore, Cv or wall. In a mission
  // (snap) toStock moves every size to the nearest stock one, once, because a mission offers only
  // those. In the free build the sizes are kept: the inspector shows them as Custom. Values such a
  // design left out had the older defaults, so those are written in first. Marks it stock: 1.
  var OLD_DEFAULTS = { pipe: { D: 0.3, eps: 0.0018, t: 0.08 }, line: { D: 0.3, eps: 0.0018, t: 0.08 }, check: { d: 0.25 }, burst: { d: 0.4 }, cooler: { d: 0.4 }, tank: { V: 1.75 }, relief: { set: 175, qr: 150 } };
  function snapParams(type, P, only) {
    if (type === 'pipe' || type === 'line') {
      var F = Object.assign(defaults('pipe'), P);
      return Stock.findPipe(F) ? P : Stock.setPipe(P, Stock.nearestPipe(F, only));
    }
    if (type === 'relief' && !Stock.RELIEF[P.orf]) { // the smallest letter that passes the old capacity
      var ls = Object.keys(Stock.RELIEF), set = P.set || 175;
      P.orf = ls.filter(function (k) { return !P.qr || reliefQr({ orf: k, set: set }) >= 0.99 * P.qr; })[0] || ls[ls.length - 1];
      delete P.qr;
    }
    Object.keys(Stock.LISTS[type] || {}).forEach(function (k) {
      if (typeof P[k] === 'number' && !Stock.find(type, k, P[k])) P[k] = Stock.nearest(type, k, P[k]).v;
    });
    return P;
  }
  // Every part and pipe the player can change; a mission's own fixed parts are the mission's.
  function snapDesign(d) {
    (d.components || []).forEach(function (c) { if (c.params && !c.locked) snapParams(c.type, c.params); });
    (d.pipes || []).forEach(function (p) { if (p.params && !p.locked) snapParams('pipe', p.params); });
    return d;
  }
  function toStock(d, snap) {
    if (!d || d.stock === 1) return false;
    (d.components || []).forEach(function (c) {
      c.params = Object.assign({}, OLD_DEFAULTS[c.type], c.params);
      if (c.type === 'relief' && !c.params.orf) c.params.orf = 'rated';
    });
    (d.pipes || []).forEach(function (p) { p.params = Object.assign({}, OLD_DEFAULTS.pipe, p.params); });
    if (snap) snapDesign(d);
    d.stock = 1;
    return true;
  }

  // Port position in world coordinates for a placed component {x, y, rot (deg)}.
  function portPos(comp, port) {
    var loc = CATALOG[comp.type].ports[port];
    var r = (comp.rot || 0) * Math.PI / 180, c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
    return { x: comp.x + loc[0] * c - loc[1] * s, y: comp.y + loc[0] * s + loc[1] * c };
  }
  // Unit outward direction of a port in world coordinates.
  function portDir(comp, port) {
    var loc = CATALOG[comp.type].ports[port], len = Math.hypot(loc[0], loc[1]) || 1;
    var r = (comp.rot || 0) * Math.PI / 180, c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
    return { x: (loc[0] * c - loc[1] * s) / len, y: (loc[0] * s + loc[1] * c) / len };
  }

  var api = { Stock: Stock, reliefQr: reliefQr, RELIEF_K: RELIEF_K, toStock: toStock, snapDesign: snapDesign, snapParams: snapParams, regulatorCapacity: regulatorCapacity, REG_RATING_INLET: REG_RATING_INLET, REG_XT: REG_XT, REG_DROOP: REG_DROOP, K_BOTTLE: K_BOTTLE, bottleArea: bottleArea, CATALOG: CATALOG, PIPE_PARAMS: PIPE_PARAMS, PALETTE: PALETTE, INSTRUMENTS: INSTRUMENTS, isSensor: isSensor, canAttach: canAttach, defaults: defaults,
    GRADES: GRADES, isRated: isRated, designPressure: designPressure, allowedBuildup: allowedBuildup, tempFactor: tempFactor, paramList: paramList, cost: cost, portPos: portPos, portDir: portDir,
    MM: MM, XT_DEF: XT_DEF, toInches: toInches, lengthsToFeet: lengthsToFeet, ORIFICE_TYPES: ORIFICE_TYPES, orificeCd: orificeCd, orificesToMfg: orificesToMfg, regulatorsToCv: regulatorsToCv, cvEquivalent: cvEquivalent,
    reliefCdA: reliefCdA, reliefCapacity: reliefCapacity, reliefEquivalent: reliefEquivalent };
  if (isNode) module.exports = api;
  else root.GSComponents = api;
})(this);
