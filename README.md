# Manifold: a pressurized gas system lab

Build gas systems from supplies, K-bottle racks, tanks, pipes, orifices, valves, regulators, relief
valves, check valves, burst discs and heat exchangers, then run a **test**: a transient
simulation with real-gas properties. Missions set engineering objectives (hold a
pressure, deliver a mass flow, fill a vessel in time without overheating it, survive a
regulator failure) and a budget; a free-build sandbox lets you try anything.

**Play it here: https://arefabdala.github.io/gas-dynamics-game/**

Desktop and phones are supported. To run it offline, open `index.html` in a browser (no build step).

## Units

Everything you see and type is in US gas units: pressures in **psia** (psi for a
difference, psig for gauge, as in the B31 Codes), temperatures in **°R** (°F + 459.67) and
gas flow in **scfm**, standard cubic feet per minute at **14.696 psia and 60 °F
(519.67 °R)**. Diameters and wall thicknesses are in **inches**, pipe roughness in inches,
pipe lengths in **ft**, and volumes (tanks and the K-bottle rack's water volume) in **ft³**.
Valves and regulators are sized by their flow coefficient **Cv**, regulators carry a rated
flow in scfm, and relief valves are picked by API 526 orifice letter, which with the set pressure
gives their rated relieving capacity in **scfm of air at 10 % overpressure**. The solver works in SI internally;
`src/units.js` converts at the edges.

Older saved designs convert once when they load: bar / °C to psia / °R, then mm to inches,
µm roughness to inches, litres to ft³, a valve's or regulator's port diameter and $C_d$ to the
Cv with the same choked flow (at $x_T = 0.72$), and a relief valve's bore to the capacity in scfm
of air that bore passes at 10 % over its set pressure, and a regulator's $x_T$, droop and rated flow (no longer inputs) are dropped. A converted design is marked
(`sizes: 'in-ft3'`) and is never converted twice. Pipe lengths saved in m convert to ft the
same way (1 m = 3.2808 ft, kept to 4 significant figures) and the design is marked
`lengths: 'ft'`; `tests/feet.test.js` covers it.
Orifices used to take a typed $C_d$. A design saved that way converts once to the nearest construction
(below 0.71 sharp-edged, below 0.85 drilled, below 0.94 rounded, else critical-flow nozzle) and is marked
`orifices: 'mfg'`; `tests/orifice-mfg.test.js` covers it. The Purge Cart's sonic nozzle is now a critical-flow
nozzle ($C_d=0.98$).
Sizes used to be typed freely. A mission design saved that way moves once to the nearest stock sizes
(below) and is marked `stock: 1`; a Sandbox design keeps its sizes, shown as Custom. Your settings on
a mission's fixed parts are kept too. On a mission you have already passed, the page then runs the
moved design, and if it no longer passes `src/retune.js` tries stock sizes and set pressures close by
until it does. A design it cannot fix keeps the nearest sizes and says so; a mission you have not
passed yet is never retuned, so it is not solved for you.

## Off-the-shelf sizes

Missions are built from, and solved with, sizes you can buy. Each size is picked from a list in
`src/stock.js`, not typed. The Sandbox has the same lists plus **Custom…**. Each list is a selection of
common sizes, and "Equations & sources" on a part names where its list comes from.

| Part | Sizes offered |
|---|---|
| Pipe | Stainless tubing 1/8 to 1 in OD (ASTM A269), Type L copper 1/4 to 2 in (ASTM B88), steel pipe NPS 1/2 to 10 (ASME B36.10M). The size sets the bore, wall and roughness together |
| Orifice | Stock drill sizes: number drills below 1/16 in, every 1/64 in to 1/2 in, coarser above |
| Valve | Ball valve Cv 0.1 to 130 (Swagelok). $x_T$ stays at 0.72 in missions |
| Regulator | Cv 0.02 to 1 (Swagelok K series), 1.66 to 5.01 (Fisher 627), 16.3 and 58.5 (Fisher EZH) |
| Relief valve | API 526 orifice letters D to P. Rated capacity is 0.9 × 0.975 × the effective area, choked, in air (an assumption for a typical certified valve) |
| Check valve | Cv 0.67, 1.8 and 4.7; cracking pressures 1/3, 1, 5, 10 and 25 psi (Swagelok CH series) |
| Burst disc | 1/2 to 4 in; stock ratings 20 to 700 psi (McMaster-Carr), round made-to-order ratings above |
| Heat exchanger | Stainless tube connections |
| Tank | Receiver and accumulator sizes from 1 to 1060 gal, and a K bottle |

Set pressures, temperatures, times and pipe lengths are settings, so they are still typed. The game does
not check a model's own pressure rating: do that before you buy one. The vessel under test in Pneumatic
Test and the car tank in Hydrogen Fueling are given equipment, not catalog sizes.
`tests/stock.test.js` holds every mission to these lists, and checks that each suggested design still
earns 3 stars with its bores 2 % off and its regulator set pressures 1 % off, so no mission hangs on
one exact value.

## Share links, design files and results

The **File** menu in the toolbar has six entries:

* **Copy share link** copies a link that opens the current mission with your design in it. The
  design rides in the link itself (base64 JSON after `#mission=<id>&design=`), so nothing is
  uploaded anywhere.
* **Download design (.json)** saves the same design as a file, and **Open design (.json)** opens
  one. The file names its mission and opens there.
* **Download results (.csv)** saves the last test's readings: one row per sample, a time column
  in s, then every instrument on the diagram, in psia, °R or scfm as the instrument reads. Run a
  test first; a file taken mid-run stops at that moment.
* **Copy progress code** and **Enter progress code** carry your stars to another device (see
  below).

A design from a link or a file asks before it replaces the one saved for that mission. It is
checked first: only known parts, only pipes between parts that exist, and only the settings the
Inspector offers for each part, numbers held to the Inspector's own limits. The mission's fixed
parts (🔒) stay the mission's own; only their editable settings (an orifice size, a set point)
come from the shared design. Like the suggested solution, a shared design's runs show their
score but do not count toward your stars until **Delete all** clears it. The code is in
`src/share.js`; `tests/share.test.js` covers it.

**Links to a mission.** The address always names the open mission, as `#mission=<id>`, so a
bookmark reopens it and the [ASME B31 study guide](https://arefabdala.github.io/ASME-B31/) can link
straight to a mission (for example `#mission=pneumatic-test`).

**Progress codes.** Stars and the last mission open are kept only in the browser. **Copy progress
code** gives a short code such as `MF1-33210000000-4-2R`; **Enter progress code** on another device
takes it in. The parts are the format (`MF1` fixes the mission order), the stars for Missions 1
to 11 (0 to 3 each), the last mission open (0 for none, then 1 to 11, then `C` for the free
build) and a two character check. A mistyped or swapped character fails the check, and a code
that is not whole changes nothing. Taking in a code keeps the better score on every mission, so it
never takes a star away, then opens the code's last mission. Case, spaces and dashes do not
matter. A code carries stars, not designs: send a design with a share link or a design file.
A new mission gets a new format (`MF2`) with the mission added at the end, and older codes still
open. A code is not a proof of work, since anyone can type one. The code is in `src/share.js`;
`tests/progress.test.js` covers it.

## Delete all

**🗑 Delete all** in the toolbar removes every part and pipe you placed, in a mission or the
free build. It takes two taps: the first shows how many items it will delete, the second
deletes them, and it disarms itself after a few seconds. A mission's fixed parts (🔒) and
their settings stay. It is disabled while a test runs. `tests/clear.test.js` covers it.

## Suggested solutions

Each mission's panel has a **Suggested solution** dropdown, hidden behind a button so it
isn't a spoiler by accident. It opens with a small read-only diagram of the suggested
design, with each part's key size and the parts and pipes it adds or changes in orange
(tap it to zoom in on a phone). Under the diagram, **What to build** lists every part the design adds with all its settings, every setting it changes on a fixed part, and every pipe with its ports, length and size, so following it rebuilds the reference design exactly (pipe sizes matter: a relief valve or regulator on a default 3/8 in tube can be starved of flow). It then walks through the reference design step by step with
the sizing equations in psia, scfm and °R and the numbers plugged in (computed from the
same gas model the solver uses), says what a test of it shows, and lists other options
with the stars they earn, such as a monitor regulator or relaying the Class 3 section in Code Line (2 stars) or
a relief valve in Pneumatic Test (2 stars). **Load this design** puts it on the diagram
after a confirm. Reading the solution costs nothing, but runs of a loaded suggested design
show their score without adding to your stars; reset to the starting diagram to play for
stars again (or tap **Delete all**, which clears the suggested design). `tests/solutions.test.js`
checks that every reference design still earns 3 stars, that each alternative scores what the text says, and that every figure the text
quotes from a test run matches the solver.

## Equations & sources

Every part's Inspector has an **Equations & sources** dropdown. It shows the equations the
solver uses for that part, written in psia, °R, lbm, ft and scfm with
$g_c = 32.174\ \mathrm{lbm\,ft/(lbf\,s^2)}$, and a second line with the numbers from the moment selected on the
timeline. Under it, every value the game fills in (surface roughness, discharge
coefficients, heat transfer coefficient, droop, design factor and the hidden model
constants) says where it comes from and why, marked as checked against a source, a
cited standard value, a game assumption or just a starting value. The Mission panel has
the same for the gas model. Equations are typeset with KaTeX 0.16.47, vendored in
`vendor/katex` (MIT) and loaded only when a dropdown is opened. Each equation is written as short
stacked lines so it fits the roughly 300 px panel on a phone without sideways scrolling
(every static and live equation was typeset and measured at that width; the widest is
about 270 px). If the vendored copy can't be fetched, the same KaTeX version is tried from
jsDelivr, and until one loads each equation shows as plain readable text
(`ṁ/(C_d A) = p₀ √(g_c/(Z R T₀)) ψ*(κ)`) rather than TeX source. The Pages workflow must copy
`vendor/` into the site; `tests/deploy.test.js` checks that. The text lives in
`src/reference.js`.

Equations inside prose are TeX too. Any text the player reads (mission briefs, the physics,
hints, suggested solutions, Inspector notes and field labels, code-check warnings) writes each
equation or math symbol between `$...$`, for example `'so $Y=2/3$ and $x$ is held at
$F_\\gamma x_T$'` in a JS string. `rich()` in `src/app.js` typesets each piece inline with
KaTeX, and `R.tex.inline()` gives the same plain-text reading as the display equations
until KaTeX loads. `tests/latex.test.js` (and the code-check tests) fail on any relation,
Greek letter, subscript, power or `r*` left outside `$...$`, and on any piece that does not
typeset.

## Working gases

Air, nitrogen, oxygen, helium and hydrogen.

| Property | Model |
|---|---|
| p–v–T | Peng–Robinson cubic equation of state. For He and H₂ the attraction exponent (and the He co-volume) are refitted to NIST densities at 1,450–10,150 psia (100–700 bar). Densities are within about 3 % of NIST at the pressures used in the missions. |
| Heat capacity | Ideal-gas cp(T) polynomials (Cengel & Boles, Table A-2c) plus Peng–Robinson departure functions, so u, h, cv, cp, the speed of sound and the Joule–Thomson coefficient are all real-gas values |
| Viscosity | Sutherland's law |

## Parts

| Part | Model |
|---|---|
| Supply / Vent | Fixed-pressure boundaries (supply also fixes temperature): an endless supply |
| K-bottle rack | A finite supply: n size 200 (K) cylinders on one header, treated as one volume of n × 1.55 ft³ with mass and energy balances, so the rack's pressure and temperature fall as it blows down. Its gas is counted in scf from the real-gas density at its pressure and temperature (see below) |
| Tank | Control volume (volume in ft³) with mass and energy balances; optional natural-convection wall heat transfer; pressure rating checked every step |
| Tee | Small control volume joining up to four lines |
| Pipe | Isothermal compressible pipe equation $p_1^2 - p_2^2 = \frac{G^2 Z R T}{g_c}\left(f\frac{L}{D} + K + 1 + 2\ln\frac{p_1}{p_2}\right)$ with friction choking; Darcy $f$ from $64/Re$ or Haaland; half the pipe volume is lumped at each end. Optionally rated: give it a line-pipe grade, wall thickness and location class and its ASME B31.8 design pressure is checked every step (see below). A Pipe part can also trade heat with its steel wall, held at ambient ($h = 20\ \mathrm{W/(m^2\,K)}$ over the inner wall area); that is off by default, which leaves it adiabatic |
| Orifice | You choose the **construction**, and it fixes $C_d$ (you cannot type one): sharp-edged thin plate 0.62, drilled hole 0.80, rounded or chamfered inlet 0.90, ISO 9300 critical-flow nozzle 0.98, one constant each (typical textbook values, `ORIFICE_TYPES` in `src/components.js`; the better the inlet, the higher the price). Isentropic nozzle flow through $C_d A$, choked or unchoked. The isentropic exponent is fitted so the choked flux equals the one obtained by integrating the real-gas isentrope (in the spirit of ISO 9300's real-gas $C^*$) |
| Valve | Sized by Cv with the ISA-75.01.01 / IEC 60534-2-1 compressible equation $W = N_6 C_v Y \sqrt{x\,p_1 \rho_1}$, $Y = 1 - \frac{x}{3 F_\gamma x_T}$, choked at $x = F_\gamma x_T$; $x_T$ defaults to 0.72 (globe, IEC 60534-2-1 Table 2). Its opening ramps open or closed at a set time over a stroke time. The Inspector shows the orifice area with the same choked flow |
| Regulator | Proportional (droop) regulator sensing its outlet pressure, with the same Cv flow model as a valve; scripted fail-open available to missions. You choose only its set pressure and Cv: $x_T$ is fixed at 0.72 (globe-type seat, IEC 60534-2-1 Table 2) and the droop at 5 % of set at full open (a stated assumption). It has no rated flow: its capacity follows from its Cv and its inlet pressure, and the inspector shows a **rated flow** that moves as you change Cv or set (wide open, inlet at 2 × set, outlet at set less the droop; an assumption), and the capacity at the present inlet pressure during a run |
| Relief valve | Opens at the set pressure, full lift at 10 % overpressure. Picked by API 526 orifice letter; the letter and the set pressure give its rated relieving capacity in scfm of air at 10 % overpressure (ASME Section VIII basis), which sets the flow area that passes exactly that much air from 1.1 × set at 60 °F; the same area serves every gas. An inlet held above 1.1 × set for 0.2 s means the flow is past its capacity and fails the mission |
| Check valve | Forward flow only, once the pressure difference passes its cracking pressure in psi (default 5 psi, a standard poppet spring per the Swagelok check valve catalog) |
| Burst disc | Ruptures permanently at its differential rating |
| Heat exchanger | Delivers its forward flow at a set outlet temperature |

## K-bottle racks: how much gas, and how much of it you can use

A rack starts at its fill pressure and temperature, by default a full K bottle: 1.55 ft³ water
volume (Airgas cylinder data for size 200, DOT 3AA2265), 2279.7 psia (the 2265 psig service
pressure, which 49 CFR 173.301a caps at 70 °F) and 529.67 °R (70 °F). The gas in it is

$$
m = \rho(p, T)\,n\,V_w, \qquad V_s = \frac{m}{\rho_s}
$$

with $\rho$ from the Peng–Robinson model, so compressibility is included: one bottle holds about
235 scf of nitrogen but only 220 scf of helium ($Z \approx 1.07$). Standard cubic feet use the same
14.696 psia and 60 °F base as scfm, which is also how 49 CFR 171.8 defines an scf.

Not all of it is usable. The first regulator, orifice or open valve on each line out of the
rack sets the lowest rack pressure that still supplies the system: a regulator needs enough
inlet pressure to pass its present flow wide open with its outlet still at $p_{set}(1 - \delta)$;
a choked orifice or valve needs $p_{out}/r^*$ to stay choked. The line loss from the rack to that
part is added, and the gas below the highest of these pressures, at the rack's present
(cold) temperature, stays in the bottles. The rack's Inspector shows the gas at start, left,
used and still usable in scf and lbm, the pressure needed at the rack and which part sets it.
During a test the game logs the moment a regulator goes **wide open** (it had been regulating
for at least half a second and then reached full lift) and the moment a restriction
**unchokes** (it had been choked for half a second and its pressure ratio rose above r*), with
the time and the rack pressure, on the rack and on the part itself. The rack's **Equations &
sources** shows the inventory, usable-gas and dropout equations with live numbers.

The bottle walls have no heat capacity in the game, so a fast blowdown cools the gas more than
in a real steel bottle and strands a little more gas than real hardware would.

## Instruments

Pressure transducers (PT), thermocouples (TC) and flow meters (FM) are free parts
that read the system without disturbing it. Attach one by dropping it on a part, a
device inlet or outlet, or a pipe, or by selecting something and tapping the
instrument. A dashed lead shows exactly where it reads. The chart plots every placed
instrument by tag, and mission objectives are checked against the mission's fixed
instruments, so each target line on the chart names the instrument it reads.

| Instrument | Reads |
|---|---|
| PT | Node pressure; on a pipe, the mid-length pressure from the isothermal profile $\sqrt{(p_1^2 + p_2^2)/2}$ |
| TC | Node temperature; on a pipe, the gas entering it |
| FM | Mass flow through a pipe or device, out of a supply, into a vent, or net into a tank |

## Solver

Each time step (backward Euler):

1. Node pressures are solved implicitly with Newton–Raphson:
   $C_i (P_i - p_i)/\Delta t = \sum \dot m_{in}$, with $C_i = V_i (\partial\rho/\partial p)_T$ from the EOS.
   Flow laws are made $C^1$-smooth near zero pressure difference and at valve-lift limits
   so Newton converges through flow reversal.
2. Mass is updated exactly from the converged flows.
3. Energy $d(mu)/dt = \sum \dot m_{in} h_{in} - \dot m_{out} h + \dot Q$ is solved implicitly for each node's
   enthalpy, so throttling is isenthalpic and real-gas Joule–Thomson heating or cooling
   appears naturally (nitrogen cools across a regulator; hydrogen warms).
4. Temperature and pressure are recovered from $(\rho, u)$ through the EOS.

The step size adapts to keep tank pressure changes per step small and lands exactly on
valve and failure events.

```mermaid
flowchart LR
  UI[app.js<br/>runner · chart · panels] --> ED[editor.js<br/>SVG piping diagram]
  UI --> MI[missions.js<br/>objectives · scoring]
  MD[missions/*.json<br/>via missions-data.js] --> MI
  MI --> CO[codes.js<br/>ASME B31 code checks]
  UI --> RT[retune.js<br/>saved designs to stock sizes]
  RT --> MI & NW
  UI --> CO
  UI --> NW[network.js<br/>transient network solver]
  NW --> FL[flow.js<br/>orifice · pipe friction · choking]
  NW --> GS[gas.js<br/>Peng-Robinson real gas]
  FL --> GS
  ED --> CP[components.js<br/>part catalog]
  NW --> CP
  T[tests/] --> GS & FL & NW & MI
```

## Missions

| # | Mission | Gas | What it teaches |
|---|---|---|---|
| 1 | First Flow | Air | Choked orifice sizing: pick the stock bore for the fixed calibration orifice that delivers 50 ± 5 scfm to atmosphere, read on a flow meter on the discharge line, with the orifice choked |
| 2 | Steady Feed | N₂ | Choked flow is independent of back pressure: pick the stock bore that feeds 40 ± 4 scfm and stays choked for the whole fill |
| 3 | Topping Off | N₂ | Fill heating and wall heat transfer: reach 2300 psia in 10 minutes without the gas passing 610 °R |
| 4 | Pressurant | He | Regulators, droop and usable gas: hold 300 psia on an injector for a 270 s burn from a helium K-bottle rack. Two bottles hold enough helium in total, but the regulator goes wide open near 221 s; you need three |
| 5 | Fail Safe | N₂ | Relief valve sizing for a failed-open regulator, by orifice letter and rated capacity in scfm of air, including its inlet and vent lines (no burst disc: it would not close again) |
| 6 | Long Haul | Air | Pipe friction and picking a copper tube size against cost |
| 7 | Hydrogen Fueling | H₂ | Negative Joule–Thomson coefficient, precooling, and a regulator that stops the fill below the tank rating |
| 8 | Code Line | N₂ | ASME B31.8 location classes and design pressure after a Class 1 to Class 3 change: set the station regulator below the Class 3 limit, then protect the line against that regulator failing wide open at 240 s with a relief valve or a monitor regulator, inside the para. 845.4.1 allowed buildup |
| 9 | Pneumatic Test | N₂ | ASME B31.3 pneumatic leak test window (1.1 to 1.33 × design) held for 10 minutes (para. 345.2.2(a)), gauge vs absolute, a burst disc set no higher than the test pressure plus the lesser of 50 psi and 10 % (para. 345.5.2) and sized for the regulator that fails open at 780 s |
| 10 | Purge Cart | N₂ | Sizing a K-bottle rack for duration: purge an enclosure at 45 ± 4 scfm for 15 minutes through a sonic nozzle that must stay choked. Three bottles hold 706 scf against the 675 scf needed, but the stranded gas and blowdown cooling make it four |
| 11 | Strength Test | Air | ASME B31.8 strength test of a new Class 2 section (2000 ft of 6.625 in X42, 0.156 in wall) with air from a 2400 psia trailer: reach 1.25 × the 1100 psig MOP at the far end within 30 minutes, hold 1375 to 1483.5 psig (1.25 × the 1186.8 psig design pressure) for 2 hours (para. 841.3.2(d), Table 841.3.2-1), and see the MAOP the test supports. The line exchanges heat with its steel wall, so the gas warmed by the fill settles back to 528 °R during the hold. A Cv 1 regulator set at 1450 psia fills it in about 28 minutes |

The three missions under a code check (Code Line, Pneumatic Test, Strength Test) carry a code tag:
the mission list shows the code next to the mission number, and the Mission panel shows the code
and the paragraphs it checks under the title.

Stars: one for meeting every objective, two for also keeping the cost at or under the
mission's budget, three for keeping it at or under par. Every mission that has or offers a
relief valve also checks that each one stays within its rated capacity, and the result
panel names any part run past its rating. The game shows only the running
cost up top; each mission's **Stars** list gives the cost each star needs. Progress and each mission's diagram are saved in the browser.

### Missions are data files

Each mission is one JSON file in `missions/`, named by its place in the list and its id:
`01-first-flow.json` to `11-strength-test.json`. `scripts/build-missions.js` joins them into
`src/missions-data.js`, which the page loads with a plain script tag, so the game still opens from
disk with no server and no build step for players. `src/missions.js` reads the list from there and
keeps the code that scores a run. The JSON files are the ones to edit: `npm test` and CI fail when
`src/missions-data.js` no longer matches them.

The build also checks that every name in a mission file leads to a part of that mission, and stops
with the file and the bad name if one does not:

- **Pipe ends:** each end names a part of the mission and a port that part has (a tee has `w`,
  `e`, `n`, `s`; a device has `in` and `out`).
- **Instruments:** each one is on a part, a device port or a pipe of the mission, in a way the game
  can attach it (a flow meter reads a whole part, never a port or a tee).
- **Objectives:** each probe names a part, pipe or attached instrument of the mission. A `choked`
  probe must be a restriction such as an orifice, and a `rated` probe a pipe or a Pipe part.
- **Everything else:** no two parts or pipes share a name, every part type is in the catalog, the
  pressure test names a part of the mission, and the suggested designs connect and edit only
  parts that the mission or the design itself has.

For example: `08-code-line.json: pipe "seg1" end b names part "mpx", which is not in this mission`.
`tests/mission-refs.test.js` covers it.

```mermaid
flowchart LR
  J["missions/*.json<br/>one file per mission"] -->|node scripts/build-missions.js| D[src/missions-data.js]
  D --> M[src/missions.js<br/>objectives · scoring]
  M --> A[app.js]
```

**Adding a mission**

1. Copy a mission file that is close to yours and give it the next number and a new id, such as
   `12-cascade-fill.json` with `"id": "cascade-fill"`. The id is lower case with dashes and must match
   the file name.
2. Edit its fields (table below). Numbers are in the game's own units, as the Inspector shows them:
   psia, °R, scfm, in., ft, ft³, Cv and seconds.
3. Run `node scripts/build-missions.js`, then `npm test`. The build stops on a name that is not a
   part of the mission, such as a typo in a pipe end or a probe. The tests run your suggested design and need
   it to earn 3 stars, and need the starting diagram to fail.
4. Two steps still live in code. Progress codes freeze the mission order per format, so add the new
   id at the end of a new list (MF2) in `PROGRESS_ORDER` in `src/share.js`, keeping the MF1 list as it
   is so older codes still open. And the tests expect a "Suggested solution" walkthrough for every
   mission, written in `src/solutions.js`.

| Field | What it holds |
|---|---|
| `id`, `title`, `gas` | Id (as in the file name), the name players see, and the working gas: `air`, `n2`, `o2`, `he` or `h2` |
| `duration` | Length of a test run, s |
| `brief`, `concept`, `hints` | The task, the physics behind it, and the hints in order. TeX goes between `$` signs, with each backslash doubled in JSON (`\\dot m`) |
| `parts` | The parts the player may add, by catalog type as in `src/components.js` (such as `line`, `orifice`, `valve`, `regulator`, `relief`, `burst`, `check`, `cooler`, `junction`, `vent`); `[]` for none |
| `budget`, `par` | The highest cost for 2 stars and for 3 stars, in the cost the game shows up top |
| `components`, `pipes` | The fixed starting diagram. `locked` parts cannot be moved or deleted; `editable` lists the settings the player may still change (the rest show in the Inspector as read-only **Given** values, not as greyed-out inputs); a pipe's size needs `D`, `t` and `eps` together, and `sizes` (`copper`, `nps4`) narrows its list; a `paid` part counts toward the cost; an `existing` pipe counts only once the player changes it |
| `objectives` | What a run must do. The types (`band`, `reach`, `limit`, `final`, `choked`, `rated`) are listed at the top of `src/missions.js`. The ratings and B31 code objectives are added by the game where they apply |
| `solution` | The reference design: `components` and `pipes` to add, and `edits` to settings of fixed parts |
| `altSolution` | Optional second design (Code Line's heavier wall) |
| `codeTag`, `ref`, `test` | Optional: the code and paragraphs a code mission checks, a link to the study guide, and a B31 pressure test window |
| `notes` | Optional notes for people reading the file; the game ignores them |

## Pipe rating (ASME B31.8)

A pipe with a material is rated by the B31.8 steel pipe design formula

$$
P = \frac{2\,S\,t}{D_o}\,F\,E\,T
$$

with $S$ the specified minimum yield strength of the grade (API 5L Grade B to X70), $t$ the wall
thickness, $D_o$ the outside diameter (inner diameter $+\ 2t$) and $F$ the design factor of the
location class (0.80, 0.72, 0.60, 0.50, 0.40). The game takes $E = 1$ (seamless). $T$ is 1 for
gas at or below 250 °F. When gas from a hotter supply or heat exchanger outlet flows into the pipe,
$T$ follows Table 841.1.8-1 (0.967 at 300 °F, 0.933 at 350 °F, 0.900 at 400 °F, 0.867 at 450 °F,
interpolated between), and the design pressure and buildup limit fall with it. The table stops at
450 °F; hotter gas is a code violation (below). $P$ is in psig with $S$ in psi; the higher of the pipe's two end pressures is checked against it every
step, and an overpressure is logged like a vessel's. Missions can require a pipe to stay within it.
In a mission, a pipe marked as already in the ground costs nothing until the player changes it.

**Where the numbers come from.** The design factors, the temperature factor table, the
overpressure buildup limits, the test pressure factors, the relief set margin and the API 5L
SMYS values are not typed into the game's code. They live in one file in the study guide repo,
`docs/data/b31-rules.json`, with the edition and paragraph of each value. `src/b31-data.js`
holds an exact copy, and `scripts/check-b31-guide.js` compares the two on every pull request,
so a change goes into the guide first and the game follows. `tests/b31data.test.js` checks that
the parts, the code checks and the missions read their numbers from it.

No Code text is reproduced here. For study notes and links to free editions of the Code, see the
[ASME B31 study guide](https://arefabdala.github.io/ASME-B31/study/b31-8/).

## ASME B31 code checks

A design that breaks a rule of the ASME B31 Code gets a warning and fails the mission. The
rules are the ones from the [ASME B31 study guide](https://arefabdala.github.io/ASME-B31/) that a
design in the game can actually break and the solver can evaluate, and each cites only the
paragraph the study guide gives:

| Code and paragraph | What is checked | When it is logged |
|---|---|---|
| B31.8 para. 841.1.1 | A rated pipe never goes above its design pressure $P = \frac{2St}{D_o}FET$ (gauge pressure at its higher end) | The time step it first goes over |
| B31.8 Table 841.1.8-1 | No gas from a source above 450 °F (909.67 °R), the end of the table, flows into a rated pipe. Between 250 and 450 °F the pipe is derated by $T$ instead (see Pipe rating). The source is a supply or a heat exchanger outlet; its gas is followed through pipes, tees, tanks and valves (a check valve only forward) up to the next heat exchanger | The time step gas from it first flows through the pipe |
| B31.3 para. 345.5.4 | A pneumatic leak test stays at or below 1.33 × the design pressure | The time step it first goes over |
| B31.3 para. 345.5.4 | During the hold, a pneumatic leak test stays at or above 1.1 × the design pressure | The time step it first falls below |
| B31.3 para. 345.5.2 | Each relief valve or burst disc protecting a pneumatic test (its inlet reaches the tested part through pipes, Pipe parts and tees) is set no higher than the test pressure plus the lesser of 50 psi and 10 % of it, $TP + \min(50,\ 0.1\,TP)$. The test pressure is the highest gauge pressure held; a relief valve's set is taken in psig, a burst disc's rupture pressure in psid (it vents to atmosphere) | When the hold ends |
| B31.8 Table 841.3.2-1 | A B31.8 strength test with air stays at or below 1.25 × the design pressure of the section under test, at either end. That section is exempt from the design pressure check while it is tested | The time step it first goes over |
| B31.8 Table 841.3.2-1 | During the 2 hour hold of para. 841.3.2(d), both ends of the section stay at or above 1.25 × the MOP. When the hold ends, the test sets the MAOP: the lesser of the lowest pressure held ÷ 1.25 and the design pressure, shown with the code objective's result | The time step it first falls below |
| B31.8 para. 845.4.1 | After a regulator fails wide open (a scripted failure in the mission), a rated pipe stays at or below its allowed buildup: the lesser of MAOP + 10 % and the pressure for a hoop stress of 75 % of SMYS when it runs at or below 72 % of SMYS at its MAOP, otherwise MAOP + 4 %. MAOP is taken as the design pressure. Before the failure the design pressure check above applies; after it, this one does | The time step it first goes over |

The solver checks every time step, not just the plotted samples, and logs each violation once,
with the time. During a test a new violation pops up as it happens. After the test the
Mission panel lists them under **Code check**, in the order they happened: the code and
paragraph, the part, what was violated and by how much (in psig, psi and percent, or °R and
°F), the rule's equation with the numbers in it (KaTeX), and a plain explanation of the rule and
how to fix the design. A part's Inspector readouts also show its violations.

Where they apply:

* **Every mission** whose design has a rated pipe (a pipe or Pipe part given a material), or that
  puts the design under a code pressure test. Such a mission gets the extra objective **No ASME B31
  code violations**, so any violation fails it. Today that is Code Line, Pneumatic Test (the
  spool under test is declared in the mission as a B31.3 pneumatic test at 150 psig with a hold
  from 120 s to 720 s, the 10 minutes of para. 345.2.2(a)), Strength Test (the new section is
  declared as a B31.8 test at 1.25 × 1100 psig MOP to 1.25 × its design pressure, held from 1800 s
  to 9000 s), and any other mission where you rate a pipe yourself.
* **Free build** warns the same way, but has no objectives to fail.

The study guide's other rules are not checked, because the game cannot break them yet: the
B31.1, B31.3, B31.4 and B31.9 hydrostatic tests need water; B31.4 and B31.5 are liquid and
refrigerant lines; the Class 1 Division 1 and Class 3 and 4 strength tests need water; B31.8 para. 840.3 (places of public
assembly) needs buildings on the map; the B31.9 limits need building-service piping; and the
B31.3 fluid service category is the owner's choice, not a pass or fail rule. B31.8 para. 845.1
(protection is required where a failed pressure control could overpressure the line) is taught by
Code Line, whose station can deliver more than the Class 3 MAOP; the game checks it through its
outcome, the para. 845.4.1 buildup limit, rather than by looking for a device. The gas temperature inside a pipe is not checked
against 250 °F: the pipe model is isothermal and, unless a Pipe part has wall heat transfer turned
on, its end volumes have no wall heat capacity, so packing a line from atmosphere shows compression
heating that steel pipe in the ground would not (in the Code Line reference design the Class 3 end
would reach about 880 °R and stay above 250 °F for about 90 s). Strength Test turns wall heat
transfer on for its section, so a 26 minute fill stays within about 25 °R of ambient.

The rules and the warning text live in `src/codes.js`; the network logs the violations
(`src/network.js`, `commit()`). `tests/codes.test.js` covers them.

## Verification

```bash
npm test                           # Node ≥ 18, no install needed
node scripts/check-b31-guide.js    # B31 numbers match the study guide's file
node scripts/build-missions.js --check  # src/missions-data.js matches missions/*.json
```

GitHub Actions runs all three on every pull request, on Node 22. The Pages site deploys only from
main, and only after they pass (`.github/workflows/pages.yml`).

When it deploys, the workflow stamps every script and stylesheet link in the site's copy of
`index.html` with the commit's short hash (`src="src/app.js?v=1754b8c"`), using
`scripts/stamp-version.js`. A browser that loads the new page then fetches every file fresh
instead of mixing cached old scripts with new ones. `index.html` in the repository has no stamps,
so opening it locally works as before; `tests/deploy.test.js` checks that the workflow runs the
stamp and that it covers every local link. KaTeX in `vendor/katex` is not stamped: its files change
only when KaTeX is updated.

* Ideal-gas limits ($c_p$, $\gamma$, $R$) and NIST densities for H₂ (350/700 bar), He, N₂ and O₂.
* EOS round trips: $p(T, \rho(p, T))$ and $T(\rho, u)$.
* Joule–Thomson sign and size for N₂ and H₂.
* Isentropic tables (critical ratio 0.5283, flow function 0.6847) and the real-gas C*.
* Moody-chart friction factors; incompressible Darcy–Weisbach and Hagen–Poiseuille limits;
  friction choking.
* Choked orifice mass flow against the textbook formula.
* Unit conversions (psia, °R, scfm against the ideal-gas standard density) and the conversion
  of designs saved in bar and °C.
* Every part parameter has an explanation and source note; every equation typesets with
  KaTeX; the equations with live numbers reproduce the solver's orifice flow and pipe
  pressure drop in steady flow; the B31.8 line matches the worked example in psig.
* Adiabatic tank blowdown against the closed-form isentropic solution.
* Mass and first-law energy balance for a tank fill.
* Regulator holding its set pressure while a bottle blows down.
* K-bottle rack (`tests/rack.test.js`): one bottle holds 235 scf of N₂ and 220 scf of He from the
  real-gas density; the mass a rack loses equals the integrated outflow; the usable-gas cut-off of
  a choked orifice is $p_{out}/r^*$ plus the line loss; Pressurant with two bottles logs the regulator
  wide open near 221 s and fails, three do not; Purge Cart with three bottles goes wide open before
  the 15 minutes are up and fails, four pass; an orifice is logged unchoked once, and the
  stays-choked objective fails with the time; the rack's live equations show its inventory and
  dropout events; a rack saved in the old units is restored.
* Every mission's reference design earns 3 stars and its starting diagram does not pass.
* Mission files (`tests/missions-json.test.js`): `src/missions-data.js` matches `missions/*.json`;
  every file is valid JSON with the required fields and an id that matches its name; the game
  plays them in file order; and the 11 missions load exactly as `src/missions.js` defined them in
  code before the move to JSON (a fingerprint of each).
* Cv, ratings and saved sizes (`tests/cv.test.js`): Cv flow matches ISA-75.01 worked by hand in
  US units, unchoked and choked ($Y = 2/3$ past $F_\gamma x_T$); one Cv is a 0.0307 in² nozzle; a relief
  rated Q scfm passes Q scfm of air at 110 % of set; a regulator has only set and Cv as inputs and never fails the ratings objective, and a relief
  inlet above 110 % of set is logged once and fails it; a design saved with regulator $x_T$, droop and rated flow drops them once; a design saved in
  mm and litres converts to inches, ft³, Cv and rated capacity, and never twice.
* B31.8 design pressure reproduces the study guide's worked example (NPS 24, X60, 0.375 in., Class 2:
  1,125 psig) within 0.5 %, and the allowed buildup follows para. 845.4.1 for $F$ = 0.50, 0.72 and
  0.80. In Code Line, the station regulator left at 1145 psia fails the Class 3 rating, a set point
  below the limit with no protection fails once the regulator fails open at 240 s, the reference
  relief valve passes at 3 stars, and a monitor regulator or relaying the Class 3 section passes at 2.
* In Pneumatic Test, leaving out the burst disc, setting the regulator to the gauge value, rating the
  disc below the hold pressure, or undersizing it each fails; the hold lasts at least 10 minutes and
  ends before the regulator fails.
* ASME B31 code checks (`tests/codes.test.js`), for each rule a design that breaks it and one that
  does not: the station regulator left at its 1145 psia set in Code Line breaks B31.8 para. 841.1.1 on the Class 3 section
  (logged the step it went over, with the design pressure from the formula) and scores 0 stars,
  while the reference design (lock-up plus relief) passes; rating Long Haul's line with too thin a wall brings the check
  into that mission and fails it, and a heavier wall passes; Pneumatic Test without the burst disc goes above 1.33 × design after the
  regulator fails, its starting regulator holds below 1.1 × design from the start of the hold, and
  the reference design stays inside the window; a 195 psid disc breaks B31.3 para. 345.5.2 when
  the hold ends (limit 187.3 psig for the 170.3 psig test) while the 175 psid reference does not, the
  margin becomes 50 psi above a 500 psig test, and a relief on the regulator inlet is not counted;
  in Code Line a set point below the limit with no relief breaks B31.8 para. 845.4.1 after the
  regulator fails, while the relief valve and a monitor regulator stay inside it; gas at 300 °F
  derates a rated pipe by $T = 0.967$ without a violation, gas at 950 °R (above 450 °F) is a
  violation and 909.67 °R is not, a pipe that holds its pressure at 250 °F breaks its derated
  rating at 400 °F, a heat exchanger at 600 °R between a 950 °R supply and the pipe clears it while
  one at 940 °R does not, and behind a closed valve it is logged only when the valve opens; in
  Strength Test the reference design passes at 3 stars with no design pressure warning on the
  tested section and an MAOP between 1100 and 1150 psig, a regulator set at 1520 psia breaks the
  1.25 × design pressure maximum, one set at 1385 psia or one too small to fill the line in 30
  minutes falls below 1.25 × MOP when the hold starts, and the section ends at ambient with wall
  heat transfer but stays above 700 °R without it. Every warning names the code and paragraph, gives
  the amount, has no links and typesets. The free build warns without objectives; the code
  objective and the code tag are listed only where the checks apply; a saved Pneumatic Test design gets its test
  window back. Every mission's reference design and every suggested alternative is scored with the
  code objective included and still earns the stars it did.

## iPhone app (planning)

[`iphone-app/`](iphone-app/README.md) holds the plan for bringing Manifold to the iPhone, in plain terms:
what it takes, what it costs, and which steps only the owner can do. It recommends an installable
website first and a Capacitor App Store wrapper later, and advises against a Swift rewrite. It is a
report only: the game, the tests and the Pages deploy do not read it.

## Project history

The game has had two lives: first Mach Lab, a nozzle and shock puzzle game, then Manifold,
the gas system builder it is today.

```mermaid
flowchart LR
  ML["Mach Lab<br/>#1 nozzle and shock puzzles"] --> PG["#2 Pages deploy"]
  PG --> MF["Manifold<br/>#3 gas system builder"]
  MF --> UX["#4 #5 phone fixes"]
  UX --> B31["#6 instruments<br/>#7 B31 missions"]
  B31 --> US["#8 to #10 US units,<br/>equations, solutions"]
  US --> CC["#11 to #14 star costs, racks,<br/>Cv, B31 code checks"]
  CC --> PP["#15 #16 history<br/>#17 overpressure protection,<br/>10 min hold, relief set"]
  PP --> ST["#18 strength test,<br/>T derating, code tags"]
  ST --> FX["#19 review fixes<br/>#20 #21 TeX, choked Mach form"]
  FX --> SH["#22 CI on PRs, B31 data file,<br/>ft lengths, share links"]
  SH --> PC["#23 MIT license, KaTeX 0.16.47,<br/>progress codes"]
  PC --> MJ["#24 missions as<br/>JSON files"]
  MJ --> RG["#25 mission files checked<br/>for broken names<br/>#26 versioned script<br/>and style links"]
  RG --> RC["#27 regulator by Cv only,<br/>fixed values as Given"]
  RC --> IP["#28 iPhone app plan"]
  IP --> RF["#29 regulator rated flow<br/>shown from Cv"]
  RF --> NOW["#30 off-the-shelf<br/>part sizes<br/>#31 play link in README"]
```

### Mach Lab (first version)

The repository started as **Mach Lab: a compressible-flow puzzle game**. Each level was
solved by a quasi-one-dimensional Euler solver (finite volume, HLLC, MUSCL with the van
Albada limiter, SSP-RK2) for a calorically perfect gas with $\gamma = 1.4$ in non-dimensional
units, checked against exact theory (isentropic relations, area–Mach, normal shocks and an
exact Riemann solver). Players tuned back pressures, throat and exit areas and burst
pressures across six levels (Gentle Breeze, Choke Point, Shock Placement, Perfect
Expansion, Mass-Flow Contract, Sensor Strike) plus nozzle and shock-tube sandboxes. That
code (`solver.js`, `analytic.js`, `levels.js`, `game.js`) was replaced in PR #3 and is
still in main's history at commit `ba5a9e7` (`git show ba5a9e7:src/solver.js`).

### Manifold (the gas system builder)

PR #3 rebuilt the game as **Manifold**: a piping-diagram editor, a real-gas transient
network solver (Peng–Robinson, backward Euler with Newton–Raphson) and seven missions,
First Flow through Hydrogen Fueling. It worked in bar, °C, mm and litres, and valves and
regulators were orifices sized by port diameter and $C_d$. Everything since has grown from
that version.

### Pull requests

| PR | What it changed |
|---|---|
| #1 | Added Mach Lab, the compressible-flow puzzle game |
| #2 | Added the GitHub Pages deploy workflow |
| #3 | Rebuilt the game as Manifold, a pressurized gas system builder, with an on-diagram selection bar (Delete, Rotate, Edit) and inline part labels |
| #4 | Fixed panning on phones while a part is selected; added a standalone Pipe part |
| #5 | Made ports easy to hit on touch screens |
| #6 | Added placeable pressure transducers, thermocouples and flow meters, and fixed palette swipes on phones |
| #7 | Added ASME B31.8 pipe ratings and two missions: Code Line (B31.8) and Pneumatic Test (B31.3) |
| #8 | Switched to psia, scfm and °R; added the Equations & sources dropdown, a suggested solution for every mission and a redesigned Mission 1 |
| #9 | Stopped saved designs from being converted to psia a second time on reload |
| #10 | Shipped KaTeX with the Pages site with a readable fallback, and showed the suggested design as a diagram in each solution |
| #11 | Added Delete all; budget and par now show only as the cost each star needs |
| #12 | Added the K-bottle rack supply with real-gas inventory and usable gas, reworked Pressurant and added Mission 10, Purge Cart |
| #13 | Sized valves and regulators by Cv, moved diameters to inches and volumes to ft³, and rated regulators and relief valves in scfm |
| #14 | Added ASME B31 code checks that warn and fail a mission on a violation |
| #15 | Added this project history to the README |
| #16 | Pointed the README's Mach Lab note at its commit on main |
| #17 | Reworked Code Line around overpressure protection (B31.8 para. 845), held Pneumatic Test for 10 minutes and checked its relief set pressure (B31.3 paras. 345.2.2(a) and 345.5.2) |
| #18 | Added Mission 11, Strength Test (B31.8 Table 841.3.2-1 with its 2 hour hold and MAOP), derated rated pipe for hot gas by the Table 841.1.8-1 temperature factor, wall heat transfer for Pipe parts, and a code tag on each code mission |
| #19 | Fixed mission shortcuts, the phone Inspector and results, and made every suggested solution buildable |
| #20 | Wrote every equation in the game's text as TeX and typeset it inline with KaTeX |
| #21 | Showed choked flow in the Mach-number form and explained $g_c$ |
| #22 | Ran the tests on every pull request and deployed only after they pass, read the B31 numbers from the study guide's data file, moved pipe lengths to ft, and added share links, design files, a results CSV and links to a mission |
| #23 | Added the MIT license, updated KaTeX from 0.16.9 to 0.16.47 and added progress codes that carry stars between devices |
| #24 | Moved each mission into its own JSON file in `missions/`, built into `src/missions-data.js`, with no change to any mission |
| #25 | Made the mission build fail on a pipe end, instrument, objective probe, test or suggested design that names a part the mission does not have |
| #26 | Stamped every script and stylesheet link with the commit at deploy, so phones don't mix old and new files after an update |
| #27 | Rated a regulator by its set pressure and Cv only (x_T and droop fixed, no rated-flow failure, capacity shown in the Inspector), and showed a mission's fixed settings as read-only Given values |
| #28 | Added `iphone-app/`, a plain-terms plan for bringing Manifold to the iPhone: options, effort, cost and the owner's steps. A report only; it changes nothing in the game |
| #29 | Showed a regulator's rated flow in the Inspector, worked out from its Cv and set pressure so it moves as you change them (not an input) |
| #30 | (Pull request 28 on GitHub.) Moved every mission to off-the-shelf part sizes picked from lists (tube, pipe, orifice, valve, regulator, relief, check valve, burst disc), so none is solved by an odd bore. The Sandbox keeps custom sizes. Saved mission designs move to stock sizes and are retuned to keep passing |
| #31 | (Pull request 29 on GitHub.) Put the live game's link at the top of this README |

## License

Manifold is released under the [MIT License](LICENSE), copyright 2026 Aref Abdala. KaTeX in
`vendor/katex` keeps its own MIT license (`vendor/katex/LICENSE`). The ASME B31 numbers in
`src/b31-data.js` are cited facts from the Code, each with its paragraph and edition; ASME holds
the copyright in the Code itself, and the license does not cover it.
