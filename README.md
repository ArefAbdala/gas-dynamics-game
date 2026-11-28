# Mach Lab: a compressible-flow puzzle game

A browser game in which every level is solved by a **real compressible-flow solver**.
Tune back pressures, throat and exit areas, and burst pressures to choke nozzles,
park normal shocks on sensors, design perfectly expanded rocket nozzles and time
shock-tube shocks. It works on desktop and on phones.

**Play:** open `index.html` in a browser. There is no build step and no dependencies,
and it works offline straight from the file system.

## Levels

| # | Level | Physics you learn |
|---|-------|-------------------|
| 1 | Gentle Breeze | Isentropic subsonic flow: exit pressure = back pressure |
| 2 | Choke Point | Choking: sonic throat, the critical back pressure |
| 3 | Shock Placement | Normal shock position vs back pressure, stagnation-pressure loss |
| 4 | Perfect Expansion | Area–Mach relation, over- and under-expanded nozzles, thrust |
| 5 | Mass-Flow Contract | Choked mass flow depends only on the throat; exit Mach only on $A_e/A_t$ |
| 6 | Sensor Strike | Shock tube (Riemann problem): shock Mach number vs $p_4/p_1$ |
| — | Nozzle / Shock Tube Sandboxes | Free play with an exact-theory overlay |

Each level gives 1–3 stars based on how close the simulated result is to the target.
Progress is stored in the browser.

## Physics

Quasi-one-dimensional Euler equations for a calorically perfect gas ($\gamma = 1.4$):

$$
\frac{\partial (\mathbf{q}A)}{\partial t} + \frac{\partial (\mathbf{F}A)}{\partial x} =
\begin{pmatrix} 0 \\ p\,\dfrac{dA}{dx} \\ 0 \end{pmatrix},\qquad
\mathbf{q} = \begin{pmatrix}\rho\\ \rho u\\ E\end{pmatrix},\quad
\mathbf{F} = \begin{pmatrix}\rho u\\ \rho u^2 + p\\ u(E+p)\end{pmatrix}
$$

* Finite volume, **HLLC** Riemann solver, **MUSCL** reconstruction of primitive variables
  with the **van Albada** limiter. Its smoothness lets steady solutions with stationary
  shocks converge; van Leer and minmod stall in a limit cycle.
* **SSP-RK2** time stepping, CFL 0.8.
* Boundary conditions: a subsonic reservoir inlet ($p_0$, $T_0$) and a back-pressure outlet
  (pressure is imposed only while the exit is subsonic). The shock tube uses transmissive ends.
* Units are non-dimensional: $p_0 = 1$, $T_0 = 1$, $R = 1$.

`src/analytic.js` holds the exact theory used for the overlay and for verification:
isentropic relations, the area–Mach relation, normal shocks, the full steady nozzle
solution (including where the shock sits), and an exact Riemann solver (Toro).

```mermaid
flowchart LR
  UI[game.js<br/>controls · canvas · scoring UI] --> LV[levels.js<br/>setups · scoring · reference solutions]
  LV --> SV[solver.js<br/>quasi-1D Euler FV solver]
  LV --> AN[analytic.js<br/>exact gas dynamics]
  UI --> AN
  T[tests/] --> SV & AN & LV
```

## Verification

```bash
npm test          # Node ≥ 18, no install needed
```

The tests check the solver against exact solutions:

* Sod shock tube: L1 density error < 0.4 %, shock position within 0.005.
* Steady nozzle (subsonic, weak shock, strong shock, supersonic): exit Mach within 1 %,
  mass flow within 0.5 % and shock location within 0.01 of theory.
* A nozzle full of gas at rest stays exactly at rest (well-balanced source term).
* Every level's reference solution earns 3 stars, and every starting setup earns 0.
* Shock-tube shock detection matches the exact solution for $p_4/p_1$ from 2 to 40.
