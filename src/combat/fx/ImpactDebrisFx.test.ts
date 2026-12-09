import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { asScene, finishTween, fakeScene } from "../../test/fakeScene";
import {
  destroyImpactDebrisFx,
  spawnEnemySpawnFx,
  spawnPlayerMeleeHitFx,
  spawnWallImpactFx,
} from "./ImpactDebrisFx";

describe("spawnWallImpactFx", () => {
  it("flashes at the contact point and throws stone chips", () => {
    const scene = fakeScene();
    const register = vi.fn();
    expect(spawnWallImpactFx(asScene(scene), 12, -300, "stone", register)).toBe(
      true,
    );

    // Flash disc + white-hot core, both at the contact point above nameplates.
    const arcs = scene.made("circle");
    expect(arcs).toHaveLength(2);
    for (const arc of arcs) {
      expect(arc.last("setPosition")).toEqual([12, -290]);
      expect(arc.last("setDepth")).toEqual([DEFENSE_RENDER_DEPTH.impactFx]);
    }
    expect(arcs[0]!.last("setFillStyle")).toEqual([0xffcf94, 0.72]);

    const chips = scene.made("rectangle");
    expect(chips).toHaveLength(9);
    for (const chip of chips) {
      expect(chip.last("setPosition")).toEqual([12, -290]);
      expect(chip.last("setDepth")).toEqual([DEFENSE_RENDER_DEPTH.impactFx]);
    }
    expect(register).toHaveBeenCalledTimes(11);
  });

  it("throws fewer, longer splinters for a wooden structure", () => {
    const scene = fakeScene();
    spawnWallImpactFx(asScene(scene), 0, 0, "wood");
    const splinters = scene.made("rectangle");
    expect(splinters).toHaveLength(8);
    expect(splinters[0]!.width).toBe(14);
    expect(splinters[0]!.height).toBe(5);
  });

  it("throttles bursts inside the interval and draws again after it", () => {
    const scene = fakeScene();
    spawnWallImpactFx(asScene(scene), 0, 0, "stone");
    expect(spawnWallImpactFx(asScene(scene), 0, 0, "stone")).toBe(false);
    expect(scene.made("circle")).toHaveLength(2);
    expect(scene.made("rectangle")).toHaveLength(9);

    scene.time.now = 41;
    expect(spawnWallImpactFx(asScene(scene), 0, 0, "stone")).toBe(true);
  });

  it("recycles finished flashes and debris instead of allocating", () => {
    const scene = fakeScene();
    spawnWallImpactFx(asScene(scene), 0, 0, "stone");
    for (const cfg of scene.tweenConfigs) finishTween(cfg);
    const objects = scene.created.length;

    scene.time.now = 200;
    spawnWallImpactFx(asScene(scene), 5, 5, "stone");
    expect(scene.created).toHaveLength(objects);
    expect(scene.made("circle")[0]!.last("setPosition")).toEqual([5, 15]);
  });

  it("needs no art assets: the whole effect is generated shapes", () => {
    const scene = fakeScene();
    expect(spawnWallImpactFx(asScene(scene), 0, 0, "stone")).toBe(true);
    expect(scene.made("image")).toHaveLength(0);
    expect(scene.made("rectangle")).toHaveLength(9);
  });
});

describe("spawnEnemySpawnFx", () => {
  it("drops a dust ring and motes under a new enemy", () => {
    const scene = fakeScene();
    const register = vi.fn();
    spawnEnemySpawnFx(asScene(scene), 40, 500, register);

    const [ring] = scene.made("circle");
    expect(ring!.last("setPosition")).toEqual([40, 500]);
    expect(ring!.last("setDepth")).toEqual([DEFENSE_RENDER_DEPTH.enemy - 0.5]);
    expect(scene.made("rectangle")).toHaveLength(6);
    expect(register).toHaveBeenCalledTimes(7);
  });
});

describe("destroyImpactDebrisFx", () => {
  it("destroys every pooled object and rebuilds on the next hit", () => {
    const scene = fakeScene();
    spawnWallImpactFx(asScene(scene), 0, 0, "stone");
    spawnEnemySpawnFx(asScene(scene), 0, 0);
    const pooled = [...scene.created];

    destroyImpactDebrisFx(asScene(scene));
    expect(pooled.every((go) => go.destroyed)).toBe(true);

    scene.time.now = 500;
    spawnWallImpactFx(asScene(scene), 0, 0, "stone");
    // previous disc + core + dust ring, then a fresh disc and core
    expect(scene.made("circle")).toHaveLength(5);
  });

  it("is a no-op without a pool", () => {
    expect(() => destroyImpactDebrisFx(asScene(fakeScene()))).not.toThrow();
  });
});

describe("spawnPlayerMeleeHitFx", () => {
  it("flashes at the hero and throws additive sparks along the swing", () => {
    const scene = fakeScene();
    const register = vi.fn();
    spawnPlayerMeleeHitFx(asScene(scene), 40, 60, Math.PI / 2, register);

    const [flash] = scene.made("circle");
    expect(scene.made("circle")).toHaveLength(1);
    expect(flash!.last("setPosition")).toEqual([40, 60]);
    expect(flash!.last("setBlendMode")).toEqual([Phaser.BlendModes.ADD]);

    const sparks = scene.made("rectangle");
    expect(sparks).toHaveLength(8);
    for (const spark of sparks) {
      expect(spark.last("setPosition")).toEqual([40, 60]);
      expect(spark.last("setBlendMode")).toEqual([Phaser.BlendModes.ADD]);
      // No dark rim on a spark.
      expect(spark.callsTo("setStrokeStyle")).toHaveLength(0);
      const angle = spark.last("setRotation")![0] as number;
      expect(Math.abs(angle - Math.PI / 2)).toBeLessThanOrEqual(
        (Math.PI / 180) * 35 + 1e-9,
      );
    }
    // Flash tween + one tween per spark; every spark fades out.
    expect(scene.tweenConfigs).toHaveLength(9);
    expect(register).toHaveBeenCalledTimes(9);
  });

  it("recycles sparks and the flash instead of allocating again", () => {
    const scene = fakeScene();
    spawnPlayerMeleeHitFx(asScene(scene), 0, 0, 0);
    for (const cfg of scene.tweenConfigs) finishTween(cfg);
    const objects = scene.created.length;
    spawnPlayerMeleeHitFx(asScene(scene), 5, 5, 0);
    expect(scene.created).toHaveLength(objects);
  });

  it("is cleared with the other impact pools on shutdown", () => {
    const scene = fakeScene();
    spawnPlayerMeleeHitFx(asScene(scene), 0, 0, 0);
    destroyImpactDebrisFx(asScene(scene));
    expect(scene.created.every((go) => go.destroyed)).toBe(true);
  });
});
