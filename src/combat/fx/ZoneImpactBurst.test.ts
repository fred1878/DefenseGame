import { describe, expect, it, vi } from "vitest";
import { LOBBER_TELEGRAPH_PALETTE } from "./ArrowRainTelegraph";
import { spawnZoneImpactBurst } from "./ZoneImpactBurst";

type TweenConfig = {
  targets: { t: number };
  duration: number;
  onUpdate: () => void;
  onComplete: () => void;
};

function makeScene() {
  const gfx = {
    scene: { registry: { get: () => undefined } },
    setDepth: vi.fn(),
    clear: vi.fn(),
    fillStyle: vi.fn(),
    fillCircle: vi.fn(),
    lineStyle: vi.fn(),
    strokeCircle: vi.fn(),
    lineBetween: vi.fn(),
    destroy: vi.fn(),
  };
  gfx.setDepth.mockReturnValue(gfx);
  const tweens: TweenConfig[] = [];
  const scene = {
    registry: { get: () => undefined },
    add: { graphics: vi.fn(() => gfx) },
    tweens: { add: vi.fn((config: TweenConfig) => tweens.push(config)) },
  } as unknown as import("phaser").Scene;
  return { scene, gfx, tweens };
}

describe("spawnZoneImpactBurst", () => {
  it("draws a flash on the zone and cleans it up", () => {
    const { scene, gfx, tweens } = makeScene();

    spawnZoneImpactBurst(scene, 40, -20, 88, LOBBER_TELEGRAPH_PALETTE);

    expect(gfx.setDepth).toHaveBeenCalled();
    expect(gfx.fillCircle).toHaveBeenCalledWith(40, -20, expect.any(Number));
    expect(gfx.strokeCircle).toHaveBeenCalledWith(40, -20, expect.any(Number));
    expect(gfx.lineBetween).toHaveBeenCalledTimes(8);
    expect(tweens).toHaveLength(1);
    expect(tweens[0]!.duration).toBe(260);

    // Mid-flash the ring is wider than at the start.
    const startRadius = gfx.strokeCircle.mock.calls[0]![2] as number;
    tweens[0]!.targets.t = 0.5;
    tweens[0]!.onUpdate();
    const midRadius = gfx.strokeCircle.mock.calls.at(-1)![2] as number;
    expect(midRadius).toBeGreaterThan(startRadius);

    tweens[0]!.onComplete();
    expect(gfx.destroy).toHaveBeenCalled();
  });

  it("uses the palette it was given", () => {
    const { scene, gfx } = makeScene();
    spawnZoneImpactBurst(scene, 0, 0, 50, LOBBER_TELEGRAPH_PALETTE);
    expect(gfx.fillStyle).toHaveBeenCalledWith(
      LOBBER_TELEGRAPH_PALETTE.inner,
      expect.any(Number),
    );
    expect(gfx.lineStyle).toHaveBeenCalledWith(
      4,
      LOBBER_TELEGRAPH_PALETTE.stroke,
      expect.any(Number),
    );
  });
});
