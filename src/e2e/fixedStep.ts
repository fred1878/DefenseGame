/**
 * E2E-only fixed-timestep driver for the real-fight harness: the browser's
 * animation-frame loop is put to sleep and the harness advances the game
 * itself, `stepMs` of game time per frame, as fast as the CPU allows. Game
 * time, spawns and physics then no longer depend on the machine's frame
 * rate, the clock starts at 0 instead of the page's boot time, and
 * Math.random is seeded so a replay can repeat a fight. Frames are stepped
 * headless (update only, no rendering) unless asked to render.
 */
import { createRng, seedGameplay } from "../core/rng";

export type FixedStepGame = {
  loop: {
    sleep(): void;
    wake(seamless?: boolean): void;
    time: number;
    delta: number;
    frame: number;
  };
  headlessStep(time: number, delta: number): void;
  /** Update and render one frame. */
  step(time: number, delta: number): void;
};

/** Small seeded PRNG (mulberry32), returns floats in [0, 1). */
export const seededRandom: (seed: number) => () => number = createRng;

type State = {
  time: number;
  stepMs: number;
  renderEvery: number;
  frames: number;
  random: () => number;
};

let state: State | null = null;
let nativeRandom: (() => number) | null = null;

export function fixedStepActive(): boolean {
  return state !== null;
}

/**
 * Stop the animation-frame loop and seed Math.random. `renderEvery` > 0
 * also renders every that many frames (0: never render).
 */
export function startFixedStep(
  game: FixedStepGame,
  stepMs: number,
  seed: number,
  renderEvery = 0,
): void {
  const resuming = state !== null;
  if (state) stopFixedStep(game);
  game.loop.sleep();
  nativeRandom = Math.random;
  const random = seededRandom(seed);
  Math.random = random;
  // Gameplay rolls use their own seeded stream; replay them from the same seed.
  seedGameplay(seed);
  // A fresh page starts the fight clock at 0, not at the page's boot time: a
  // night's timers fire on game time, so a boot clock of 0.3-2 s puts a delay
  // that is an exact multiple of the step either side of its boundary (the
  // 1600 ms spawn fired at frame 96 or 97), and the same save played a
  // different fight. A restart keeps the clock it already has.
  state = {
    time: resuming ? game.loop.time : 0,
    stepMs,
    renderEvery,
    frames: 0,
    random,
  };
}

/** Advance `frames` fixed steps; returns the game time reached. */
export function stepGame(game: FixedStepGame, frames: number): number {
  if (!state) return game.loop.time;
  for (let i = 0; i < frames; i++) {
    state.time += state.stepMs;
    game.loop.time = state.time;
    game.loop.delta = state.stepMs;
    game.loop.frame += 1;
    state.frames += 1;
    const render =
      state.renderEvery > 0 && state.frames % state.renderEvery === 0;
    if (render) game.step(state.time, state.stepMs);
    else game.headlessStep(state.time, state.stepMs);
  }
  return state.time;
}

/** Restore Math.random, the run seed and the animation-frame loop. */
export function stopFixedStep(game: FixedStepGame): void {
  if (!state) return;
  if (nativeRandom) Math.random = nativeRandom;
  nativeRandom = null;
  seedGameplay(null);
  state = null;
  game.loop.wake(true);
}
