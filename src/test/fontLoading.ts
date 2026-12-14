/**
 * A `document.fonts` stub whose loads stay pending until the test settles them,
 * and the `afterEach` cleanup that keeps the atlas's loading set inside one
 * test file.
 *
 * `cardFontAtlas` keeps a face in a module-level loading set until that face's
 * own load promise settles. The `shared` project runs many files in one worker,
 * so a face left loading makes every later file see "still loading", skip
 * `load`, and draw no labels. `restoreFontLoading` fails the test that left the
 * face loading instead of cleaning up after it, so the leak is named.
 */
import { vi } from "vitest";

/** Resolvers for the loads this stub started and the test has not settled. */
const pending: Array<() => void> = [];

export type FontLoadingStub = {
  /**
   * Settle every pending load, including one a settle starts (a refresh builds
   * more labels), and return how many it settled. Assert on the count: a panel
   * that never asked for a face would otherwise look fine.
   */
  settle: () => Promise<number>;
};

/** Settle the loads waiting now and return how many there were. */
function settleNow(): number {
  const waiting = pending.splice(0);
  for (const resolve of waiting) resolve();
  return waiting.length;
}

/** Settle every pending load and let the promise handlers run. */
async function settleLoads(): Promise<number> {
  let total = 0;
  // A hook that runs on arrival can start another load, so drain until calm.
  for (let pass = 0; pass < 4; pass++) {
    total += settleNow();
    await Promise.resolve();
    await Promise.resolve();
    if (pending.length === 0) break;
  }
  return total;
}

/**
 * Stub `document` with a face set whose `load` never settles on its own.
 * `canvas` adds `createElement` with no 2D context, for a panel that bakes a
 * grain texture and falls back to the scene without one.
 */
export function stubFontLoading(
  options: { canvas?: boolean } = {},
): FontLoadingStub {
  vi.stubGlobal("document", {
    ...(options.canvas
      ? { createElement: () => ({ getContext: () => null }) }
      : {}),
    fonts: {
      check: () => false,
      load: () =>
        new Promise<unknown[]>((resolve) => {
          pending.push(() => resolve([]));
        }),
    },
  });
  return { settle: settleLoads };
}

/**
 * Put the globals back, and fail the test if it left a load pending: the atlas
 * would carry that face into the next file in this worker. Safe in `afterEach`,
 * and safe when the test never stubbed a face set.
 */
export async function restoreFontLoading(): Promise<void> {
  const leftover = await settleLoads();
  vi.unstubAllGlobals();
  if (leftover > 0)
    throw new Error(
      `fontLoading: the test left ${leftover} font load(s) pending. Settle ` +
        "them in the test; a pending face stays loading for the next file.",
    );
}
