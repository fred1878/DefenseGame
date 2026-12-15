import { describe, expect, it } from "vitest";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  MAX_BATTLEFIELD_DECALS,
  destroyBattlefieldDecals,
  stampBattlefieldDecal,
} from "./BattlefieldDecals";

/** Distances from each vertex of one `fillPoints` call to the scar centre. */
function blobRadii(args: unknown[], cx: number, cy: number): number[] {
  const points = args[0] as Array<{ x: number; y: number }>;
  return points.map((p) => Math.hypot(p.x - cx, p.y - cy));
}

describe("stampBattlefieldDecal", () => {
  it("draws one ragged scar on the floor layer at the blast point", () => {
    const scene = fakeScene();
    stampBattlefieldDecal(asScene(scene), 100, 200, 100);

    const gfx = scene.made("graphics")[0]!;
    expect(scene.made("graphics")).toHaveLength(1);
    expect(gfx.last("setDepth")).toEqual([DEFENSE_RENDER_DEPTH.groundDecal]);

    const blobs = gfx.callsTo("fillPoints");
    // A soot blob, then the darker charred core over it.
    expect(blobs).toHaveLength(2);
    const soot = blobRadii(blobs[0]!, 100, 200);
    const core = blobRadii(blobs[1]!, 100, 200);

    // Smaller than the fight: the blast radius is 100, the scar stays well in.
    expect(Math.max(...soot)).toBeLessThan(100 * 0.3 * 1.07);
    // Uneven: the rim radius moves a lot from vertex to vertex.
    expect(Math.max(...soot) - Math.min(...soot)).toBeGreaterThan(3);
    expect(Math.max(...core)).toBeLessThan(Math.max(...soot));
  });

  it("brightens the cracks on a small scar so they still read", () => {
    const brightness = (blastRadiusPx: number): number => {
      const scene = fakeScene();
      stampBattlefieldDecal(asScene(scene), 0, 0, blastRadiusPx);
      const color = scene
        .made("graphics")[0]!
        .callsTo("lineStyle")[0]![1] as number;
      return ((color >> 16) & 0xff) + ((color >> 8) & 0xff) + (color & 0xff);
    };
    expect(brightness(50)).toBeGreaterThan(brightness(300));
  });

  it("never strokes an outline, so no pale ring can show", () => {
    const scene = fakeScene();
    stampBattlefieldDecal(asScene(scene), 0, 0, 80);
    const gfx = scene.made("graphics")[0]!;
    expect(gfx.callsTo("strokeCircle")).toHaveLength(0);
  });

  it("piles every scar of a night into one graphics object", () => {
    const scene = fakeScene();
    for (let i = 0; i < 5; i++) {
      stampBattlefieldDecal(asScene(scene), i * 10, 0, 50);
    }
    expect(scene.made("graphics")).toHaveLength(1);
  });

  it("drops the oldest scar past the cap instead of growing", () => {
    const scene = fakeScene();
    for (let i = 0; i < MAX_BATTLEFIELD_DECALS + 2; i++) {
      stampBattlefieldDecal(asScene(scene), i * 10, 0, 50);
    }
    const gfx = scene.made("graphics")[0]!;
    // Two stamps past the cap, so the bounded set was redrawn twice.
    expect(gfx.callsTo("clear")).toHaveLength(2);
  });

  it("ignores a blast with no radius", () => {
    const scene = fakeScene();
    stampBattlefieldDecal(asScene(scene), 0, 0, 0);
    expect(scene.made("graphics")).toHaveLength(0);
  });
});

describe("destroyBattlefieldDecals", () => {
  it("drops the run's scars and starts a fresh object next night", () => {
    const scene = fakeScene();
    stampBattlefieldDecal(asScene(scene), 10, 10, 60);
    destroyBattlefieldDecals(asScene(scene));
    expect(scene.made("graphics")[0]!.destroyed).toBe(true);

    stampBattlefieldDecal(asScene(scene), 20, 20, 60);
    expect(scene.made("graphics")).toHaveLength(2);
  });

  it("is a no-op on a scene with no scars", () => {
    const scene = fakeScene();
    expect(() => destroyBattlefieldDecals(asScene(scene))).not.toThrow();
  });
});
