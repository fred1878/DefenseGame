/**
 * Pin tuning knobs for the tests that assert on them.
 *
 * The shipped `public/data/*.json` values are designer-owned and change. A
 * test whose expectation is written in terms of a knob (a 100 HP wall, a
 * 250 ms DoT tick, a 2x elite multiplier) must set that knob itself instead of
 * assuming the shipped value. `useTuning` merges `overrides` over the live
 * values, so every knob the test does not name still follows the shipped
 * config, and restores the previous values after each test.
 *
 * ```ts
 * useTuning("gameplay", { combat: { dotTickMs: 250 } });
 * ```
 *
 * For one-off use inside a test body, `pinTuning` does the same without the
 * automatic restore (the per-file setup re-applies the shipped config).
 */
import { afterEach, beforeEach } from "vitest";
import {
  applyEffectivePlayerTuning,
  applyPlayerTuning,
  playerTuning,
} from "../config/player";
import { type GameTuning, setTuning, tuning } from "../tuning/gameTuning";

type DeepPartial<T> = { [K in keyof T]?: DeepPartial<T[K]> };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function merge<T>(base: Readonly<T>, patch: DeepPartial<T>): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = merge(out[k] as never, v as never);
  }
  return out as T;
}

export function pinTuning<K extends keyof GameTuning>(
  key: K,
  overrides: DeepPartial<GameTuning[K]>,
): void {
  const next = merge<GameTuning[K]>(tuning(key), overrides);
  // `player` also feeds the active (gear-adjusted) tuning that combat reads.
  if (key === "player")
    applyPlayerTuning(next as unknown as GameTuning["player"]);
  else setTuning(key, next);
}

export function useTuning<K extends keyof GameTuning>(
  key: K,
  overrides: DeepPartial<GameTuning[K]>,
): void {
  let previous: Readonly<GameTuning[K]> | null = null;
  let previousActive: GameTuning["player"] | null = null;
  beforeEach(() => {
    previous = tuning(key);
    if (key === "player") previousActive = playerTuning();
    pinTuning(key, overrides);
  });
  afterEach(() => {
    if (!previous) return;
    setTuning(key, previous as GameTuning[K]);
    if (key === "player" && previousActive) {
      applyEffectivePlayerTuning(previousActive);
    }
  });
}
