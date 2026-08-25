# The Relativity Atlas 🌌

**by Wesner & OX**

A 3D universe viewer where **"now" is relative to the observer**. Every object is
rendered as it *actually appears* from the chosen vantage point — with real
light-delay physics. Carl Sagan meets Einstein as an interactive app.

When you observe Proxima Centauri, you see it as it was 4.24 years ago. There is
no universal "now." This app exists so you can *feel* that, not memorize it:
the Sun in the sky is 8 minutes old, Neptune over 4 hours, and Betelgeuse might
render pre- or post-supernova depending on its true status.

## Quick start

```bash
npm install        # installs client + server workspaces
npm run dev        # Vite dev server → http://localhost:5173
```

```bash
npm test           # Vitest suite (physics core)
npm run typecheck  # tsc --noEmit
npm run build      # production build of the client
```

## What you're looking at (Phase 1)

Every planet is drawn **twice**:

| Rendering | Meaning |
|---|---|
| Solid sphere | Where you **see** it — where its light originated |
| White wireframe | Where it physically **is right now** |

The gap between them is special relativity made visible. The side panel lists
each body's light-time and the timestamp of the image you're receiving — every
row is a different "now", and both are correct.

Controls: play/pause, time speed (real → 1 week/s), date scrubbing. Watch Mars'
ghost separate from its solid sphere near conjunction (~22 min of lag) and
merge near opposition (~3 min).

## How it works

- `client/src/physics/lightDelay.ts` — THE solver: iterative fixed point
  `t_emit ← now − dist(pos(t_emit), observer)/c`, 5 sweeps. Commented to teach.
- `client/src/physics/kepler.ts` — JPL approximate Keplerian elements →
  heliocentric position (valid 1800–2050), Newton–Raphson with bisection fallback.
- Units contract: AU + seconds-since-J2000 internally; converted only at display.

Design + implementation history: [`docs/plans/`](docs/plans/).

## Roadmap

2. Sky dome on Earth from the HYG catalog (~120k stars, each delayed by its own distance/c)
3. Perspective slider — swap observers, re-render the universe
4. Dual viewport — two contradictory "now"s side by side
5. Habitability surface morphing (stretch)

`server/` is a minimal Express scaffold (`/api/health`) reserved for future
catalog APIs; Phase 1 runs fully stateless.

---

*Built by Wesner & OX.*
