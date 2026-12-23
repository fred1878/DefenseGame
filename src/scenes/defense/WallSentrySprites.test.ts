import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  WALL_SENTRY_DIRECTIONS,
  WALL_SENTRY_FIRE_FPS,
  WALL_SENTRY_SHEET_ASSETS,
  wallSentryDirectionIndex,
  wallSentryTextureKey,
  wallSentryTierForWallLevel,
} from "../../content/wallSentryAssets";
import { WallSentrySprites } from "./WallSentrySprites";

const ALL_KEYS = WALL_SENTRY_SHEET_ASSETS.map((a) => a.key);

function makeSprites(
  opts: { southWall?: boolean; tier?: "tier1" | "tier2" | "tier3" } = {},
) {
  const scene = fakeScene({ textures: ALL_KEYS });
  const register = vi.fn();
  const sprites = new WallSentrySprites({
    scene: asScene(scene),
    anchors: [
      { x: 100, y: 50 },
      { x: 300, y: 50 },
    ],
    tier: opts.tier ?? "tier1",
    southWall: opts.southWall ?? false,
    depth: 0.1,
    scale: 60 / 32,
    registerWorldDraw: register,
  });
  return { scene, sprites, register };
}

describe("wall sentry assets", () => {
  it("loads all three tiers, all 8 directions and every clip", () => {
    expect(WALL_SENTRY_DIRECTIONS).toHaveLength(8);
    expect(WALL_SENTRY_SHEET_ASSETS).toHaveLength(3 * 8 * 3);
    expect(new Set(ALL_KEYS).size).toBe(ALL_KEYS.length);
    for (const key of ALL_KEYS) expect(key).toMatch(/^wall_sentry_/);
  });

  it("picks hooded tier 1 at L1-3, blue tier 2 at L4-7 and amber tier 3 at L8+", () => {
    expect(wallSentryTierForWallLevel(1)).toBe("tier1");
    expect(wallSentryTierForWallLevel(3)).toBe("tier1");
    expect(wallSentryTierForWallLevel(4)).toBe("tier2");
    expect(wallSentryTierForWallLevel(7)).toBe("tier2");
    expect(wallSentryTierForWallLevel(8)).toBe("tier3");
    expect(wallSentryTierForWallLevel(10)).toBe("tier3");
  });

  it("snaps target offsets to the 8 directions in clockwise-from-south order", () => {
    // +y is south on screen.
    const cases: Array<[number, number, string]> = [
      [0, 10, "south"],
      [10, 10, "south-east"],
      [10, 0, "east"],
      [10, -10, "north-east"],
      [0, -10, "north"],
      [-10, -10, "north-west"],
      [-10, 0, "west"],
      [-10, 10, "south-west"],
    ];
    for (const [dx, dy, dir] of cases) {
      expect(
        WALL_SENTRY_DIRECTIONS[wallSentryDirectionIndex(dx, dy, false)],
      ).toBe(dir);
    }
    // On a south wall the sprite is flipY, so a target up-right mirrors to SE.
    expect(
      WALL_SENTRY_DIRECTIONS[wallSentryDirectionIndex(10, -10, true)],
    ).toBe("south-east");
    expect(wallSentryDirectionIndex(0, 0, false)).toBe(0);
  });
});

describe("WallSentrySprites", () => {
  it("creates one sprite per anchor at the band depth and scale", () => {
    const { scene, register } = makeSprites();
    const made = scene.made("sprite");
    expect(made).toHaveLength(2);
    expect(made[0]!.x).toBe(100);
    expect(made[0]!.y).toBe(50);
    expect(made[0]!.last("setScale")).toEqual([60 / 32]);
    expect(made[0]!.last("setDepth")).toEqual([0.1]);
    expect(made[0]!.last("setFlipY")).toEqual([false]);
    expect(made[0]!.last("setName")).toEqual(["wallSentry_0"]);
    expect(made[1]!.last("setName")).toEqual(["wallSentry_1"]);
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("faces up into the field with flipY on a south wall", () => {
    const { scene } = makeSprites({
      southWall: true,
      tier: "tier2",
    });
    const sprite = scene.made("sprite")[0]!;
    expect(sprite.last("setFlipY")).toEqual([true]);
  });

  it("aims the fire clip at the target and returns to idle after 10 frames", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.playFire(0, 150, 0);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "north-east", "fire"),
      0,
    ]);
    // 10 frames at 12 fps settle back to the idle clip, same facing.
    for (let i = 0; i < 8; i++) sprites.tick(100);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "north-east", "fire"),
      9,
    ]);
    sprites.tick(100);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "north-east", "idle"),
      0,
    ]);
    // Idle loops once per second (2 frames -> 500 ms each).
    sprites.tick(500);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "north-east", "idle"),
      1,
    ]);
    sprites.tick(500);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "north-east", "idle"),
      0,
    ]);
  });

  it("queues a shot that lands mid-clip instead of restarting the recoil", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.playFire(0, 150, 0);
    for (let i = 0; i < 4; i++) sprites.tick(100);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "north-east", "fire"),
      4,
    ]);
    // A due-south shot arrives while the north-east recoil is still playing.
    sprites.playFire(0, 100, 150);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "north-east", "fire"),
      4,
    ]);
    sprites.tick(500);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "south", "fire"),
      0,
    ]);
  });

  it("starts only the latest queued shot and facing after the clip ends", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    sprites.playFire(0, 150, 0);
    sprites.tick(300);
    sprites.playFire(0, 100, 150);
    sprites.playFire(0, 250, 50);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "north-east", "fire"),
      3,
    ]);
    sprites.tick(600);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "east", "fire"),
      0,
    ]);
  });

  it("plays every fire frame in order when shots keep arriving mid-clip", () => {
    const { scene, sprites } = makeSprites({ tier: "tier3" });
    const left = scene.made("sprite")[0]!;
    // 100 ms shots are far faster than the ~833 ms fire clip.
    for (let t = 0; t < 1800; t += 20) {
      if (t % 100 === 0) sprites.playFire(0, 150, 0);
      sprites.tick(20);
    }
    const calls = left.callsTo("setTexture");
    expect(calls.every(([key]) => String(key).endsWith("_fire"))).toBe(true);
    const fireFrames = calls.map(([, frame]) => Number(frame));
    expect(fireFrames.length).toBeGreaterThanOrEqual(20);
    expect(fireFrames).toEqual(fireFrames.map((_, i) => i % 10));
    // Once the shots stop, the queued clip finishes and idle resumes.
    sprites.tick(1700);
    expect(left.last("setTexture")?.[0]).toBe(
      wallSentryTextureKey("tier3", "north-east", "idle"),
    );
  });

  it("ignores a zero-time tick and a shot for a missing sentry", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    const before = left.callsTo("setTexture").length;
    sprites.tick(0);
    sprites.playFire(5, 150, 0);
    expect(left.callsTo("setTexture")).toHaveLength(before);
  });

  it("switches every sentry to the broken clip and back to idle", () => {
    const { scene, sprites } = makeSprites();
    const sentries = scene.made("sprite");
    const expectClip = (clip: "broken" | "idle") => {
      for (const sentry of sentries) {
        expect(sentry.last("setTexture")).toEqual([
          wallSentryTextureKey("tier1", "south", clip),
          0,
        ]);
      }
    };
    sprites.setBroken(true);
    expectClip("broken");
    sprites.tick(1000);
    expectClip("broken");
    sprites.setBroken(false);
    expectClip("idle");
  });

  it("speeds the fire clip up per tier so it ends before the next shot", () => {
    for (const tier of ["tier2", "tier3"] as const) {
      const { scene, sprites } = makeSprites({ tier });
      const left = scene.made("sprite")[0]!;
      sprites.playFire(0, 150, 0);
      const fireKey = wallSentryTextureKey(tier, "north-east", "fire");
      const idleKey = wallSentryTextureKey(tier, "north-east", "idle");
      // Tier 2 plays at 14 fps (about 714 ms); tier 3 at 16 fps (625 ms).
      const clipMs = 10000 / WALL_SENTRY_FIRE_FPS[tier];
      sprites.tick(clipMs - 20);
      expect(left.last("setTexture")).toEqual([fireKey, 9]);
      // A small margin clears the floating-point frame length.
      sprites.tick(30);
      expect(left.last("setTexture")).toEqual([idleKey, 0]);
    }
  });

  it("starts the two sentries half an idle loop apart", () => {
    const { scene, sprites } = makeSprites();
    const [left, right] = scene.made("sprite");
    // 2-frame idle loop: 500 ms per frame. The right sentry starts 500 ms in.
    if (!left || !right) throw new Error("expected two sentry sprites");
    sprites.tick(10);
    expect(left.last("setTexture")).toBeUndefined();
    expect(right.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "south", "idle"),
      1,
    ]);
  });

  it("bobs while idle and rests on the anchor during other clips", () => {
    const { scene, sprites } = makeSprites();
    const left = scene.made("sprite")[0]!;
    // sin(500 / 300) rounds to +1 px above the anchor at y = 50.
    sprites.tick(500);
    expect(left.last("setY")).toEqual([51]);
    sprites.playFire(0, 150, 0);
    sprites.tick(100);
    expect(left.last("setY")).toEqual([50]);
    sprites.setBroken(true);
    sprites.tick(100);
    expect(left.last("setY")).toEqual([50]);
  });

  it("creates sprites even when the textures are not loaded", () => {
    const scene = fakeScene();
    const register = vi.fn();
    new WallSentrySprites({
      scene: asScene(scene),
      anchors: [{ x: 0, y: 0 }],
      tier: "tier1",
      southWall: false,
      depth: 0.1,
      scale: 1,
      registerWorldDraw: register,
    });
    const made = scene.made("sprite");
    expect(made).toHaveLength(1);
    expect(made[0]!.args[2]).toBe(
      wallSentryTextureKey("tier1", "south", "idle"),
    );
    expect(register).toHaveBeenCalledWith(made[0]);
  });
});
