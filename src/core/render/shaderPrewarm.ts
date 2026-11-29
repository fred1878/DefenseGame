/**
 * Link the quad batch's shader variants during loading instead of mid-game.
 *
 * Phaser 4 compiles one batch shader per texture count (1…max textures per
 * batch) the first time a batch needs it; on phones and software GL a link
 * is a 50–100 ms hitch in the middle of combat (docs/PERF_AUDIT.md finding 5).
 * This links one variant per rendered frame from boot, while the loading
 * screen is up. Rendering output is unchanged: the same programs are used,
 * just compiled earlier.
 */

type ProgramManagerLike = { getCurrentProgramSuite(): unknown };

type QuadBatchLike = {
  maxTexturesPerBatch: number;
  programManager: ProgramManagerLike;
  finalizeTextureCount(count: number): void;
};

type GameLike = {
  renderer?: {
    renderNodes?: { getNode(name: string): unknown } | null;
  } | null;
  events: {
    on(event: string, fn: () => void): unknown;
    off(event: string, fn: () => void): unknown;
  };
};

/**
 * Start prewarming; returns a function that stops early. No-op (returns a
 * no-op) on the Canvas renderer or a build without a quad batch handler.
 */
export function prewarmBatchShaders(gameRef: unknown): () => void {
  const game = gameRef as GameLike;
  const quad = game.renderer?.renderNodes?.getNode("BatchHandlerQuad") as
    | QuadBatchLike
    | null
    | undefined;
  if (!quad?.finalizeTextureCount || !quad.programManager) return () => {};
  const max = Math.max(1, quad.maxTexturesPerBatch | 0);
  let next = 1;
  const stop = () => game.events.off("postrender", step);
  function step(): void {
    // Batches select their own count each run, so select ours every time; a
    // variant still compiling in parallel is polled again next frame.
    quad!.finalizeTextureCount(next);
    if (!quad!.programManager.getCurrentProgramSuite()) return;
    next++;
    if (next > max) stop();
  }
  game.events.on("postrender", step);
  return stop;
}
