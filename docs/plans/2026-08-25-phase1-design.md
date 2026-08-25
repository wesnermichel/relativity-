# The Relativity Atlas — Phase 1 Design

**Date:** 2026-08-25
**Status:** Approved

## Vision

A 3D universe viewer where "now" is relative to the observer. Every object is
rendered as it actually appears from the chosen vantage point, with real
light-delay physics. Educational/artistic: Carl Sagan meets Einstein as an app.

Core idea: observing Proxima Centauri shows it as it was 4.24 years ago. There
is no universal "now" — each observer's present differs by distance/c. The app
must make users *feel* this.

## Architecture (Option A — approved)

npm-workspace monorepo:

```
relativity-atlas/
├── package.json              # npm workspaces: client, server
├── client/
│   ├── src/
│   │   ├── physics/            # pure TS math modules (no rendering deps)
│   │   │   ├── constants.ts    # c, AU, J2000 epoch
│   │   │   ├── kepler.ts       # elements → position (AU, ecliptic)
│   │   │   ├── lightDelay.ts   # iterative fixed-point solver
│   │   │   └── bodies.ts       # JPL Standish elements + rates
│   │   ├── scene/              # @react-three/fiber components
│   │   ├── ui/                 # time controls, delay readouts
│   │   └── data/               # static JSON catalogs
│   └── tests/                  # Vitest unit tests
└── server/                     # Express scaffold (idle in Phase 1)
```

Rationale: matches MERN preference; Phase 1 runs stateless (client imports
static JSON directly); Express ready for catalog APIs/persistence later.
Rejected: pure SPA (abandons MERN path), MongoDB day 1 (over-engineering).

## Physics Core

- **Units:** AU + seconds since J2000 internally; convert at display only.
  Type aliases (`AuVec3`, `SimSeconds`) turn unit-mixing bugs into compile errors.
- **`kepler.ts`:** JPL "Keplerian Approximate Positions of the Major Planets"
  (Standish; valid 1800–2050). Elements + centennial rates → mean anomaly →
  Newton-Raphson eccentric anomaly → heliocentric ecliptic rectangular AU.
  Sun pinned at origin.
- **`lightDelay.ts`:** exact fixed-point iteration from spec:
  `t ← now − dist(position(t), observer)/c`, 5 iterations.
  Comments explain convergence (planet speeds ~10⁻⁴ c → error contracts
  ~10⁴× per iteration) and physical meaning of the result.

## Rendering (Phase 1 scene)

Sun / Earth / Mars with orbit ellipses. Each planet drawn twice:
solid sphere = observed position (where its light originates),
ghost wireframe = true position now. Per-body badge: light-time readout.
Sim clock: pause, speed slider (real-time → days/sec), date scrub.
Camera anchored to Earth's observed position; free-orbit controls.

## Data

Phase 1: JPL elements embedded as TS constants (~9 planets, tiny).
Phase 2+: HYG catalog via Python prep pipeline → static JSON.

## Testing & Error Handling

Vitest. Kepler solver checked against known positions (circular-orbit sanity,
Earth @ J2000); light-delay solver against known values (Sun↔Earth = 499.005 s;
Earth↔Mars ∈ [182 s, 1341 s]) plus a fixed-point contract test (residual < 1 m).
NaN/divergence guards in solver; input validation at boundaries.

## Future Phases (out of scope here)

2: Sky dome w/ HYG (~120k stars) · 3: perspective slider ·
4: dual viewport · 5: habitability morph shaders.
