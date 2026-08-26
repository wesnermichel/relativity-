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
npm install                          # installs client + server workspaces
python3 pipeline/build_catalog.py    # one-time: builds the 119k-star catalog (~34 MB download)
npm run dev                          # Vite dev server → http://localhost:5173
```

The star catalog is generated locally (gitignored) — Sky Dome mode needs it;
Solar System mode works without. On some macOS Python installs, prefix the
pipeline with your certifi bundle if SSL fails:
`SSL_CERT_FILE=$(python3 -m certifi) python3 pipeline/build_catalog.py`.

```bash
npm test           # Vitest suite (physics core + sky dome math)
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

## Sky Dome (Phase 2)

Toggle **SKY DOME** (top center) to stand on Earth inside a sphere of 119,613
real stars from the HYG catalog. Each point is drawn where its star *was when
its light left* — retroactive proper motion over each star's personal
light-time. Hover or click any star for its card: name, magnitude, distance in
light-years, and the year the light you're seeing left. Scrub centuries and
watch fast movers like Arcturus and Barnard's Star drift against the background.
The Milky Way band falls straight out of the data.

## Orbital Watch (Phase 2.5 — a God's Eye View remix)

Aesthetic remixed from [bilawalsidhu/gods-eye-view](https://github.com/bilawalsidhu/gods-eye-view)
(MIT) with our spin held constant: **relativity, not surveillance.**

- **207 live satellites** (ISS, Hubble, GPS constellation, bright visual sats)
  propagated by real SGP4 from CelesTrak TLEs cross the dome as amber contacts.
  Rewind the clock and they retrace history.
- Every contact card confesses its **DATA AGE** — the ISS image you see is ~23 ms
  old; a GPS satellite's ~90 ms. Same equation that ages Betelgeuse by 500 years.
- The HUD labels how old everything is: `TLE LIVE / SNAPSHOT`, `⚠ N STALE`.
  Even the ephemeris data confesses.
- **Sensor looks** over either view: `1` Normal · `2` NVG · `3` FLIR · `4` CRT.
  Purely cosmetic — the physics underneath stays exact.

Refresh satellites: `SSL_CERT_FILE=$(python3 -m certifi) python3 pipeline/fetch_tles.py`
(a dated snapshot ships committed, so this is optional).

## How it works

- `client/src/physics/lightDelay.ts` — THE solver: iterative fixed point
  `t_emit ← now − dist(pos(t_emit), observer)/c`, 5 sweeps. Commented to teach.
- `client/src/physics/kepler.ts` — JPL approximate Keplerian elements →
  heliocentric position (valid 1800–2050), Newton–Raphson with bisection fallback.
- `client/src/physics/stars.ts` — equatorial→ecliptic rotation, per-star
  light-time, retroactive proper motion, B−V color. The dome kernel
  (`client/src/data/domePositions.ts`) re-implements this math allocation-free,
  pinned equivalent by grid tests.
- `client/src/physics/satellites.ts` — SGP4 propagation (satellite.js) →
  ecliptic direction + per-contact light age. The dome kernel duplicates this
  math allocation-free, pinned equivalent by grid tests.
- `pipeline/build_catalog.py` — HYG v3 CSV → packed Float32 binaries; RA hours→degrees
  and column quirks validated against SIMBAD anchors.
- `pipeline/fetch_tles.py` — CelesTrak TLE snapshot builder (offline fallback committed).
- Units contract: AU + seconds-since-J2000 internally; converted only at display.

Design + implementation history: [`docs/plans/`](docs/plans/).

## Roadmap

2. ✅ ~~Sky dome on Earth from the HYG catalog~~
3. Perspective slider — swap observers, re-render the universe
4. Dual viewport — two contradictory "now"s side by side
5. Habitability surface morphing (stretch)

`server/` is a minimal Express scaffold (`/api/health`) reserved for future
catalog APIs; Phase 1 runs fully stateless.

---

*Built by Wesner & OX.*
