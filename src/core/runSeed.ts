/**
 * The run seed: one number that every gameplay roll in a run derives from, so
 * a bug report ("night 14, wave 3") can be replayed with `?seed=<number>`.
 */

/**
 * Test seam: a scene test can pin the run seed without touching the URL (the
 * scene harnesses boot before any save exists). Always null in the app.
 */
let override: number | null = null;

export function setRunSeedOverride(seed: number | null): void {
  override = seed === null ? null : Math.abs(Math.floor(seed)) >>> 0;
}

export function runSeedOverride(): number | null {
  return override;
}

/** `?seed=42` from a query string, or null when absent / not a number. */
export function seedFromSearch(search: string): number | null {
  const raw = new URLSearchParams(search).get("seed");
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.abs(Math.floor(n)) >>> 0;
}

/** The seed to play this session: the URL's `?seed=`, else the save's own. */
export function resolveRunSeed(current: number): number {
  const search = typeof location === "undefined" ? "" : location.search;
  const fromQuery = seedFromSearch(search);
  if (fromQuery !== null) return fromQuery;
  return Math.abs(Math.floor(current)) >>> 0;
}
