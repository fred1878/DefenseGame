/**
 * Shared-worker guard for ad-hoc globals and env vars.
 *
 * The first test file in a worker records the string keys on `globalThis` and
 * `process.env`. Before every later file the guard compares the current keys
 * with that baseline, removes the extra ones and reports them, so a leaked
 * `globalThis.fetch` patch or `process.env.X = ...` fails the file that
 * inherits it instead of hiding behind a random seed.
 */
type Baseline = {
  globals: Set<string>;
  env: Set<string>;
};

const BASELINE = Symbol.for("defensegame.sharedStateGuard.baseline");

type GuardedGlobal = typeof globalThis & { [BASELINE]?: Baseline };

function extraKeys(current: string[], baseline: Set<string>): string[] {
  return current.filter((key) => !baseline.has(key)).sort();
}

/**
 * Compare the live process with the first-file baseline, remove extra names
 * and return their labels (`globalThis.x`, `process.env.X`). The first call in
 * a worker records the baseline and returns an empty list.
 */
export function checkSharedGlobals(): string[] {
  const guarded = globalThis as GuardedGlobal;
  const baseline = guarded[BASELINE];
  if (!baseline) {
    guarded[BASELINE] = {
      globals: new Set(Object.getOwnPropertyNames(globalThis)),
      env: new Set(Object.keys(process.env)),
    };
    return [];
  }
  const extraGlobals = extraKeys(
    Object.getOwnPropertyNames(globalThis),
    baseline.globals,
  );
  const extraEnv = extraKeys(Object.keys(process.env), baseline.env);
  for (const key of extraGlobals) {
    Reflect.deleteProperty(globalThis, key);
  }
  for (const key of extraEnv) delete process.env[key];
  return [
    ...extraGlobals.map((key) => `globalThis.${key}`),
    ...extraEnv.map((key) => `process.env.${key}`),
  ];
}

/** Throw when the previous test file left a global or env key behind. */
export function assertNoSharedGlobals(): void {
  const leaked = checkSharedGlobals();
  if (leaked.length > 0) {
    throw new Error(
      `shared state leak: the previous test file left ${leaked.join(", ")}`,
    );
  }
}
