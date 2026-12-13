import { describe, expect, it } from "vitest";
import { propDepth, syncFootDepth } from "./worldDepth";

/**
 * Foot-y draw order cost with a night's worst crowd: 120 walking bodies and 20
 * standing props. Measures the sync itself, the number of `setDepth` writes it
 * makes, and how often a body ties a prop's depth (the palisade case).
 * Opt-in: `npm run perf` (PERF=1). Compare on the same machine only.
 */
const enabled = process.env.PERF === "1";

/** Half a shipped field's height at the 2× baseline (`night-crossroads`). */
const HALF_H = 832;
const BODIES = 120;
/** Palisades and rocks a busy night stands on the field. */
const PROPS = 20;
/** Enemy walk speed in px/s (the crowd crosses the field in a few seconds). */
const SPEED_PX_S = 100;
const FRAME_MS = 1000 / 60;

type FakeSprite = {
  y: number;
  displayHeight: number;
  originY: number;
  alpha: number;
  depth: number;
  setDepth(value: number): void;
};

function sprite(y: number, displayHeight: number, depth = 0): FakeSprite {
  const go: FakeSprite = {
    y,
    displayHeight,
    originY: 0.5,
    alpha: 1,
    depth,
    setDepth(value: number) {
      go.depth = value;
    },
  };
  return go;
}

function measure(frames: number) {
  // Bodies start spread across the field, each on its own line of travel.
  const bodies = Array.from({ length: BODIES }, (_, i) =>
    sprite(-HALF_H + ((i * 137) % (HALF_H * 2)), 40),
  );
  const props = Array.from({ length: PROPS }, (_, i) =>
    sprite(-HALF_H + 80 + i * 80, 64),
  );
  const propDepths = props.map((p) => propDepth(p, HALF_H));
  const stepPx = (SPEED_PX_S * FRAME_MS) / 1000;
  let writes = 0;
  let ties = 0;

  const frame = () => {
    for (const body of bodies) {
      const before = body.depth;
      syncFootDepth(body, HALF_H);
      if (body.depth !== before) writes += 1;
      if (propDepths.includes(body.depth)) ties += 1;
      body.y += stepPx;
      if (body.y > HALF_H) body.y = -HALF_H;
    }
  };

  for (let i = 0; i < 120; i++) frame(); // warm-up
  writes = 0;
  ties = 0;
  const samples: number[] = [];
  for (let round = 0; round < 5; round++) {
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) frame();
    samples.push((performance.now() - t0) / frames);
  }
  samples.sort((a, b) => a - b);
  return {
    msPerFrame: Number(samples[Math.floor(samples.length / 2)]!.toFixed(3)),
    writesPerFrame: Number((writes / (frames * 5)).toFixed(1)),
    tiesPerFrame: Number((ties / (frames * 5)).toFixed(2)),
  };
}

describe.skipIf(!enabled)("worldDepth perf", () => {
  it("reports the sync cost, the depth writes and the prop ties", () => {
    const result = measure(200);
    process.stdout.write(
      `\nfoot-depth sync perf (ms/frame, ${BODIES} bodies + ${PROPS} props): ${JSON.stringify(result)}\n`,
    );
    expect(result.msPerFrame).toBeGreaterThan(0);
  }, 300_000);
});
