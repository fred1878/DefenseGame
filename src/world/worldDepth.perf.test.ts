import { describe, expect, it } from "vitest";
import { propDepth, syncFootDepth } from "./worldDepth";

/**
 * Foot-y draw order cost with a night's worst crowd: 120 walking bodies and 20
 * standing props. Reports the sync time, its `setDepth` writes and how often a
 * body ties a prop's depth (the palisade case). Opt-in: `npm run perf` (PERF=1).
 */
const enabled = process.env.PERF === "1";

/** Half a shipped field's height at the 2× baseline (`night-crossroads`). */
const HALF_H = 832;
const BODIES = 120;
/** Palisades and rocks a busy night stands on the field. */
const PROPS = 20;
/** A body's walk per frame at 100 px/s. */
const STEP_PX = 100 / 60;
const FRAMES = 200;

type FakeSprite = {
  y: number;
  displayHeight: number;
  depth: number;
  setDepth(value: number): void;
};

function sprite(y: number, displayHeight: number): FakeSprite {
  const go: FakeSprite = {
    y,
    displayHeight,
    depth: 0,
    setDepth(value) {
      go.depth = value;
    },
  };
  return go;
}

describe.skipIf(!enabled)("worldDepth perf", () => {
  it("reports the sync cost, the depth writes and the prop ties", () => {
    // Bodies start spread across the field, each on its own line of travel.
    const bodies = Array.from({ length: BODIES }, (_, i) =>
      sprite(-HALF_H + ((i * 137) % (HALF_H * 2)), 40),
    );
    const props = Array.from({ length: PROPS }, (_, i) =>
      sprite(-HALF_H + 80 + i * 80, 64),
    );
    const propDepths = props.map((p) => propDepth(p, HALF_H));
    let writes = 0;
    let ties = 0;
    const frame = () => {
      for (const body of bodies) {
        const before = body.depth;
        syncFootDepth(body, HALF_H);
        if (body.depth !== before) writes += 1;
        if (propDepths.includes(body.depth)) ties += 1;
        body.y += STEP_PX;
        if (body.y > HALF_H) body.y = -HALF_H;
      }
    };

    for (let i = 0; i < 120; i++) frame(); // warm up, JIT settled
    writes = 0;
    ties = 0;
    const samples: number[] = [];
    for (let round = 0; round < 5; round++) {
      const t0 = performance.now();
      for (let i = 0; i < FRAMES; i++) frame();
      samples.push((performance.now() - t0) / FRAMES);
    }
    samples.sort((a, b) => a - b);
    const result = {
      msPerFrame: Number(samples[2]!.toFixed(3)),
      writesPerFrame: Number((writes / (FRAMES * 5)).toFixed(1)),
      tiesPerFrame: Number((ties / (FRAMES * 5)).toFixed(2)),
    };
    process.stdout.write(
      `\nfoot-depth sync perf (ms/frame, ${BODIES} bodies + ${PROPS} props): ${JSON.stringify(result)}\n`,
    );
    expect(result.msPerFrame).toBeGreaterThan(0);
  }, 300_000);
});
