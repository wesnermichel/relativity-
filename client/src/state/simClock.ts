/**
 * Global simulation clock — the "universal now" slider users scrub.
 * Deliberately framework-free: React subscribes via useSyncExternalStore,
 * while the 3D scene reads `.get().t` inside useFrame (no re-renders).
 */
import { dateToSimSeconds } from "../physics/constants";
import type { SimSeconds } from "../physics/types";

const DEFAULT_SPEED = 86400;

export interface ClockState {
  t: SimSeconds;
  playing: boolean;
  /** Simulated seconds per real second. 86 400 ⇒ 1 day per second. */
  speed: number;
}

class SimClockStore {
  private state: ClockState = { t: dateToSimSeconds(new Date()), playing: false, speed: DEFAULT_SPEED };
  private listeners = new Set<() => void>();

  get = (): ClockState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  /** Drive from a rAF loop: dt = real seconds elapsed. */
  tick(dtRealSeconds: number): void {
    if (this.state.playing && dtRealSeconds > 0) {
      this.state = { ...this.state, t: this.state.t + dtRealSeconds * this.state.speed };
    }
    this.emit();
  }

  setPlaying(playing: boolean): void { this.state = { ...this.state, playing }; this.emit(); }
  setSpeed(speed: number): void { this.state = { ...this.state, speed }; this.emit(); }
  setTime(t: SimSeconds): void { this.state = { ...this.state, t }; this.emit(); }
  reset(): void { this.state = { t: dateToSimSeconds(new Date()), playing: false, speed: DEFAULT_SPEED }; this.emit(); }
}

export const simClock = new SimClockStore();
