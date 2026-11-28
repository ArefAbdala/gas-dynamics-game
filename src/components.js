/*
 * Component catalog: parameters (in display units), ports, symbol sizes and costs.
 * Shared by the network builder, the editor and the missions.
 *
 * Parameter units are what the player sees: psia (psi for a difference), deg R, mm, L, m, s.
 */
(function (root) {
  'use strict';

  var U = (typeof module !== 'undefined' && module.exports) ? require('./units.js') : root.GSUnits;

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
        { key: 'V', label: 'Volume', unit: 'L', min: 0.1, max: 20000, step: 0.1, def: 50 },
        { key: 'p0', label: 'Initial pressure', unit: 'psia', min: 0.7, max: 13000, step: 0.001, def: 14.696 },
        { key: 'T0', label: 'Initial temperature', unit: '°R', min: 380, max: 760, step: 1, def: 528 },
        { key: 'mawp', label: 'Max. allowable pressure', unit: 'psia', min: 15, max: 14500, step: 1, def: 3600 },
        { key: 'heat', label: 'Wall heat transfer', type: 'select', options: [['adiabatic', 'None (adiabatic)'], ['natural', 'Natural convection']], def: 'natural' }
      ],
      cost: function (p) { return Math.round(20 + 0.004 * p.V * p.mawp * U.PSI / 1e5); }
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
        { key: 'd', label: 'Bore diameter', unit: 'mm', min: 0.1, max: 100, step: 0.05, def: 2 },
        { key: 'Cd', label: 'Discharge coefficient', unit: '', min: 0.3, max: 1, step: 0.01, def: 0.62 }
      ],
      cost: function () { return 10; }
    },
    valve: {
      label: 'Valve', group: 'Valves', desc: 'Actuated on/off valve. It can open or close at a set time with a finite stroke.',
      w: 50, h: 44, ports: { in: [-25, 0], out: [25, 0] }, node: 'device',
      params: [
        { key: 'd', label: 'Port diameter', unit: 'mm', min: 0.5, max: 150, step: 0.5, def: 6 },
        { key: 'Cd', label: 'Discharge coefficient', unit: '', min: 0.3, max: 1, step: 0.01, def: 0.8 },
        { key: 'init', label: 'Initially', type: 'select', options: [['open', 'Open'], ['closed', 'Closed']], def: 'closed' },
        { key: 'tAct', label: 'Actuate at', unit: 's', min: 0, max: 3600, step: 0.1, def: 1 },
        { key: 'stroke', label: 'Stroke time', unit: 's', min: 0.01, max: 60, step: 0.01, def: 0.2 }
      ],
      cost: function (p) { return Math.round(30 + 1.5 * p.d); }
    },
    check: {
      label: 'Check valve', group: 'Valves', desc: 'Lets gas pass only in the arrow direction, once the cracking pressure is exceeded.',
      w: 50, h: 40, ports: { in: [-25, 0], out: [25, 0] }, node: 'device',
      params: [
        { key: 'd', label: 'Port diameter', unit: 'mm', min: 0.5, max: 100, step: 0.5, def: 6 },
        { key: 'crack', label: 'Cracking pressure', unit: 'psi', min: 0.1, max: 300, step: 0.1, def: 5 }
      ],
      cost: function (p) { return Math.round(20 + p.d); }
    },
    regulator: {
      label: 'Regulator', group: 'Valves', desc: 'Pressure-reducing regulator. Throttles to hold its outlet at the set pressure; outlet pressure droops as flow rises.',
      w: 56, h: 56, ports: { in: [-28, 0], out: [28, 0] }, node: 'device',
      params: [
        { key: 'set', label: 'Set pressure', unit: 'psia', min: 17, max: 5800, step: 1, def: 150 },
        { key: 'd', label: 'Max. flow diameter', unit: 'mm', min: 0.5, max: 50, step: 0.1, def: 4 },
        { key: 'droop', label: 'Droop at full open', unit: '%', min: 1, max: 30, step: 0.5, def: 5 }
      ],
      cost: function (p) { return Math.round(90 + 3 * p.d); }
    },
    relief: {
      label: 'Relief valve', group: 'Safety', desc: 'Opens when its inlet passes the set pressure and is fully open at 10 % overpressure.',
      w: 50, h: 50, ports: { in: [-25, 0], out: [25, 0] }, node: 'device',
      params: [
        { key: 'set', label: 'Set pressure', unit: 'psia', min: 16, max: 13000, step: 1, def: 175 },
        { key: 'd', label: 'Flow diameter', unit: 'mm', min: 0.5, max: 80, step: 0.1, def: 4 }
      ],
      cost: function (p) { return Math.round(40 + 2 * p.d); }
    },
    cooler: {
      label: 'Heat exchanger', group: 'Thermal', desc: 'Brings the gas passing through it to a set outlet temperature (a precooler or heater).',
      w: 56, h: 44, ports: { in: [-28, 0], out: [28, 0] }, node: 'device',
      params: [
        { key: 'Tout', label: 'Outlet temperature', unit: '°R', min: 380, max: 760, step: 1, def: 450 },
        { key: 'd', label: 'Flow diameter', unit: 'mm', min: 1, max: 100, step: 0.5, def: 10 }
      ],
      cost: function () { return 160; }
    },
    burst: {
      label: 'Burst disc', group: 'Safety', desc: 'Ruptures once, permanently, when the pressure difference across it reaches the burst rating.',
      w: 44, h: 44, ports: { in: [-22, 0], out: [22, 0] }, node: 'device',
      params: [
        { key: 'dp', label: 'Burst pressure (differential)', unit: 'psi', min: 7, max: 13000, step: 1, def: 200 },
        { key: 'd', label: 'Bore diameter', unit: 'mm', min: 1, max: 100, step: 0.5, def: 10 }
      ],
      cost: function (p) { return Math.round(15 + 0.5 * p.d); }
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
  // the API 5L / ISO 3183 US-customary values in psi. 'none' leaves the pipe unrated.
  var GRADES = {
    none: { label: 'Unrated', smys: 0 },
    b: { label: 'API 5L Grade B (SMYS 35,000 psi)', smys: 35000 },
    x42: { label: 'API 5L X42 (SMYS 42,000 psi)', smys: 42000 },
    x52: { label: 'API 5L X52 (SMYS 52,000 psi)', smys: 52000 },
    x60: { label: 'API 5L X60 (SMYS 60,000 psi)', smys: 60000 },
    x70: { label: 'API 5L X70 (SMYS 70,000 psi)', smys: 70000 }
  };
  // B31.8 design factor by location class.
  var DESIGN_FACTORS = [['0.8', 'Class 1 Div. 1 (F 0.80)'], ['0.72', 'Class 1 Div. 2 (F 0.72)'],
    ['0.6', 'Class 2 (F 0.60)'], ['0.5', 'Class 3 (F 0.50)'], ['0.4', 'Class 4 (F 0.40)']];

  var PIPE_PARAMS = [
    { key: 'L', label: 'Length', unit: 'm', min: 0.05, max: 2000, step: 0.05, def: 1 },
    { key: 'D', label: 'Inner diameter', unit: 'mm', min: 0.5, max: 300, step: 0.1, def: 8 },
    { key: 'eps', label: 'Wall roughness', unit: 'µm', min: 0, max: 500, step: 0.5, def: 45 },
    { key: 'K', label: 'Fittings loss K', unit: '', min: 0, max: 50, step: 0.1, def: 0.5 },
    { key: 'grade', label: 'Material', type: 'select', options: Object.keys(GRADES).map(function (k) { return [k, GRADES[k].label]; }), def: 'none' },
    { key: 't', label: 'Wall thickness', unit: 'mm', min: 0.5, max: 40, step: 0.05, def: 2, rated: true },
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

  // B31.8 steel pipe design pressure P = (2 S t / D) F E T (para. 841.1.1), in psig, with
  // D the outside diameter (inner diameter + 2 t). E = 1 (seamless) and T = 1 (at or
  // below 250 degF). Returns null for an unrated pipe.
  function designPressure(p) {
    if (!isRated(p)) return null;
    var S = GRADES[p.grade].smys, OD = p.D + 2 * p.t;
    return 2 * S * p.t / OD * parseFloat(p.F);
  }

  // Unrated pipe: a generic cost. Rated steel pipe adds its steel mass (kg/m), so a
  // heavier wall costs more.
  function pipeCost(p) {
    var perM = 0.4 + 0.08 * p.D;
    if (isRated(p)) perM += 7850 * Math.PI * p.t * (p.D + p.t) * 1e-6;
    return Math.round(2 + p.L * perM);
  }
  CATALOG.line.params = PIPE_PARAMS.map(function (q) { return Object.assign({}, q, q.key === 'L' ? { def: 5 } : {}); });

  var PALETTE = ['supply', 'rack', 'vent', 'tank', 'line', 'junction', 'orifice', 'valve', 'check', 'regulator', 'relief', 'burst', 'cooler'];

  function defaults(type) {
    var out = {}, list = type === 'pipe' ? PIPE_PARAMS : CATALOG[type].params;
    list.forEach(function (p) { out[p.key] = p.def; });
    return out;
  }
  function paramList(type) { return type === 'pipe' ? PIPE_PARAMS : CATALOG[type].params; }
  function cost(type, params) { return type === 'pipe' ? pipeCost(params) : CATALOG[type].cost(params); }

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

  var api = { K_BOTTLE: K_BOTTLE, bottleArea: bottleArea, CATALOG: CATALOG, PIPE_PARAMS: PIPE_PARAMS, PALETTE: PALETTE, INSTRUMENTS: INSTRUMENTS, isSensor: isSensor, canAttach: canAttach, defaults: defaults,
    GRADES: GRADES, isRated: isRated, designPressure: designPressure, paramList: paramList, cost: cost, portPos: portPos, portDir: portDir };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GSComponents = api;
})(this);
