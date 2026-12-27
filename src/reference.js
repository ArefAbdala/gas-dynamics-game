/*
 * "Equations & sources": for every part, the equations the solver uses (written in
 * psia, degR, lbm, ft, s and scfm, with g_c shown) and where every value the game
 * fills in comes from.
 *
 * Each value carries a `check`:
 *   'source'  checked against the source named (the page or study note was read)
 *   'book'    a standard textbook or code value; cited, but not re-read for this build
 *   'game'    a modelling choice made for the game, with the reason
 *   'input'   a starting value for you to change; it is not a physical constant
 * `equations()` returns TeX for KaTeX plus, when a test has run, the same equation
 * with that moment's numbers substituted.
 */
(function (root) {
  'use strict';

  var isNode = typeof module !== 'undefined' && module.exports;
  var Gas = isNode ? require('./gas.js') : root.GSGas;
  var Flow = isNode ? require('./flow.js') : root.GSFlow;
  var Comp = isNode ? require('./components.js') : root.GSComponents;
  var U = isNode ? require('./units.js') : root.GSUnits;

  /* ---------------- sources ---------------- */
  var SRC = {
    moody: 'L. F. Moody, "Friction factors for pipe flow", Trans. ASME 66 (1944) 671-684: commercial steel 0.00015 ft (0.0018 in).',
    neutrium: { text: 'Neutrium, "Absolute roughness of pipe material": carbon steel (new) 0.02-0.05 mm, drawn tubing / glass / plastic 0.0015-0.01 mm, galvanized iron 0.025-0.15 mm, cast iron (new) 0.25 mm.', url: 'https://neutrium.net/articles/fluid-flow/absolute-roughness-of-pipe-material/' },
    haaland: { text: 'S. E. Haaland, "Simple and explicit formulas for the friction factor in turbulent flow", J. Fluids Eng. 105 (1983) 89-90: $1/\\sqrt{f}=-1.8\\log_{10}\\!\\left[\\left(\\frac{\\varepsilon/D}{3.7}\\right)^{1.11}+\\frac{6.9}{Re}\\right]$.', url: 'https://en.wikipedia.org/wiki/Darcy_friction_factor_formulae' },
    crane: 'Crane Co., Technical Paper No. 410, "Flow of Fluids Through Valves, Fittings and Pipe": resistance coefficient of a sharp-edged (square) pipe entrance $K=0.5$; isothermal compressible pipe-flow equation.',
    shapiro: 'A. H. Shapiro, "The Dynamics and Thermodynamics of Compressible Fluid Flow", Vol. 1 (1953): isentropic nozzle flow, choking, isothermal flow with friction.',
    iso9300: 'ISO 9300, critical-flow venturi nozzles: real-gas critical flow function C* (the game uses the same idea to fit an effective exponent).',
    orificeCd: 'Discharge coefficient by construction, one constant each. Thin sharp-edged plate: $C_d\\approx0.61\\text{-}0.62$ (standard fluid-mechanics texts; ISO 5167-2 for metering orifices). Drilled hole with a short bore: about 0.8 (Crane TP-410 and Perry\'s Handbook give 0.6-0.85 depending on the length to diameter ratio and the edge). Rounded or chamfered inlet: about 0.9. ISO 9300 critical-flow nozzle: 0.97-0.99 for a toroidal throat. These are typical textbook figures, not a maker\'s data sheet. With choked gas flow the real coefficient of a sharp-edged plate rises with pressure ratio, so 0.62 under-predicts; the game keeps one constant per construction. Calibrate against your hardware.',
    pr: { text: 'D.-Y. Peng and D. B. Robinson, "A New Two-Constant Equation of State", Ind. Eng. Chem. Fundam. 15 (1976) 59-64. Constants a, b and the $\\alpha(T)$ polynomial as given in Penn State PNG 520, Lesson 11.', url: 'https://courses.ems.psu.edu/png520/m11_p2.html' },
    cengel: 'Y. A. Çengel and M. A. Boles, "Thermodynamics: An Engineering Approach", Table A-2c (ideal-gas $c_p$ polynomials, 273-1800 K) and Table A-1 (molar masses, critical constants).',
    nist: 'NIST Chemistry WebBook, SRD 69, Thermophysical Properties of Fluid Systems (critical constants, acentric factors, reference densities).',
    sutherland: { text: 'Sutherland\'s law, W. Sutherland, Phil. Mag. (1893). Air: $\\mu_0=1.716\\times10^{-5}\\ \\mathrm{kg/(m\\,s)}$, $T_0=273.15\\ \\mathrm{K}$, $S=110.4\\ \\mathrm{K}$ (CFD Online wiki).', url: 'https://ftp.cfd-online.com/Wiki/Sutherland_law' },
    comsol: { text: 'COMSOL CFD Module guide, Table 5-2, Sutherland constants ($T_0=273\\ \\mathrm{K}$): N₂ 1.663e-5 / 107 K, O₂ 1.919e-5 / 139 K, H₂ 8.411e-6 / 97 K, air 1.716e-5 / 111 K. Helium is not listed.', url: 'https://doc.comsol.com/6.3/doc/com.comsol.help.cfd/cfd_ug_fluidflow_high_mach.08.43.html' },
    incropera: { text: 'F. P. Incropera et al., "Fundamentals of Heat and Mass Transfer", 6th ed. (2007): typical h for free convection of gases 2-25 W/(m²·K) (as tabulated by F. Morrison, Michigan Tech).', url: 'https://pages.mtu.edu/~fmorriso/cm3120/typical_values_heat_transfer_coefficient.pdf' },
    kunkle: { text: 'Emerson (Kunkle), "Technical Reference for Safety and Relief Products": ASME Section VIII relief valves must keep the pressure from rising more than 10 percent or 3 psig, whichever is greater, above MAWP (p. 4); air, gas and vapor valves are capacity rated at 10 percent overpressure (p. 5), with catalog capacities given for air (p. 10).', url: 'https://emerson.com/documents/automation/product-brochure-technical-reference-for-safety-relief-products-kunkle-valve-en-en-5197464.pdf' },
    swagelok: { text: 'Swagelok, "Check Valves" catalog MS-01-176: CH series poppet check valves come in nominal cracking pressures of 1/3, 1, 5, 10 and 25 psi (p. 3), with reseal pressures tabulated for each (p. 4).', url: 'https://www.swagelok.com/downloads/webcatalogs/en/ms-01-176.pdf' },
    fike: 'Fike Technical Bulletin TB8102, "Rupture Disc Sizing" (2000): coefficient-of-discharge method $K_D=0.62$ for rupture disc devices; primary overpressure 10 % or 3 psi above MAWP, whichever is greater (ASME Section VIII Div. 1).',
    b318: { text: 'ASME B31.8 para. 841.1.1 (design formula), Table 841.1.6-1 (design factor F by location class), Table 841.1.7-1 (joint factor E), Table 841.1.8-1 (temperature factor T: 1.000 at 250 °F and below, 0.967 at 300, 0.933 at 350, 0.900 at 400, 0.867 at 450 °F, interpolated). See your B31.8 study notes.', url: 'https://arefabdala.github.io/ASME-B31/study/b31-8/' },
    api5l: { text: 'API Specification 5L, line pipe, PSL1 minimum yield strength: Grade B 35,000 psi, X42 42,000, X52 52,000, X60 60,000, X70 70,000 psi (as tabulated by Project Materials).', url: 'https://blog.projectmaterials.com/pipes/pipe-materials/api-5l-pipes/' },
    isa75: 'ANSI/ISA-75.01.01 (IEC 60534-2-1 mod), "Flow Equations for Sizing Control Valves", compressible fluids: $W=N_6\\,F_p\\,C\\,Y\\sqrt{x\\,p_1\\rho_1}$, $Y=1-\\frac{x}{3F_\\gamma x_T}$, $x$ limited to $F_\\gamma x_T$ (choked, $Y=0.667$), $F_\\gamma=\\gamma/1.40$; $N_6=63.3$ for $W$ in lb/h, $p$ in psia, $\\rho$ in lb/ft³ (as tabulated in Fisher Catalog 12, Section 2, Table 2).',
    iec60534: { text: 'IEC 60534-2-1:1998, Industrial-process control valves, Part 2-1 (adopted as IS/IEC 60534-2-1), clauses 8.5-8.7 ($Y$, $x_T$, $F_\\gamma$) and Table 2, typical $x_T$ at full rated travel ("typical only, actual values shall be stated by the manufacturer"): globe single-port contoured plug, flow-to-open 0.72, flow-to-close 0.55; 4-port characterized cage 0.75 outward; ball 70° 0.42; segmented ball 0.30; butterfly 70° 0.35.', url: 'https://law.resource.org/pub/in/bis/S05/is.iec.60534.2.1.1998.pdf' },
    atm: 'One standard atmosphere, $101.325\\ \\mathrm{kPa}=14.696\\ \\mathrm{psia}$ (ISO 2533; U.S. Standard Atmosphere 1976).',
    airgasK: { text: 'Airgas, "Specialty Gas Cylinder Dimensions" (copy kept by the University of Illinois Division of Research Safety): size 200 (K) cylinder, DOT 3AA2265, 9 in. diameter by 51 in. tall, average internal volume 1.55 ft³. The sheet notes the volumes are averages, not exact.', url: 'https://drs.illinois.edu/site-documents/SpecialtyGasCylinderDimensions.pdf' },
    cfr173: { text: '49 CFR 173.301a(c): the pressure in a cylinder at 70 °F (21 °C) may not exceed its marked service pressure. A DOT 3AA2265 cylinder is marked for 2265 psig.', url: 'https://www.law.cornell.edu/cfr/text/49/173.301a' },
    cfr171: { text: '49 CFR 171.8: "SCF (standard cubic foot) means one cubic foot of gas measured at 60 °F. and 14.7 psia."', url: 'https://www.law.cornell.edu/cfr/text/49/171.8' },
    codata: 'Universal gas constant $R_u=8.314462618\\ \\mathrm{J/(mol\\,K)}$, exact since the 2019 SI; $R_u=1545.35\\ \\mathrm{ft\\,lbf/(lbmol\\,{}^{\\circ}R)}$.'
  };
  Object.assign(SRC, {
    a269: { text: 'Swagelok, "Tubing Data Sheet": fractional 316 stainless tubing to ASTM A269, by outside diameter and wall, with working pressures (Table 3). The bore is the outside diameter less two walls.', url: 'https://www.swagelok.com/-/media/distributor-media/c-g/calgary/services/pdf/tubing-data-sheet.ashx' },
    b88: { text: 'Copper Development Association, Copper Tube Handbook, Table 2b: dimensions of Type L copper tube (ASTM B88).', url: 'https://copper.org/applications/plumbing/cth/technical-data/tables/cth_table2b.php' },
    b3610: 'ASME B36.10M, welded and seamless wrought steel pipe: outside diameters and walls by nominal size and schedule.',
    drills: { text: 'Starrett decimal equivalents chart: number drills and fractional sizes.', url: 'https://web.eng.fiu.edu/zicarell/EIN3390L%20DATA/Technical%20Info/Decimal%20and%20Tap%20chart_Starrett.pdf' },
    ballCv: { text: 'Swagelok ball valve catalogs MS-02-331 and MS-13-226: Cv 0.1 to 12 are 40 and 40G series valves; 38, 100 and 130 are the 1, 1-1/2 and 2 in 60 series figures, listed there for switching valves.', url: 'https://www.swagelok.com/downloads/webcatalogs/EN/MS-02-331.PDF' },
    regCv: { text: 'Swagelok K series regulators, MS-02-230: Cv 0.02, 0.06, 0.20, 0.50 and 1.0.', url: 'https://www.swagelok.com/downloads/webcatalogs/en/ms-02-230.pdf' },
    fisher627: { text: 'Fisher 627 series bulletin, Table 16, wide-open Cv: 1.66 (1/4 in orifice), 3.39 (3/8 in) and 5.01 (1/2 in), NPS 2 body.', url: 'https://cdn.shopify.com/s/files/1/1467/2928/files/data-sheets-627-series-pressure-reducing-regulators-bulletin-fisher-en-en-6106178.pdf' },
    fisherEzh: { text: 'Fisher EZH bulletin: wide-open Cv 16.3 (NPS 1) and 58.5 (NPS 2), 1500 psig maximum inlet. The figures read are from the relief and backpressure version of the valve.', url: 'https://www.emerson.com/is/content/emerson/en/final-control/pressure-management/documents/data-sheets-ezh-relief-or-backpressure-regulator-bulletin-fisher.pdf' },
    api526: { text: 'API Standard 526 effective orifice areas by letter, D (0.110 in²) to T (26 in²), as tabulated by Neutrium.', url: 'https://neutrium.net/articles/equipment/relief-valve-orifice-area-to-api-rp-526/' },
    api520: 'API Standard 520 Part I: effective coefficient of discharge $K_d=0.975$ for gas with the API 526 effective areas. ASME Section VIII certified capacity is 90 % of the measured one.',
    discs: { text: 'McMaster-Carr rupture discs: 1 to 6 in flange-mount discs rated 20 to 250 psi, and 1/4 to 1/2 in threaded ones up to 700 psi.', url: 'https://www.mcmaster.com/products/rupture-discs' },
    receivers: { text: 'Manchester Tank ASME air receivers: 10, 15, 20, 30, 60, 80, 120, 240, 400, 660 and 1060 gal.', url: 'https://www.compressorworld.com/assets/Manchester-Tank-Air-Tank-Brochure.pdf' },
    accum: { text: 'Accumulators Inc. bladder accumulators: 1, 2.5, 5, 10 and 15 gal, at 3000 psi.', url: 'https://www.accumulators.com/bladder-accumulators/available-models/' }
  });
  function cite(id) { var s = SRC[id]; return typeof s === 'string' ? { text: s } : s; }

  /* ---------------- hidden model constants shared by several parts ---------------- */
  var AMBIENT = { name: 'Ambient temperature', value: '528 °R (68 °F, 293.15 K)', check: 'game',
    why: 'Room temperature. Tanks exchange heat with it, and gas arriving at a vent is taken at it.' };
  var PORT_VOL = { name: 'Gas volume inside each device port', value: '0.12 in³ (2 mL)', check: 'game',
    why: 'A tiny control volume so the solver has a pressure at every inlet and outlet. Half the gas volume of each connected pipe is added to it, so real lines dominate.' };
  var SMOOTH = { name: 'Opening ramps', value: 'smoothed at 0 % and 100 %', check: 'game',
    why: 'Valve openings are clamped to 0-1 with rounded corners so the Newton solver never meets a kink. It changes the opening by well under 5 % of its travel near the ends.' };
  var CHOKE_EXP = { name: 'Effective isentropic exponent $\\kappa$', value: 'fitted per gas, pressure and temperature', check: 'game',
    why: 'For a real gas the choked flux is found by integrating the Peng-Robinson isentrope from the upstream state, then $\\kappa$ is chosen so the ideal-gas nozzle formula gives the same choked flux. For air at low pressure $\\kappa=1.40$.', src: ['iso9300', 'shapiro'] };

  var CHOKE_EXP_CV = { name: 'Isentropic exponent in $F_\\gamma$', value: 'the effective $\\kappa$ of the gas at the inlet', check: 'game',
    why: 'ISA-75.01 uses the ideal-gas $\\gamma$ in $F_\\gamma=\\gamma/1.4$. The game uses the same effective $\\kappa$ as its other parts (1.40 for air at low pressure), so real-gas effects carry over.', src: ['isa75'] };

  /* ---------------- values the game fills in, per part ---------------- */
  // key: the parameter key (or null for a hidden constant)
  var DEFAULTS = {
    supply: [
      { key: 'p', check: 'input', why: 'A starting value. Set it to your supply: a header, a bottle bank or a compressor discharge.' },
      { key: 'T', check: 'input', why: '528 °R is 68 °F, room temperature, the same as the game\'s ambient.' }
    ],
    vent: [
      { key: 'p', check: 'book', src: ['atm'], why: 'Discharge to the atmosphere at sea level. Raise it for a vent into a back-pressured header.' },
      AMBIENT
    ],
    tank: [
      { key: 'V', check: 'source', src: ['receivers', 'accum', 'airgasK'], why: 'Common receiver and accumulator sizes, in US gallons of 0.1337 ft³. Starts at 1.55 ft³, a K bottle.' },
      { key: 'p0', check: 'book', src: ['atm'], why: 'An empty vessel open to atmosphere until the test starts.' },
      { key: 'T0', check: 'input', why: 'Room temperature, 68 °F.' },
      { key: 'mawp', check: 'input', why: 'A starting value. Use the nameplate MAWP of your vessel. The game flags any moment the pressure goes above it.' },
      { key: 'heat', check: 'source', why: '"Natural convection" uses $h=20\\ \\mathrm{W/(m^2\\,K)}=3.52\\ \\mathrm{Btu/(h\\,ft^2\\,{}^{\\circ}R)}$ between the gas and a wall held at ambient temperature. That sits inside the textbook range for free convection of gases. The wall has no heat capacity of its own, so real heavy-walled bottles stay cooler during a fast fill than the game predicts.', src: ['incropera'] },
      { name: 'Tank shape for wall area', value: 'cylinder with $L=3D$', check: 'game',
        why: 'Only the wall area matters: $A=3.5\\,\\pi D^2$ with $D=\\left(\\frac{4V}{3\\pi}\\right)^{1/3}$. A slimmer bottle has more wall per ft³ and cools faster.' },
      AMBIENT
    ],
    rack: [
      { key: 'n', check: 'input', why: 'How many bottles are manifolded together. They share one header, so the game treats them as one volume of $n\\,V_w$ at one pressure and temperature.' },
      { key: 'Vw', check: 'source', src: ['airgasK'], why: 'The average water volume of a size 200 (K) cylinder. Individual bottles vary by a few percent, so weigh or log yours if the margin is thin.' },
      { key: 'p0', check: 'source', src: ['cfr173', 'airgasK'], why: 'A full K bottle at its marked service pressure, $2265\\ \\mathrm{psig}=2279.7\\ \\mathrm{psia}$. Regulations cap the pressure at 70 °F at that marking, so a bottle filled to it at 70 °F is full.' },
      { key: 'T0', check: 'source', src: ['cfr173'], why: '70 °F, the temperature the service pressure is quoted at. A bottle that sat in the sun holds the same mass at a higher pressure.' },
      { key: 'heat', check: 'source', src: ['incropera'], why: '"Natural convection" uses $h=20\\ \\mathrm{W/(m^2\\,K)}=3.52\\ \\mathrm{Btu/(h\\,ft^2\\,{}^{\\circ}R)}$ between the gas and a wall held at ambient temperature (528 °R). The steel wall has no heat capacity in the game, so the gas cools more during a fast blowdown than in a real bottle. That strands a little more gas than real hardware would, which errs on the safe side.' },
      { name: 'Bottle wall area', value: '9 in. × 51 in. plain cylinder, 10.9 ft² per bottle', check: 'game', src: ['airgasK'], why: 'The outside size of a K bottle, used only for the heat transfer area. The domed ends and wall thickness are ignored.' },
      { name: 'Usable gas', value: 'gas above the pressure the downstream needs', check: 'game', why: 'The first regulator, orifice or valve on each line out of the rack sets that pressure: a regulator needs enough inlet pressure to pass its flow wide open with its outlet still at $p_{set}(1-\\delta)$; a restriction needs $p_{out}/r^*$ to stay choked. The line loss from the rack to that part is added. Gas below the highest of these stays in the bottles.' },
      { name: 'Standard cubic foot', value: '14.696 psia and 60 °F (519.67 °R)', check: 'source', src: ['cfr171'], why: 'The same base as scfm everywhere in the game, so scf in the rack and scfm through the parts add up.' },
      AMBIENT
    ],
    junction: [
      { name: 'Gas volume inside a tee', value: '0.61 in³ (10 mL)', check: 'game', why: 'A small control volume so the tee has one pressure. Half of each connected pipe\'s volume is added to it.' }
    ],
    orifice: [
      { key: 'd', check: 'source', src: ['drills'], why: 'Bores you can drill with stock drills: every 1/64 in from 1/16 to 1/2 in, coarser above, and a few number drills below 1/16 in.' },
      { key: 'mfg', check: 'book', src: ['orificeCd'], why: 'How the hole is made sets its discharge coefficient, so you choose the construction and cannot type $C_d$. Sharp-edged thin plate 0.62 (the jet contracts to about 61-62 % of the hole area, the vena contracta); drilled hole 0.80; rounded or chamfered inlet 0.90; ISO 9300 critical-flow nozzle 0.98. Approximate textbook values: use the maker\'s figure for real hardware.' },
      PORT_VOL, CHOKE_EXP
    ],
    valve: [
      { key: 'Cv', check: 'source', src: ['ballCv'], why: 'Pick one of the stock valves. Cv is the maker\'s rated flow coefficient at full open: US gal/min of 60 °F water at 1 psi drop. Read it from the valve data sheet.' },
      { key: 'xT', check: 'source', src: ['iec60534', 'isa75'], why: 'The pressure drop ratio at which the valve chokes (for $\\gamma=1.4$). 0.72 is the typical figure for a single-port globe valve with a contoured plug, flow-to-open. Ball and butterfly valves choke much earlier (0.30-0.42): use the maker\'s value.' },
      { key: 'init', check: 'input', why: 'Normally closed until it is actuated.' },
      { key: 'tAct', check: 'input', why: 'A starting value.' },
      { key: 'stroke', check: 'input', why: 'A fast solenoid or quarter-turn actuator. The opening ramps linearly over this time.' },
      SMOOTH, PORT_VOL, CHOKE_EXP_CV
    ],
    check: [
      { key: 'd', check: 'source', src: ['swagelok'], why: 'Check valves are sold by Cv: 0.67, 1.8 and 4.7 for the 1/4, 1/2 and 1 in sizes. The game uses the port that passes the same choked flow at $C_d=0.8$: 0.181, 0.297 and 0.479 in.' },
      { key: 'crack', check: 'source', src: ['swagelok'], why: 'The pressure difference, in psi, at which the poppet first opens. 5 psi is one of the standard springs of a small poppet check valve (others are 1/3, 1, 10 and 25 psi). The game has no reseal hysteresis: it shuts again at the same pressure difference. Use your valve\'s data sheet.' },
      { name: 'Discharge coefficient', value: '$C_d=0.8$ (fixed)', check: 'game', why: 'Same assumption as a valve port.' },
      { name: 'Opening band', value: 'full open at $\\Delta p_{crack}+\\max(0.25\\,\\Delta p_{crack},\\ 0.29\\ \\mathrm{psi})$', check: 'game', why: 'A spring needs some extra pressure difference to lift fully. The 0.29 psi floor (2 kPa) keeps very soft springs numerically stable.' },
      SMOOTH, PORT_VOL, CHOKE_EXP
    ],
    regulator: [
      { key: 'set', check: 'input', why: 'A starting value.' },
      { key: 'Cv', check: 'source', src: ['regCv', 'fisher627', 'fisherEzh'], why: 'The rated Cv at full open of common regulators, from their data sheets. The game does not check the inlet or outlet pressure rating of the model: do that before you buy one.' },
      { name: 'Pressure drop ratio factor', value: '$x_T=0.72$ (fixed)', check: 'source', src: ['iec60534', 'isa75'], why: 'A spring-loaded regulator throttles across a poppet and seat, much like a globe valve, so the globe figure of 0.72 is used. Not an input: a regulator is chosen by its Cv.' },
      { name: 'Droop', value: '5 % of set at full open (fixed)', check: 'game', why: 'A simple spring-loaded regulator gives up some outlet pressure as flow rises. 5 % of set pressure at full open is a round figure, not a catalogue value. Not an input: it comes with the regulator\'s design.' },
      { name: 'Rated flow', value: 'follows from $C_v$ and set', check: 'game', why: 'The inspector shows a rated flow, but it is not an input: it is what the Cv passes wide open with the inlet at 2 x set and the outlet at set less the droop. The 2 x set inlet is an assumption; a data sheet gives the inlet its rated flow is read at.' },
      SMOOTH, PORT_VOL, CHOKE_EXP_CV
    ],
    relief: [
      { key: 'set', check: 'input', why: 'A starting value.' },
      { key: 'orf', check: 'source', src: ['api526', 'api520'], why: 'Relief valves come in lettered orifice sizes. The rated air capacity follows from the letter and the set pressure: $0.9\\times0.975$ times the effective area, choked, at 10 % overpressure. The two factors together are an assumption for a typical certified valve: use the stamped capacity of yours.' },
      { key: 'qr', check: 'source', src: ['kunkle', 'fike'], why: 'Used only for a custom valve in the free build. Relief valves are bought by rated relieving capacity, stated for air at 10 % overpressure. The game takes it in scfm of air at 14.696 psia and 60 °F with the inlet at $1.1\\,p_{set}$, and turns it into the flow area that passes exactly that much air there (choked, $C_d=0.8$). The same area then serves any gas. If the inlet climbs above $1.1\\,p_{set}$ for 0.2 s, the flow is more than the valve is rated for and the mission fails. A starting value for you to size.' },
      { name: 'Full lift', value: 'at 10 % above set pressure', check: 'source', src: ['kunkle', 'fike'], why: 'ASME Section VIII lets a single relief device reach full capacity at 10 % (or 3 psi) above MAWP, so valves are built to lift fully within that overpressure.' },
      { name: 'Discharge coefficient', value: '$C_d=0.8$ (fixed)', check: 'game', why: 'A round figure, used only to show the rated capacity as a bore. The flow area $C_dA$ comes from the rated capacity, so $C_d$ does not change the flow.' },
      SMOOTH, PORT_VOL, CHOKE_EXP
    ],
    burst: [
      { key: 'dp', check: 'source', src: ['discs'], why: 'Stock ratings up to 700 psi; 1000 psi and up are round figures for discs made to order. The disc bursts on the pressure difference across it.' },
      { key: 'd', check: 'source', src: ['discs'], why: 'The nominal disc size, taken as the open bore after rupture.' },
      { name: 'Discharge coefficient after rupture', value: '$C_d=0.7$ (fixed)', check: 'game', src: ['fike'], why: 'A game value. For comparison, the ASME coefficient-of-discharge method credits a rupture disc with $K_D=0.62$, so a code calculation would give about 11 % less flow than the game.' },
      PORT_VOL, CHOKE_EXP
    ],
    cooler: [
      { key: 'Tout', check: 'input', why: 'A starting value: 450 °R is −10 °F.' },
      { key: 'd', check: 'source', src: ['a269'], why: 'The tube connection. Its bore is taken as the flow diameter through the exchanger.' },
      { name: 'Discharge coefficient', value: '$C_d=0.9$ (fixed)', check: 'game', why: 'An exchanger passage is a smooth, gradual restriction, so it is given a higher coefficient than a valve.' },
      PORT_VOL, CHOKE_EXP
    ],
    pipe: [
      { key: 'L', check: 'input', why: 'A starting value.' },
      { key: 'D', check: 'source', src: ['a269', 'b88', 'b3610'], why: 'The bore of a stock tube or pipe size, which also fixes the wall and the roughness. Starts at 3/8 in × 0.035 in wall tubing.' },
      { key: 'eps', check: 'source', src: ['moody', 'neutrium'], why: 'Comes with the size: 0.00006 in for drawn tubing (stainless, copper), 0.0018 in (0.00015 ft) for new steel pipe. For a custom pipe: galvanized iron about 0.006 in; new cast iron about 0.01 in.' },
      { key: 'K', check: 'book', src: ['crane'], why: 'The loss of a sharp-edged (square) entrance. Add the K of every elbow, tee and valve in the run.' },
      { key: 'grade', check: 'input', why: 'Unrated until you choose a line pipe grade. The SMYS of each grade is checked against API 5L (PSL1 minimums).', src: ['api5l'] },
      { key: 't', check: 'source', src: ['a269', 'b88', 'b3610'], why: 'Comes with the size. Used only for the B31.8 rating.' },
      { key: 'F', check: 'source', src: ['b318'], why: 'Location Class 1 Division 2, open country ($F=0.72$). Classes 1 Div. 1 to 4 give 0.80, 0.72, 0.60, 0.50 and 0.40.' },
      { name: 'Acceleration head', value: '+1 velocity head added to K', check: 'book', src: ['crane'], why: 'Gas leaving a plenum must be accelerated to the pipe velocity, which costs one velocity head.' },
      { name: 'Friction factor', value: 'laminar $f=64/Re$ up to $Re=2000$; Haaland from Re 4000; smooth blend between', check: 'book', src: ['haaland'], why: 'Haaland is an explicit approximation of the Colebrook equation. Textbooks put the laminar-turbulent transition at Re 2000-2300 up to 4000; the game blends smoothly across 2000-4000 so the flow never jumps.' },
      { name: 'Joint factor E, temperature factor T', value: '$E=1$, $T=1$', check: 'source', src: ['b318'], why: 'Seamless pipe at or below 250 °F.' }
    ],
    pt: [{ name: 'On a pipe', value: 'reads the middle of the pipe', check: 'game', why: 'For isothermal friction flow $p^2$ falls linearly along the pipe, so the mid-length pressure is $\\sqrt{(p_1^2+p_2^2)/2}$.' }],
    tc: [{ name: 'On a pipe', value: 'reads the gas entering the pipe', check: 'game', why: 'The pipe model is isothermal, so it has one gas temperature: the upstream one.' }],
    fm: [{ name: 'Standard conditions', value: '14.696 psia and 60 °F (519.67 °R)', check: 'game', why: 'The usual US gas-industry base for a standard cubic foot. Some gas suppliers use 70 °F, which reads about 2 % higher for the same mass flow. Federal hazmat rules define the standard cubic foot the same way (60 °F and 14.7 psia).', src: ['atm', 'cfr171'] }]
  };
  DEFAULTS.line = DEFAULTS.pipe.concat([
    { key: 'heat', check: 'source', src: ['incropera'], why: '"Steel wall at ambient" uses $h=20\\ \\mathrm{W/(m^2\\,K)}=3.52\\ \\mathrm{Btu/(h\\,ft^2\\,{}^{\\circ}R)}$ over the inner wall area, with the wall held at ambient temperature (528 °R). A long steel line has many times more heat capacity in its wall and the ground around it than in its gas, so a slow fill stays close to ambient and the gas settles back to it during a long hold. Off by default, which makes the line adiabatic as before.' }]);

  // Defaults list with the parameter's label, value and unit filled in.
  function defaults(type) {
    var list = DEFAULTS[type] || [];
    var params = Comp.paramList(type) || [];
    return list.map(function (d) {
      var o = Object.assign({}, d);
      if (d.key) {
        var pd = params.filter(function (q) { return q.key === d.key; })[0];
        if (!pd) return null;
        o.name = pd.label;
        if (pd.type === 'select') {
          var opt = pd.options.filter(function (x) { return x[0] === pd.def; })[0];
          o.value = opt ? opt[1] : String(pd.def);
        } else o.value = pd.def + (pd.unit ? ' ' + pd.unit : '');
        o.value = 'default ' + o.value;
      }
      o.sources = (d.src || []).map(cite);
      return o;
    }).filter(Boolean);
  }

  /* ---------------- gas model ---------------- */
  var GAS_NOTES = {
    air: { crit: 'cengel', visc: ['sutherland'] },
    n2: { crit: 'nist', visc: ['comsol'] },
    o2: { crit: 'nist', visc: ['comsol'] },
    he: { crit: 'nist', visc: [], viscNote: 'Helium\'s Sutherland constants ($\\mu_0=1.87\\times10^{-5}\\ \\mathrm{kg/(m\\,s)}$, $S=79.4\\ \\mathrm{K}$) could not be traced to a source for this build. Treat helium viscosity, and so helium pipe friction, as approximate.' },
    h2: { crit: 'nist', visc: ['comsol'] }
  };
  function gasInfo(id) {
    var d = Gas.GAS_DATA[id], g = Gas.gas(id), n = GAS_NOTES[id];
    var rows = [
      { name: 'Molar mass $M$', value: d.M + ' lb/lbmol', src: [n.crit] },
      { name: 'Gas constant $R=R_u/M$', value: fmt(U.RU_US / d.M, 4) + ' ft·lbf/(lbm·°R)', src: ['codata'] },
      { name: 'Critical temperature $T_c$', value: fmt(d.Tc * 1.8, 4) + ' °R (' + d.Tc + ' K)', src: [n.crit] },
      { name: 'Critical pressure $p_c$', value: fmt(d.Pc / U.PSI, 4) + ' psia (' + (d.Pc / 1e6) + ' MPa)', src: [n.crit] },
      { name: 'Acentric factor $\\omega$', value: String(d.omega), src: [n.crit] },
      { name: 'Ideal-gas $c_p$ coefficients $a$, $b$, $c$, $d$', value: d.cp.join(', ') + ' (kJ/(kmol·K), T in K)', src: ['cengel'] },
      { name: 'Sutherland $\\mu_0$, $S$', value: d.mu0 + ' kg/(m·s), ' + d.S + ' K', src: n.visc, note: n.viscNote },
      { name: 'Standard density $\\rho_s$', value: fmt(U.rhoStd(id) / U.LBM * U.FT3, 4) + ' lbm/ft³ at 14.696 psia, 60 °F', src: [] }
    ];
    if (d.kappa !== undefined) rows.push({ name: 'Peng-Robinson $\\kappa$' + (d.bScale ? ' and co-volume' : ''),
      value: '$\\kappa=' + d.kappa + '$' + (d.bScale ? ', $b\\times' + d.bScale + '$' : ''), check: 'game',
      note: 'Refitted for this quantum gas far above its critical point, because the standard $\\kappa(\\omega)$ extrapolates badly there. The game\'s tests check the resulting densities against NIST reference values.' });
    rows.forEach(function (r) { r.sources = (r.src || []).map(cite); if (!r.check) r.check = r.src && r.src.length ? 'book' : 'game'; });
    return { name: g.name, rows: rows, equations: [
      { title: 'Peng-Robinson equation of state', tex: al('p&=\\frac{RT}{v-b}-\\frac{a\\,\\alpha(T)}{v^2+2bv-b^2}', 'Z&=\\frac{pv}{RT}'),
        note: '$v$ is specific volume (ft³/lbm). It captures $Z>1$ for helium and hydrogen at high pressure and the Joule-Thomson effect across throttles.', src: [cite('pr')] },
      { title: 'Its constants', tex: al('a&=0.45724\\,\\frac{R^2T_c^2}{p_c}', 'b&=0.07780\\,\\frac{RT_c}{p_c}', '\\alpha&=\\left[1+\\kappa\\left(1-\\sqrt{T/T_c}\\right)\\right]^2', '\\kappa&=0.37464+1.54226\\,\\omega', '&\\quad-0.26992\\,\\omega^2'), src: [cite('pr')] },
      { title: 'Ideal-gas heat capacity', tex: '\\bar c_p(T)=a+bT+cT^2+dT^3', note: '$\\bar c_p$ in kJ/(kmol·K) with $T$ in K, as tabulated; the game converts it.', src: [cite('cengel')] },
      { title: 'Viscosity (Sutherland)', tex: '\\mu=\\mu_0\\left(\\frac{T}{T_0}\\right)^{3/2}\\frac{T_0+S}{T+S}', src: (n.visc || []).map(cite) },
      { title: 'Standard flow (scfm)', tex: al('Q_s&=\\frac{60\\,\\dot m}{\\rho_s}', '\\rho_s&=\\frac{144\\,p_s}{Z_s\\,R\\,T_s}', 'p_s&=14.696\\ \\mathrm{psia}', 'T_s&=519.67\\,{}^{\\circ}\\mathrm{R}\\ (60\\,{}^{\\circ}\\mathrm{F})'),
        note: '$\\dot m$ in lbm/s, $p_s$ in psia ($\\times144$ gives lbf/ft²), $R$ in ft·lbf/(lbm·°R): $\\rho_s$ in lbm/ft³, $Q_s$ in ft³/min.' }
    ] };
  }

  /* ---------------- live state for substitution ---------------- */
  function at(arr, i) { return arr[Math.max(0, Math.min(arr.length - 1, i))]; }
  // Everything the equations need at sample i, in SI. kind: 'pipe' | 'comp'.
  function liveFor(net, i, kind, id) {
    if (!net || i < 0) return null;
    var H = net.history, g = net.gas, o = { gas: g.id, t: at(H.t, i) };
    function upProps(p, T) { var rho = g.density(p, T), s = g.state(T, rho); return { rho: rho, Z: s.Z, c: s.c, kappa: Flow.kappaEff(g, p, T), mu: g.viscosity(T) }; }
    var li = kind === 'pipe' ? net.pipeLink[id] : net.compLink[id];
    if (li !== undefined) {
      var L = net.links[li];
      o.mdot = at(H.F[li], i);
      o.pa = at(H.p[L.a], i); o.pb = at(H.p[L.b], i); o.Ta = at(H.T[L.a], i); o.Tb = at(H.T[L.b], i);
      var fwd = o.mdot >= 0;
      o.pu = fwd ? o.pa : o.pb; o.pd = fwd ? o.pb : o.pa; o.Tu = fwd ? o.Ta : o.Tb;
      Object.assign(o, upProps(o.pu, o.Tu));
      if (L.pipe) { o.pipe = L.pipe; o.area = L.area; o.pDesign = L.pDesign; }
      if (L.liftAt) o.lift = L.liftAt(o.t);
      else if (L.liftOf) o.lift = L.liftOf(o.pa, o.pb, o.t);
      if (L.type === 'regulator' && o.pa <= o.pb) o.lift = 0;
      if (L.type === 'burst') o.burst = net.events.some(function (e) { return e.comp === id && e.kind === 'burst' && e.t <= o.t; });
      return o;
    }
    var cn = net.compNodes[id];
    if (cn && cn.main !== undefined) {
      var n = net.nodes[cn.main];
      o.p = at(H.p[cn.main], i); o.T = at(H.T[cn.main], i);
      Object.assign(o, upProps(o.p, o.T));
      o.V = n.V; o.m = o.rho * n.V; o.hA = n.hA; o.Tamb = net.Tamb;
      var s = net.series(id, 'mdot'); o.mdot = s ? at(s, i) : 0;
      if (n.rack) {
        o.bottles = n.bottles; o.m0 = g.density(H.p[cn.main][0], H.T[cn.main][0]) * n.V;
        o.reserve = net.reserve(id, Math.min(i, H.t.length - 1));
        o.events = net.events.filter(function (e) { return (e.kind === 'wideopen' || e.kind === 'unchoke') && e.t <= o.t; });
      }
      return o;
    }
    return null;
  }

  /* ---------------- number formatting for TeX ---------------- */
  function fmt(v, sig) {
    if (!isFinite(v)) return '\u2013';
    if (v === 0) return '0';
    var a = Math.abs(v);
    if (a >= 1e5 || a < 1e-3) {
      var e = Math.floor(Math.log10(a)), m = v / Math.pow(10, e);
      return m.toFixed(Math.max(0, (sig || 4) - 1)).replace(/\.?0+$/, '') + 'e' + e;
    }
    var s = v.toPrecision(sig || 4);
    if (s.indexOf('e') >= 0) s = String(Number(s));
    return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s;
  }
  function n(v, sig) { // a number in TeX
    var s = fmt(v, sig);
    var m = /^(-?[\d.]+)e(-?\d+)$/.exec(s);
    return m ? m[1] + '\\times10^{' + m[2] + '}' : s;
  }
  function sg(v, sig) { return v < 0 ? '-' + n(-v, sig) : '+' + n(v, sig); } // a signed term
  function u(t) { return '\\ \\mathrm{' + t.replace(/ /g, '\\,') + '}'; }

  var GC = U.GC, IN2 = U.IN * U.IN;
  function Rus(gasId) { return U.RU_US / Gas.GAS_DATA[gasId].M; } // ft lbf / (lbm degR)
  function lbms(kgs) { return kgs / U.LBM; }
  function psia(pa) { return pa / U.PSI; }
  function degR(K) { return K * 1.8; }

  /* ---------------- equation blocks ----------------
   * Every equation is written as a stack of short lines (an aligned block) so it fits
   * a phone: the Inspector panel is about 300 px wide on a 375 px screen and on desktop.
   * Widths were checked by typesetting every block (static and live) at the panel font size. */
  function al() { return '\\begin{aligned}' + Array.prototype.join.call(arguments, '\\\\') + '\\end{aligned}'; }
  var CLAMP = 's(z)&=\\min(1,\\max(0,z))';

  function nozzleBlocks(type, P, lv, gasId, CdFixed) {
    var Cd = CdFixed !== undefined ? CdFixed : Comp.orificeCd(P), dIn = P.d, A = Math.PI / 4 * dIn * dIn;
    var out = [];
    var hasLift = type === 'valve' || type === 'check' || type === 'regulator' || type === 'relief' || type === 'burst';
    var x = lv && lv.lift !== undefined ? lv.lift : lv && type === 'burst' ? (lv.burst ? 1 : 0) : 1;
    var lhs = hasLift ? 'C_dA_{\\mathrm{eff}}' : 'C_dA';
    out.push({ title: 'Effective flow area', tex: lhs + '=' + (hasLift ? 'x\\,' : '') + 'C_d\\,\\frac{\\pi d^2}{4}',
      note: '$d$ in inches, area in in². ' + (hasLift ? '$x$ is the opening, 0 to 1 (above).' : ''),
      sub: al(lhs + '&=' + (hasLift ? n(x, 3) + '\\times' : '') + n(Cd, 3) + '\\times\\frac{\\pi\\,(' + n(dIn, 4) + ')^2}{4}', '&=' + n(x * Cd * A, 4) + u('in^2')) });
    var r = lv ? lv.pd / lv.pu : null, rs = lv ? Flow.criticalRatio(lv.kappa) : null;
    out.push({ title: 'Choking: pressure ratio against the critical ratio', tex: al('r&=\\frac{p_d}{p_u}', 'r^*&=\\left(\\frac{2}{\\kappa+1}\\right)^{\\kappa/(\\kappa-1)}', '&\\text{choked if } r\\le r^*'),
      note: '$p_u$, $p_d$ upstream and downstream pressure (psia). $\\kappa$ is the effective isentropic exponent of the gas at the upstream state (1.40 for air at low pressure).',
      sub: lv ? al('r&=\\frac{' + n(psia(lv.pd)) + '}{' + n(psia(lv.pu)) + '}=' + n(r, 3), '\\kappa&=' + n(lv.kappa, 4) + ',\\quad r^*=' + n(rs, 3),
        '&\\Rightarrow\\ \\text{' + (r <= rs ? 'choked' : 'not choked') + '}') : null });
    out.push({ title: 'Mass flow (compressible nozzle)', tex: al('\\dot m&=\\frac{C_dA_{\\mathrm{eff}}\\,p_t}{\\sqrt{T_t}}\\sqrt{\\frac{\\kappa\\,g_c}{Z\\,R}}', '&\\quad\\times M\\left(1+\\frac{\\kappa-1}{2}M^2\\right)^{-\\frac{\\kappa+1}{2(\\kappa-1)}}'),
      note: '$M$ is the Mach number at the throat; $p_t$, $T_t$ the upstream total pressure and temperature (the gas upstream is at rest, so $p_t=p_u$, $T_t=T_u$). $A$ in in², $p_t$ in psia, $R$ in ft·lbf/(lbm·°R), $T_t$ in °R: $\\dot m$ in lbm/s. $g_c=32.174\\ \\mathrm{lbm\\,ft/(lbf\\,s^2)}$ converts pound-force to pound-mass because pressure is in psia and flow in lbm/s; it is not gravity, and in SI it is 1. $Z$ is the real-gas compressibility upstream.' });
    var Rg = Rus(gasId);
    var mdotUS = null, ps = null, Mt = null, kk = null;
    if (lv) {
      ps = Flow.psi(Math.min(1, r), lv.kappa); kk = lv.kappa;
      Mt = r <= rs ? 1 : Math.sqrt(2 / (kk - 1) * (Math.pow(r, -(kk - 1) / kk) - 1));
      mdotUS = x * Cd * A * psia(lv.pu) * Math.sqrt(GC / (lv.Z * Rg * degR(lv.Tu))) * ps;
    }
    out.push({ title: 'Flow function: throat Mach number', tex: al('&\\text{choked, } r\\le r^*:\\quad M=1',
      '&\\text{not choked, } r>r^*:',
      '&M=\\sqrt{\\frac{2}{\\kappa-1}\\left(r^{-\\frac{\\kappa-1}{\\kappa}}-1\\right)}'),
      note: 'Isentropic flow of a perfect gas through a converging nozzle: the throat pressure is $p_d$ until it chokes at $M=1$. Very close to zero pressure difference the solver uses a smooth linear blend so flow can reverse cleanly.', src: [cite('shapiro')],
      sub: lv ? al('M&=' + n(Mt, 4),
        '\\dot m&=\\frac{' + n(x * Cd * A, 4) + '\\times' + n(psia(lv.pu)) + '}{\\sqrt{' + n(degR(lv.Tu)) + '}}',
        '&\\quad\\times\\sqrt{\\frac{' + n(kk, 4) + '\\times32.174}{' + n(lv.Z, 4) + '\\times' + n(Rg, 4) + '}}\\times' + n(ps / Math.sqrt(kk), 4),
        '&=' + n(mdotUS, 4) + u('lbm/s'),
        '&\\text{solver, this step: }' + n(lbms(Math.abs(lv.mdot)), 4) + u('lbm/s')) : null,
      lag: lv && mdotUS > 0 && Math.abs(lbms(Math.abs(lv.mdot)) / mdotUS - 1) > 0.05 ?
        'The two differ because the solver balances mass and energy over each time step, while this line takes the pressures recorded at the end of it. They agree in steady flow; they part most where an opening changes sharply with a fraction of a psi, as in a regulator near shut-off.' : null });
    out.push(scfmBlock(lv ? lv.mdot : null, gasId));
    return out;
  }

  // Valves and regulators are sized by Cv: ISA-75.01.01 / IEC 60534-2-1, compressible flow, in US units.
  function cvBlocks(type, P, lv, gasId) {
    var out = [], Rg = Rus(gasId), reg = type === 'regulator';
    var h = lv && lv.lift !== undefined ? lv.lift : 1;
    var x = lv ? (lv.pu - lv.pd) / lv.pu : null, kap = lv ? lv.kappa : 1.4;
    var Fg = kap / 1.4, xc = Fg * P.xT, xe = lv ? Math.min(x, xc) : null, Y = lv ? 1 - xe / (3 * xc) : null;
    out.push({ title: 'Pressure drop ratio and choking', tex: al('x&=\\frac{p_u-p_d}{p_u}', 'F_{\\gamma}&=\\frac{\\kappa}{1.4}', '&\\text{choked if } x\\ge F_{\\gamma}\\,x_T'),
      note: '$p_u$, $p_d$ upstream and downstream pressure (psia). $x_T$ is the valve\'s pressure drop ratio factor. $\\kappa$ is the effective isentropic exponent of the gas upstream (1.40 for air at low pressure).', src: [cite('isa75'), cite('iec60534')],
      sub: lv ? al('x&=\\frac{' + n(psia(lv.pu)) + '-' + n(psia(lv.pd)) + '}{' + n(psia(lv.pu)) + '}=' + n(x, 3),
        'F_{\\gamma} x_T&=\\frac{' + n(kap, 4) + '}{1.4}\\times' + n(P.xT, 3) + '=' + n(xc, 3), '&\\Rightarrow\\ \\text{' + (x >= xc ? 'choked' : 'not choked') + '}') : null });
    out.push({ title: 'Expansion factor', tex: al('Y&=1-\\frac{x_e}{3\\,F_{\\gamma}\\,x_T}', 'x_e&=\\min(x,\\ F_{\\gamma} x_T)'),
      note: '$Y$ accounts for the gas expanding as it speeds up through the trim. It falls to $2/3$ at choking and stays there.', src: [cite('isa75')],
      sub: lv ? al('Y&=1-\\frac{' + n(xe, 3) + '}{3\\times' + n(xc, 3) + '}=' + n(Y, 4)) : null });
    out.push({ title: 'Mass flow through a valve rated by $C_v$', tex: al('\\dot m&=\\frac{N_6}{3600}\\,h\\,C_v\\,Y\\sqrt{x_e\\,p_u\\,\\rho_u}', '\\rho_u&=\\frac{144\\,p_u}{Z\\,R\\,T_u}'),
      note: '$N_6=63.3$ for flow in lbm/h, $p$ in psia and $\\rho$ in lbm/ft³; dividing by 3600 gives $\\dot m$ in lbm/s. $C_v$ is the rated flow coefficient' + (reg ? ' at full open' : '') + ', $h$ the opening (above). $R$ in ft·lbf/(lbm·°R), $T_u$ in °R, $Z$ the real-gas compressibility upstream. The game takes flow as proportional to opening (a linear trim). Very close to zero pressure difference the solver blends to a straight line so flow can reverse cleanly.',
      src: [cite('isa75')] });
    if (lv) {
      var rho = 144 * psia(lv.pu) / (lv.Z * Rg * degR(lv.Tu));
      var mUS = 63.3 / 3600 * h * P.Cv * Y * Math.sqrt(xe * psia(lv.pu) * rho);
      if (reg && lv.pa <= lv.pb) mUS = 0;
      out[out.length - 1].sub = al('\\rho_u&=\\frac{144\\times' + n(psia(lv.pu)) + '}{' + n(lv.Z, 4) + '\\times' + n(Rg, 4) + '\\times' + n(degR(lv.Tu)) + '}=' + n(rho, 4) + u('lbm/ft^3'),
        '\\dot m&=\\frac{63.3}{3600}\\times' + n(h, 3) + '\\times' + n(P.Cv, 4) + '\\times' + n(Y, 4),
        '&\\quad\\times\\sqrt{' + n(xe, 3) + '\\times' + n(psia(lv.pu)) + '\\times' + n(rho, 4) + '}',
        '&=' + n(mUS, 4) + u('lbm/s'),
        '&\\text{solver, this step: }' + n(lbms(Math.abs(lv.mdot)), 4) + u('lbm/s'));
      if (mUS > 0 && Math.abs(lbms(Math.abs(lv.mdot)) / mUS - 1) > 0.05) out[out.length - 1].lag =
        'The two differ because the solver balances mass and energy over each time step, while this line takes the pressures recorded at the end of it. They agree in steady flow; they part most where an opening changes sharply with a fraction of a psi, as in a regulator near shut-off.';
    }
    var eq = Comp.cvEquivalent(P.Cv, P.xT, kap);
    out.push({ title: 'Equivalent orifice', tex: al('C_dA&=\\frac{63.3\\times 12}{3600}\\,C_v\\,\\frac{\\frac{2}{3}\\sqrt{F_{\\gamma} x_T}}{\\psi^*(\\kappa)\\sqrt{g_c}}', '\\psi^*&=\\sqrt{\\kappa}\\left(\\frac{2}{\\kappa+1}\\right)^{\\frac{\\kappa+1}{2(\\kappa-1)}}'),
      note: 'The nozzle area, in in², that passes the same choked flow as this $C_v$. Set the choked valve flow equal to the choked nozzle flow $\\dot m=C_dA\\,p_u\\sqrt{g_c/(Z R T_u)}\\,\\psi^*$ and solve for $C_dA$. Unchoked, the valve passes somewhat less than that nozzle would, as real valves do. $g_c=32.174$.', src: [cite('isa75'), cite('shapiro')],
      sub: al('C_dA&=' + n(eq.CdA, 4) + u('in^2'), '&=\\text{a } ' + n(eq.d, 4) + u('in') + '\\text{ bore at } C_d=0.8') });
    out.push(scfmBlock(lv ? lv.mdot : null, gasId));
    return out;
  }

  // Rated relieving capacity (air, at 10 % overpressure) as a flow area, and the check on it.
  function reliefRating(P, lv) {
    var qr = Comp.reliefQr(P), eq = Comp.reliefEquivalent(qr, P.set), p1 = 1.1 * P.set;
    var w = U.scfmToKgs(qr, 'air') / U.LBM;
    var b = { title: 'Rated relieving capacity as a flow area',
      tex: al('p_1&=1.10\\,p_{set}', '\\dot m_r&=\\frac{\\rho_{s,air}\\,Q_r}{60}', 'C_dA&=\\frac{\\dot m_r}{p_1\\,\\psi^*\\sqrt{g_c/(Z R_{air}T_s)}}', '&\\text{rating met while } p_{in}\\le p_1'),
      note: '$Q_r$ is the rated capacity in scfm of air (14.696 psia, 60 °F), stamped at 10 % overpressure. $C_dA$ is the area that passes exactly that much air choked from $p_1$ at 60 °F, with $Z$ and $\\kappa$ of air from the game\'s real-gas model ($\\psi^*\\approx0.685$ at $\\kappa\\approx1.4$): $R_{air}=53.35\\ \\mathrm{ft\\,lbf/(lbm\\,{}^{\\circ}R)}$, $\\rho_{s,air}=0.0764\\ \\mathrm{lbm/ft^3}$, $g_c=32.174$. The same area is used for every gas. If more flows in than the valve can pass, its inlet climbs past $p_1$: the rating is exceeded.',
      src: [cite('kunkle'), cite('fike'), cite('shapiro')],
      sub: null };
    var lines = ['p_1&=1.1\\times' + n(P.set) + '=' + n(p1, 4) + u('psia'), '\\dot m_r&=' + n(w, 4) + u('lbm/s'),
      'C_dA&=' + n(eq.CdA, 4) + u('in^2'), '&=\\text{a } ' + n(eq.d, 4) + u('in') + '\\text{ bore at } C_d=0.8'];
    if (lv) lines.push('p_{in}&=' + n(psia(lv.pa)) + u('psia') + (psia(lv.pa) > p1 ? '>p_1:\\ \\text{over its rating}' : '\\le p_1'));
    b.sub = al.apply(null, lines);
    return b;
  }

  function scfmBlock(mdot, gasId) {
    var rs = U.rhoStd(gasId) / U.LBM * U.FT3;
    var b = { title: 'Standard flow', tex: al('Q_s&=\\frac{60\\,\\dot m}{\\rho_s}', '\\rho_s&=\\frac{144\\,p_s}{Z_s R\\,T_s}'),
      note: '$Q_s$ in scfm (standard ft³/min) with $\\dot m$ in lbm/s. Standard conditions $p_s=14.696\\ \\mathrm{psia}$, $T_s=60\\,{}^{\\circ}\\mathrm{F}=519.67\\,{}^{\\circ}\\mathrm{R}$; $Z_s$ from the equation of state. For this gas $\\rho_s=' + fmt(rs, 4) + '\\ \\mathrm{lbm/ft^3}$.' };
    if (mdot !== null && mdot !== undefined) {
      var m = lbms(Math.abs(mdot));
      b.sub = al('Q_s&=\\frac{60\\times' + n(m, 4) + '}{' + n(rs, 4) + '}', '&=' + n(60 * m / rs, 4) + u('scfm'));
    }
    return b;
  }

  function openingBlock(type, P, lv) {
    var clampNote = '$s$ clamps to 0-1, with its corners slightly rounded so the solver never meets a kink.';
    if (type === 'valve') return { title: 'Opening against time', tex: al('h(t)&=h_0+(h_1-h_0)\\,s\\!\\left(\\frac{t-t_a}{t_s}\\right)', CLAMP),
      note: '$h$ is the opening, 0 shut to 1 full open. $h_0=1$ if initially open, else $0$; $h_1=1-h_0$; $t_a$ actuation time, $t_s$ stroke time. Here $s$ is a plain linear ramp, clamped to 0-1.',
      sub: lv ? al('t&=' + n(lv.t) + u('s'), 'h&=' + n(lv.lift, 3)) : al('t_a&=' + n(P.tAct) + u('s'), 't_s&=' + n(P.stroke) + u('s')) };
    if (type === 'check') {
      var b = Math.max(0.25 * P.crack, 2000 / U.PSI);
      return { title: 'Opening of a check valve', tex: al('x&=s\\!\\left(\\frac{\\Delta p-\\Delta p_{crack}}{b}\\right)', 'b&=\\max(0.25\\,\\Delta p_{crack},\\ 0.29)', CLAMP),
        note: '$\\Delta p=p_{in}-p_{out}$ in psi; $b$ is the extra pressure difference for full lift, in psi. ' + clampNote,
        sub: lv ? al('x&=s\\!\\left(\\frac{' + n(psia(lv.pa - lv.pb), 4) + '-' + n(P.crack) + '}{' + n(b, 3) + '}\\right)', '&=' + n(lv.lift === undefined ? 0 : lv.lift, 3)) : null };
    }
    if (type === 'regulator') return { title: 'Opening of a pressure-reducing regulator', tex: al('h&=s\\!\\left(\\frac{p_{set}-p_{out}}{\\delta\\,p_{set}}\\right)', CLAMP),
      note: '$h$ is the opening, 0 to 1. $\\delta$ is the droop at full open (fraction). The outlet sits $\\delta\\,p_{set}$ below set at full flow. ' + clampNote + (P.failOpenAt !== undefined ? ' Scripted fault: $h=1$ from $t=' + P.failOpenAt + '\\ \\mathrm{s}$.' : ''),
      sub: lv ? al('h&=s\\!\\left(\\frac{' + n(P.set) + '-' + n(psia(lv.pb)) + '}{' + n(Comp.REG_DROOP, 3) + '\\times' + n(P.set) + '}\\right)', '&=' + n(lv.lift, 3)) : null };
    if (type === 'relief') return { title: 'Opening of a relief valve', tex: al('x&=s\\!\\left(\\frac{p_{in}-p_{set}}{0.10\\,p_{set}}\\right)', CLAMP),
      note: 'Shut below set, fully open at 10 % overpressure. A real valve also reseats lower (blowdown); the game has none. ' + clampNote,
      sub: lv ? al('x&=s\\!\\left(\\frac{' + n(psia(lv.pa)) + '-' + n(P.set) + '}{' + n(0.1 * P.set, 4) + '}\\right)', '&=' + n(lv.lift, 3)) : null };
    if (type === 'burst') return { title: 'Rupture', tex: al('x&=0\\ \\text{ until } p_{in}-p_{out}\\ge\\Delta p_{burst}', 'x&=1\\ \\text{ from then on}'),
      note: 'The disc ruptures once and stays open.', sub: lv ? 'x=' + (lv.burst ? '1\\ (\\text{ruptured})' : '0\\ (\\text{intact})') : null };
    return null;
  }

  function pipeBlocks(P, lv, gasId) {
    var out = [], Rg = Rus(gasId);
    var Dft = P.D / 12, LftV = P.L, epsD = P.eps / P.D; // the length is in ft
    var Aft = Math.PI / 4 * Dft * Dft;
    var m = lv ? lbms(Math.abs(lv.mdot)) : null, G = lv ? m / Aft : null;
    var mu = lv ? lv.mu / U.LBM * U.FT : null; // lbm/(ft s)
    var Re = lv ? G * Dft / mu : null;
    var f = lv ? Flow.frictionFactor(Re, epsD) : null;
    var still = lv && m < 1e-6; // no flow: friction, the pipe balance and velocity have nothing to show
    out.push({ title: 'Reynolds number', tex: 'Re=\\frac{G\\,D}{\\mu}=\\frac{4\\,\\dot m}{\\pi D\\,\\mu}',
      note: '$G=\\dot m/A$ mass flux (lbm/(ft²·s)), $D$ in ft, $\\mu$ in lbm/(ft·s) from Sutherland\'s law at the inlet temperature.',
      sub: lv ? al('Re&=\\frac{4\\times' + n(m, 4) + '}{\\pi\\times' + n(Dft, 4) + '\\times' + n(mu, 4) + '}', '&=' + n(Re, 4)) : null });
    out.push({ title: 'Darcy friction factor', tex: al('&\\text{laminar, } Re\\le 2000:\\quad f=\\frac{64}{Re}',
      '&\\text{turbulent, } Re\\ge 4000 \\text{ (Haaland):}',
      '&\\frac{1}{\\sqrt f}=-1.8\\log_{10}\\!\\left[\\left(\\frac{\\varepsilon/D}{3.7}\\right)^{1.11}\\!+\\frac{6.9}{Re}\\right]'),
      note: 'Laminar Hagen-Poiseuille and the Haaland fit to Colebrook. Between $Re=2000$ and $4000$ the two are blended smoothly.', src: [cite('haaland')],
      sub: lv ? al('\\varepsilon/D&=\\frac{' + n(P.eps, 3) + u('in') + '}{' + n(P.D, 4) + u('in') + '}=' + n(epsD, 3), still ? '&\\text{no flow, so no } f' : 'f&=' + n(f, 4)) : '\\varepsilon/D=' + n(epsD, 3) });
    var Kt = lv ? f * LftV / Dft + P.K + 1 : null;
    var xc = lv ? Flow.chokeRatio(Kt) : null, chk = lv ? lv.pd < lv.pu / xc : false;
    var p1 = lv ? psia(lv.pu) * 144 : null, p2 = lv ? psia(chk ? lv.pu / xc : lv.pd) * 144 : null;
    var rhs = lv ? G * G * lv.Z * Rg * degR(lv.Tu) / GC * (Kt + 2 * Math.log(p1 / p2)) : null;
    out.push({ title: 'Isothermal compressible pipe flow', tex: al('p_1^2-p_2^2&=\\frac{G^2\\,Z R\\,T}{g_c}', '&\\quad\\times\\left[f\\frac{L}{D}+K+1+2\\ln\\frac{p_1}{p_2}\\right]'),
      note: '$p$ in lbf/ft² (psia $\\times144$), $G$ in lbm/(ft²·s), $R$ in ft·lbf/(lbm·°R), $T$ in °R, $g_c=32.174$. $K$ is the fittings loss; the $+1$ is the velocity head spent accelerating gas out of the upstream volume.' + (chk ? ' The pipe is choked now, so $p_2$ here is the choked exit pressure $p_2^*$ (below).' : ''), src: [cite('crane'), cite('shapiro')],
      sub: still ? al('\\dot m&=0\\ \\text{(no flow)}', '&\\Rightarrow\\ p_1=p_2') : lv ? al('\\text{left: }&(' + n(p1, 5) + ')^2-(' + n(p2, 5) + ')^2', '&=' + n(p1 * p1 - p2 * p2, 4),
        '\\text{right: }&\\frac{(' + n(G, 4) + ')^2\\times' + n(lv.Z, 4) + '\\times' + n(Rg, 4) + '}{32.174}',
        '&\\quad\\times' + n(degR(lv.Tu)),
        '&\\quad\\times\\left[' + n(f * LftV / Dft, 4) + '+' + n(P.K, 3) + '+1' + sg(2 * Math.log(p1 / p2), 4) + '\\right]', '&=' + n(rhs, 4)) : null,
      lag: lv && !still && Math.abs((p1 * p1 - p2 * p2) / rhs - 1) > 0.05 ?
        'The two sides differ because the solver balances mass and energy over each time step, while this line takes the pressures recorded at the end of it. They agree in steady flow; they part most in a long line that is still packing, where a fraction of a psi changes the flow.' : null });
    out.push({ title: 'Friction choking', tex: al('K_t+2\\ln X&=X^2-1', 'K_t&=f\\frac{L}{D}+K+1', 'p_2^*&=\\frac{p_1}{X}'),
      note: 'If the downstream pressure is below $p_2^*$, the pipe exit chokes: the exit stays at $p_2^*$ and the flow stops depending on what is downstream.',
      sub: still ? '\\text{no flow}' : lv ? al('K_t&=' + n(Kt, 4) + ',\\quad X=' + n(xc, 4), 'p_2^*&=' + n(psia(lv.pu) / xc) + u('psia'), '&\\Rightarrow\\ \\text{' + (chk ? 'choked' : 'not choked') + '}') : null });
    if (lv) {
      var rhoUS = lv.rho / U.LBM * U.FT3, V = G / rhoUS, c = lv.c / 0.3048;
      out.push({ title: 'Inlet velocity and Mach number', tex: 'V=\\frac{G}{\\rho},\\qquad M=\\frac{V}{c}',
        sub: still ? 'V=0,\\qquad M=0' : al('V&=\\frac{' + n(G, 4) + '}{' + n(rhoUS, 4) + '}=' + n(V, 4) + u('ft/s'), 'M&=\\frac{' + n(V, 4) + '}{' + n(c, 4) + '}=' + n(V / c, 3)) });
    }
    if (Comp.isRated(P)) {
      var S = Comp.GRADES[P.grade].smys, OD = P.D + 2 * P.t, Pd = Comp.designPressure(P);
      out.push({ title: 'ASME B31.8 design pressure', tex: 'P=\\frac{2\\,S\\,t}{D_o}\\,F\\,E\\,T',
        note: '$S$ = SMYS (psi), $t$ wall, $D_o=D+2t$ outside diameter (same length unit), so $P$ is in psig. $E=1$. $T=1$ at or below 250 °F; above that Table 841.1.8-1 derates it (0.967 at 300 °F down to 0.867 at 450 °F), and a test derates the pipe for the hottest gas that can reach it.', src: [cite('b318'), cite('api5l')],
        sub: al('P&=\\frac{2\\times' + n(S) + '\\times' + n(P.t) + '}{' + n(OD, 4) + '}\\times' + P.F, '&=' + n(Pd, 4) + u('psig'), '&=' + n(Pd + U.P_ATM_PSIA, 4) + u('psia')) });
    }
    out.push(scfmBlock(lv ? lv.mdot : null, gasId));
    return out;
  }

  function tankBlocks(P, lv, gasId) {
    var Vft = P.V, D = Math.cbrt(4 * Vft / (3 * Math.PI)), Aw = 3.5 * Math.PI * D * D;
    var hc = 20 * 0.17611; // Btu/(h ft2 degR)
    var heatSub = [ 'V&=' + n(Vft, 4) + u('ft^3') + ',\\quad D=' + n(D, 4) + u('ft'), 'A_w&=' + n(Aw, 4) + u('ft^2') ];
    if (lv && P.heat !== 'adiabatic') heatSub.push('\\dot Q&=' + n(hc, 3) + '\\times' + n(Aw, 4) + '\\times(' + n(degR(lv.Tamb)) + '-' + n(degR(lv.T)) + ')',
      '&=' + n(hc * Aw * (degR(lv.Tamb) - degR(lv.T)), 4) + u('Btu/h'));
    return [
      { title: 'Mass balance', tex: '\\frac{dm}{dt}=\\sum\\dot m_{in}-\\sum\\dot m_{out}',
        sub: lv ? al('m&=' + n(lv.m / U.LBM, 4) + u('lbm'), '\\frac{dm}{dt}&=' + n(lbms(lv.mdot), 4) + u('lbm/s')) : null },
      { title: 'Energy balance (first law, open system)', tex: al('\\frac{d(m\\,u)}{dt}&=\\sum\\dot m_{in}h_{in}', '&\\quad-\\sum\\dot m_{out}\\,h+\\dot Q'),
        note: '$u$, $h$ from the Peng-Robinson model. Filling compresses the gas already inside, so an adiabatic fill heats the vessel; throttling into it is isenthalpic.' },
      { title: 'Wall heat transfer', tex: al('\\dot Q&=h_c A_w\\,(T_{amb}-T)', 'A_w&=3.5\\,\\pi D^2', 'D&=\\left(\\frac{4V}{3\\pi}\\right)^{1/3}'),
        note: P.heat === 'adiabatic' ? 'This tank is set adiabatic: $\\dot Q=0$.' : '$h_c=20\\ \\mathrm{W/(m^2\\,K)}=3.52\\ \\mathrm{Btu/(h\\,ft^2\\,{}^{\\circ}R)}$; wall held at the 528 °R ambient.',
        sub: al.apply(null, heatSub) },
      { title: 'State of the gas', tex: al('p&=\\frac{RT}{v-b}-\\frac{a\\,\\alpha(T)}{v^2+2bv-b^2}', 'v&=\\frac{V}{m},\\qquad Z=\\frac{pv}{RT}'),
        src: [cite('pr')],
        sub: lv ? al('p&=' + n(psia(lv.p)) + u('psia') + ',\\quad T=' + n(degR(lv.T)) + u('^{\\circ}R'), '\\rho&=' + n(lv.rho / U.LBM * U.FT3, 4) + u('lbm/ft^3') + ',\\quad Z=' + n(lv.Z, 4)) : null },
      { title: 'Rating check', tex: 'p\\le \\mathrm{MAWP}', sub: al('\\mathrm{MAWP}&=' + n(P.mawp) + u('psia')).replace('\\end{aligned}', lv ? '\\\\p&=' + n(psia(lv.p)) + u('psia') + '\\end{aligned}' : '\\end{aligned}') }
    ];
  }

  // K-bottle rack: real-gas inventory in scf, what is usable, and the blowdown balances.
  function rackBlocks(P, lv, gasId) {
    var g = Gas.gas(gasId), nb = Math.max(1, Math.round(P.n)), Vw = P.Vw, V = nb * Vw;
    var rs = U.rhoStd(gasId) / U.LBM * U.FT3, K0 = P.T0 / 1.8;
    var rho0 = g.density(P.p0 * U.PSI, K0), Z0 = g.state(K0, rho0).Z, r0 = rho0 / U.LBM * U.FT3, m0 = r0 * V;
    var Ab = Comp.bottleArea() / (U.FT * U.FT), hc = 20 * 0.17611, out = [];
    out.push({ title: 'Gas in the rack at fill', tex: al('m_0&=\\rho(p_0,T_0)\\;n\\,V_w', 'V_{s0}&=\\frac{m_0}{\\rho_s}'),
      note: '$\\rho$ from the Peng-Robinson equation of state at the fill pressure and temperature, so compressibility $Z$ is included ($Z>1$ for helium at 2280 psia). $V_w$ is the water volume of one bottle in ft³; $V_s$ is in scf at 14.696 psia and 60 °F.', src: [cite('pr'), cite('airgasK'), cite('cfr171')],
      sub: al('\\rho_0&=\\rho(' + n(P.p0, 5) + u('psia') + ',\\ ' + n(P.T0, 5) + u('^{\\circ}R') + ')', '&=' + n(r0, 4) + u('lbm/ft^3') + ',\\quad Z=' + n(Z0, 4),
        'm_0&=' + n(r0, 4) + '\\times' + nb + '\\times' + n(Vw, 4), '&=' + n(m0, 4) + u('lbm'), 'V_{s0}&=\\frac{' + n(m0, 4) + '}{' + n(rs, 4) + '}=' + n(m0 / rs, 4) + u('scf')) });
    var rv = lv && lv.reserve;
    out.push({ title: 'Gas left now', tex: al('m&=\\rho(p,T)\\;n\\,V_w', 'V_s&=\\frac{m}{\\rho_s}'),
      note: 'The rack cools as it blows down, so the same pressure holds more gas than it would at fill temperature.',
      sub: lv ? al('t&=' + n(lv.t) + u('s'), 'p&=' + n(psia(lv.p)) + u('psia') + ',\\ T=' + n(degR(lv.T)) + u('^{\\circ}R'),
        'm&=' + n(lv.rho / U.LBM * U.FT3, 4) + '\\times' + n(V, 4) + '=' + n(lv.m / U.LBM, 4) + u('lbm'), 'V_s&=' + n(lv.m / U.LBM / rs, 4) + u('scf')) : null });
    out.push({ title: 'Usable gas', tex: al('m_{use}&=n\\,V_w\\big[\\rho(p,T)', '&\\qquad-\\rho(p_{need},T)\\big]', 'p_{need}&=\\max\\,(p_{in,need}+\\Delta p_{line})'),
      note: '$p_{need}$ is the rack pressure below which the parts downstream are no longer supplied (see the two need equations below). The max runs over the first regulator, orifice or open valve on each line out of the rack; $\\Delta p_{line}$ is the loss from the rack to it.',
      sub: rv && rv.pNeed !== null ? al('p_{need}&=' + n(psia(rv.pNeed)) + u('psia'), 'm_{use}&=' + n(lbms(rv.usable), 4) + u('lbm'), 'V_{s,use}&=' + n(lbms(rv.usable) / rs, 4) + u('scf')) :
        rv ? '\\text{no flow out: all of it is usable}' : null });
    out.push({ title: 'Need of a regulator', tex: al('&\\text{wide open, outlet at}', 'p_{out}&=p_{set}(1-\\delta)', 'W&=N_6\\,C_v\\,Y\\sqrt{x\\,p_{in}\\,\\rho_{in}}', 'x&=\\frac{p_{in}-p_{out}}{p_{in}}'),
      note: 'Solved for $p_{in}$ at the present flow, with the regulator\'s $C_v$ and $x_T$ ($Y$ and the choking limit as in the regulator\'s own equations). Below it the regulator is wide open and its outlet falls with the rack: it has stopped regulating. $W$ in lb/h, $p$ in psia, $\\rho$ in lbm/ft³, $N_6=63.3$.', src: [cite('isa75')] });
    out.push({ title: 'Need of a choked restriction', tex: al('p_{in}&\\ge\\frac{p_{out}}{r^*}', 'r^*&=\\left(\\frac{2}{\\kappa+1}\\right)^{\\kappa/(\\kappa-1)}'),
      note: 'Below this the orifice or valve unchokes and its flow starts to follow the downstream pressure.' });
    var ev = lv && lv.events && lv.events.length ? lv.events : null;
    if (ev) out.push({ title: 'What happened', tex: al.apply(null, ev.map(function (e) {
      return '&\\text{' + e.comp + (e.kind === 'wideopen' ? ' wide open' : ' unchoked') + ' at ' + fmt(e.t, 4) + ' s}';
    })), note: 'Logged once each: the first time the part had been regulating (or choked) for half a second and then lost it.' });
    out.push({ title: 'Mass and energy balance', tex: al('\\frac{dm}{dt}&=-\\sum\\dot m_{out}', '\\frac{d(m\\,u)}{dt}&=-\\sum\\dot m_{out}\\,h+\\dot Q'),
      note: '$u$, $h$ from the Peng-Robinson model. Each pound that leaves carries its enthalpy with it, so the gas left behind expands and cools.',
      sub: lv ? al('\\dot m_{out}&=' + n(lbms(lv.mdot), 4) + u('lbm/s'), '&=' + n(60 * lbms(lv.mdot) / rs, 4) + u('scfm')) : null });
    out.push({ title: 'Wall heat transfer', tex: al('\\dot Q&=h_c A_w\\,(T_{amb}-T)', 'A_w&=n\\left(\\pi D H+\\frac{\\pi D^2}{2}\\right)'),
      note: P.heat === 'adiabatic' ? 'This rack is set adiabatic: $\\dot Q=0$.' : '$h_c=3.52\\ \\mathrm{Btu/(h\\,ft^2\\,{}^{\\circ}R)}$ ($20\\ \\mathrm{W/(m^2\\,K)}$), $D=9\\ \\mathrm{in}$, $H=51\\ \\mathrm{in}$, wall at the 528 °R ambient.',
      sub: lv && P.heat !== 'adiabatic' ? al('A_w&=' + nb + '\\times' + n(Ab, 4) + '=' + n(nb * Ab, 4) + u('ft^2'), '\\dot Q&=' + n(hc, 3) + '\\times' + n(nb * Ab, 4) + '\\times(' + n(degR(lv.Tamb)) + '-' + n(degR(lv.T)) + ')', '&=' + n(hc * nb * Ab * (degR(lv.Tamb) - degR(lv.T)), 4) + u('Btu/h')) : 'A_w=' + n(nb * Ab, 4) + u('ft^2') });
    return out;
  }

  function equations(type, params, lv, gasId) {
    gasId = gasId || 'air';
    var P = Object.assign(Comp.defaults(type), type === 'regulator' ? { xT: Comp.REG_XT } : {}, params || {});
    if (type === 'pipe' || type === 'line') return pipeBlocks(P, lv, gasId);
    if (type === 'tank') return tankBlocks(P, lv, gasId);
    if (type === 'rack') return rackBlocks(P, lv, gasId);
    if (type === 'supply') return [
      { title: 'Fixed supply', tex: 'p=p_{set},\\qquad T=T_{set}', note: 'An infinite reservoir: its pressure and temperature never change.', sub: al('p&=' + n(P.p) + u('psia'), 'T&=' + n(P.T) + u('^{\\circ}R') + '=' + n(U.rToF(P.T), 3) + u('^{\\circ}F')) },
      { title: 'Flow out', tex: '\\dot m_{out}=\\sum_{\\text{lines}}\\dot m', sub: lv ? '\\dot m_{out}=' + n(lbms(lv.mdot), 4) + u('lbm/s') : null },
      scfmBlock(lv ? lv.mdot : null, gasId)];
    if (type === 'vent') return [
      { title: 'Fixed back pressure', tex: 'p=p_{back}', note: 'Gas arriving is mixed into an infinite atmosphere at 528 °R.', sub: 'p=' + n(P.p, 5) + u('psia') },
      { title: 'Flow in', tex: '\\dot m_{in}=\\sum_{\\text{lines}}\\dot m', sub: lv ? '\\dot m_{in}=' + n(lbms(lv.mdot), 4) + u('lbm/s') : null },
      scfmBlock(lv ? lv.mdot : null, gasId)];
    if (type === 'junction') return [
      { title: 'Conservation of mass at the tee', tex: al('C\\,\\frac{dp}{dt}&=\\sum\\dot m', 'C&=V\\left(\\frac{\\partial\\rho}{\\partial p}\\right)_T'), note: 'With its tiny volume the tee settles almost at once, so in steady flow $\\sum\\dot m=0$.' }];
    if (type === 'pt') return [
      { title: 'Pressure reading', tex: al('\\text{at a node: }&p_{PT}=p', '\\text{on a pipe: }&p_{PT}=\\sqrt{\\frac{p_1^2+p_2^2}{2}}'), note: 'Absolute pressure in psia. On a pipe: mid-length of an isothermal friction profile.' }];
    if (type === 'tc') return [{ title: 'Temperature reading', tex: al('\\text{at a node: }&T_{TC}=T', '\\text{on a pipe: }&T_{TC}=T_{\\text{inlet}}'), note: 'In °R; $^{\\circ}\\mathrm{F}={}^{\\circ}\\mathrm{R}-459.67$.' }];
    if (type === 'fm') return [scfmBlock(null, gasId)];
    var CdFixed = { check: 0.8, relief: 0.8, cooler: 0.9, burst: 0.7 }[type];
    var out = [];
    var op = openingBlock(type, P, lv);
    if (op) out.push(op);
    if (type === 'relief') { out.push(reliefRating(P, lv)); P = Object.assign({}, P, { d: Comp.reliefEquivalent(Comp.reliefQr(P), P.set).d }); }
    out = out.concat(type === 'valve' || type === 'regulator' ? cvBlocks(type, P, lv, gasId) : nozzleBlocks(type, P, lv, gasId, CdFixed));
    if (type === 'cooler') out.push({ title: 'Heat exchanger outlet', tex: al('T_{out}&=T_{set}', 'h_{out}&=h(p_{out},T_{set})', '\\dot Q&=\\dot m\\,(h_{out}-h_{in})'), note: 'Forward flow leaves at the set temperature whatever the duty.', sub: 'T_{set}=' + n(P.Tout) + u('^{\\circ}R') + '=' + n(U.rToF(P.Tout), 3) + u('^{\\circ}F') });
    return out;
  }

  /* ---------- readable fallback when KaTeX cannot load ---------- */
  // Turns the TeX used here into plain Unicode lines, e.g. "ṁ/(C_d A) = p₀ √(g_c/(Z R T₀)) ψ*(κ)".
  var SYM = { frac: null, times: '×', cdot: '·', kappa: 'κ', rho: 'ρ', pi: 'π', psi: 'ψ', mu: 'μ', Delta: 'Δ', delta: 'δ',
    varepsilon: 'ε', epsilon: 'ε', alpha: 'α', beta: 'β', gamma: 'γ', omega: 'ω', lambda: 'λ', sigma: 'σ', theta: 'θ', tau: 'τ',
    eta: 'η', nu: 'ν', phi: 'φ', partial: '∂', sum: 'Σ', le: '≤', ge: '≥', approx: '≈', Rightarrow: '⇒', to: '→', pm: '±',
    infty: '∞', circ: '°', big: '', ln: 'ln', log: 'log', max: 'max', min: 'min', quad: '  ', qquad: '    ', left: '', right: '' };
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '+': '⁺', '*': '*', '°': '°', 'n': 'ⁿ' };
  var SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };
  function group(s, i) { // the {...} group or single character starting at s[i]; returns [text, next index]
    while (s[i] === ' ') i++;
    if (s[i] === '\\') { var c = /^\\([a-zA-Z]+|.)/.exec(s.slice(i)); if (c) return [c[0], i + c[0].length]; }
    if (s[i] !== '{') return [s[i] || '', i + 1];
    for (var d = 0, j = i; j < s.length; j++) {
      if (s[j] === '{') d++;
      else if (s[j] === '}' && --d === 0) return [s.slice(i + 1, j), j + 1];
    }
    return [s.slice(i + 1), s.length];
  }
  function script(t, map, mark) {
    var all = t.split('').every(function (c) { return map[c]; });
    if (all) return t.split('').map(function (c) { return map[c]; }).join('');
    return mark + (t.length > 1 ? '(' + t + ')' : t);
  }
  function wrap(t) { return /^[\w.̇̄Ͱ-Ͽ⁰-₟]+$/.test(t) ? t : '(' + t + ')'; }
  function plain(s) {
    var out = '', i = 0, g, g2;
    while (i < s.length) {
      var c = s[i];
      if (c === '\\') {
        var m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i)), cmd = m[1];
        i += m[0].length;
        if (cmd === 'frac') { g = group(s, i); g2 = group(s, g[1]); i = g2[1]; out += wrap(plain(g[0])) + '/' + wrap(plain(g2[0])); }
        else if (cmd === 'sqrt') { g = group(s, i); i = g[1]; out += '√' + wrap(plain(g[0])); }
        else if (cmd === 'dot' || cmd === 'bar') { g = group(s, i); i = g[1]; out += plain(g[0]) + (cmd === 'dot' ? '̇' : '̄'); }
        else if (cmd === 'text' || cmd === 'mathrm' || cmd === 'mathit' || cmd === 'operatorname') { g = group(s, i); i = g[1]; out += plain(g[0]); }
        else if (cmd === 'begin' || cmd === 'end') { i = group(s, i)[1]; }
        else if (cmd === '\\') out += '\n';
        else if (cmd === ',' || cmd === ';' || cmd === ':' || cmd === ' ' || cmd === '!') out += cmd === '!' ? '' : ' ';
        else if (cmd === '{' || cmd === '}' || cmd === '%' || cmd === '&' || cmd === '_') out += cmd;
        else if (SYM[cmd] !== undefined && SYM[cmd] !== null) out += SYM[cmd] + (/^[a-z]{2,}$/.test(SYM[cmd]) ? ' ' : '');
        else out += cmd;
      } else if (c === '^' || c === '_') {
        g = group(s, i + 1); i = g[1];
        out += script(plain(g[0]).replace(/\s+/g, ''), c === '^' ? SUP : SUB, c);
      } else if (c === '{' || c === '}' || c === '&') { i++; }
      else if (c === '~') { out += ' '; i++; }
      else { out += c; i++; }
    }
    return out;
  }
  function toText(tex) {
    return plain(String(tex)).replace(/ṁ|ṁ/g, 'ṁ').split('\n')
      .map(function (l) { return l.replace(/[ \t]+/g, ' ').replace(/\s*([=≈≤≥×])\s*/g, ' $1 ').replace(/\( /g, '(').replace(/ \)/g, ')').trim(); })
      .filter(Boolean).join('\n');
  }

  // Prose may carry inline math between $...$ (TeX). parts() splits it, inline() gives
  // the plain-text reading used when KaTeX is not loaded (and by the tests).
  function parts(str) {
    return String(str).split(/(\$[^$]+\$)/).filter(function (x) { return x !== ''; }).map(function (x) {
      return x.length > 2 && x[0] === '$' && x[x.length - 1] === '$' ? { tex: x.slice(1, -1) } : { text: x };
    });
  }
  function inline(str) {
    return parts(str).map(function (x) { return x.text !== undefined ? x.text : toText(x.tex).replace(/\n/g, ' '); }).join('');
  }

  var LABELS = { source: 'Checked against source', book: 'Standard value (cited)', game: 'Game assumption', input: 'Starting value for you to set' };

  var api = { SRC: SRC, cite: cite, defaults: defaults, equations: equations, gasInfo: gasInfo, liveFor: liveFor, LABELS: LABELS, DEFAULTS: DEFAULTS, fmt: fmt,
    tex: { al: al, n: n, u: u, sg: sg, toText: toText, parts: parts, inline: inline } };
  if (isNode) module.exports = api;
  else root.GSRef = api;
})(this);
