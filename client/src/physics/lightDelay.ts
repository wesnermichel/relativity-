/**
 * THE LIGHT-DELAY SOLVER — the conceptual heart of the Relativity Atlas.
 *
 * THE PROBLEM
 * -----------
 * You want to draw Mars "as seen from Earth, now". But the light entering
 * your eye left Mars minutes ago — and Mars has been moving ever since.
 * Where you SEE Mars is where Mars WAS when the photons started their journey,
 * not where it IS. And "when the light left" depends on how far away Mars was…
 * which depends on when it was. Distance determines delay; delay changes
 * position; position changes distance. Circular!
 *
 * THE SOLUTION — fixed-point iteration
 * ------------------------------------
 * Start by pretending the delay is zero (t_emit = now). Look where the body
 * is then, measure that distance, subtract distance/c from now to get a
 * better guess for t_emit. Repeat: each round feeds the last answer back in.
 * It converges FAST because planets crawl (~10⁻⁴ c): during one light-time
 * the body shifts its own delay estimate by only ~0.01%, so every iteration
 * shrinks the error ~10,000-fold. Five sweeps reach the float64 noise floor
 * (~45 m of light-path at multi-decade sim times — still absurdly below any
 * pixel drawn).
 *
 * There is no universal "now". This function IS the atlas's thesis: the
 * present tense is a per-object property computed from geometry.
 */
import { C_AU_S } from "./constants";
import type { AuVec3, CelestialBody, SimSeconds } from "./types";
import { vecDistance } from "./vector";

/** Spec-mandated 5 sweeps; each improves the estimate ~10⁴×. */
export const LIGHT_DELAY_ITERATIONS = 5;

/** Everything needed to render one body "as actually seen" by one observer. */
export interface ObservedState {
  bodyName: string;
  /** When the light we're receiving left the body (sim seconds). ALWAYS ≤ now. */
  emissionTime: SimSeconds;
  /** Where the body was at emissionTime — the position to RENDER. (AU) */
  observedPosition: AuVec3;
  /** Where the body physically is at `now` — drawn as a ghost for contrast. */
  truePosition: AuVec3;
  /** now − emissionTime: the age of the image you are seeing. (seconds) */
  delaySeconds: number;
}

/**
 * Compute the observed state of `body` for an observer at `observerPos`
 * at universal simulation instant `now`.
 */
export function getObservedState(
  body: CelestialBody,
  observerPos: AuVec3,
  now: SimSeconds,
): ObservedState {
  // Seed: pretend light is infinitely fast (Newton's mistake — a useful one).
  let emissionTime = now;

  for (let i = 0; i < LIGHT_DELAY_ITERATIONS; i++) {
    // Where was the body at our current best-guess emission time?
    const guessedPos = body.positionAt(emissionTime);
    // How far did those photons travel to reach us?
    const dist = vecDistance(guessedPos, observerPos);
    // Refine: light left earlier than we assumed by dist/c.
    emissionTime = now - dist / C_AU_S;
  }

  const observedPosition = body.positionAt(emissionTime);

  return {
    bodyName: body.name,
    emissionTime,
    observedPosition,
    truePosition: body.positionAt(now),
    delaySeconds: now - emissionTime,
  };
}
