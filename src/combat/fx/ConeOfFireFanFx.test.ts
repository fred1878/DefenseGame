import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene, finishTween } from "../../test/fakeScene";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { FIRE_BLAST_FX_TEXTURE } from "../../content/fireBlastFxAssets";
import { playConeOfFireFan, spawnFireConeFan } from "./ConeOfFireFanFx";

/** Cone of Fire's authored arc: 72° wide, 220 WU long. */
const CONE_ARC_DEG = 72;
const CONE_RANGE_PX = 220;
/** Ring counts of the fan, near to far. */
const RING_COUNTS = [3, 4, 3];

function fireScene() {
  return fakeScene({
    textures: PVFX_FX_ASSETS.map((a) => a.key),
    anims: Object.values(PVFX_ANIM),
  });
}

function flamesOf(scene: ReturnType<typeof fireScene>) {
  return scene
    .made("sprite")
    .filter((s) => s.args[2] === PVFX_TEXTURE.groundFlames);
}

function sizeOf(sprite: ReturnType<typeof flamesOf>[number]) {
  const [width, height] = sprite.last("setDisplaySize") as [number, number];
  return { width, height };
}

function distanceOf(sprite: ReturnType<typeof flamesOf>[number]) {
  return Math.hypot(sprite.x, sprite.y);
}

describe("cone of fire fan", () => {
  it("draws the cone with travelling ground flames only", () => {
    const scene = fireScene();
    const register = vi.fn();
    playConeOfFireFan(asScene(scene), 10, 20, 0, 180, CONE_ARC_DEG, register);

    // Art only: no wedge fill left on the ground.
    expect(scene.made("graphics")).toHaveLength(0);
    const sprites = scene.made("sprite");
    expect(sprites).toHaveLength(RING_COUNTS.reduce((a, b) => a + b, 0));
    expect(
      sprites.filter((s) => s.args[2] === FIRE_BLAST_FX_TEXTURE.burst),
    ).toHaveLength(0);
    expect(register).toHaveBeenCalledTimes(sprites.length);
  });

  it("runs the flames outward from the caster in three widening rings", () => {
    const scene = fireScene();
    spawnFireConeFan(asScene(scene), 0, 0, 0, CONE_RANGE_PX, CONE_ARC_DEG);
    const flames = flamesOf(scene);

    // All flames start together near the caster.
    const starts = flames.map(distanceOf);
    expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(1e-6);
    expect(starts[0]).toBeGreaterThan(0);

    for (const cfg of scene.tweenConfigs) finishTween(cfg);
    let from = 0;
    let previousEnd = 0;
    for (const count of RING_COUNTS) {
      const ring = flames.slice(from, from + count).map(distanceOf);
      from += count;
      expect(Math.min(...ring)).toBeGreaterThan(previousEnd);
      previousEnd = Math.max(...ring);
    }
  });

  it("keeps every flame inside the 72° arc and inside the cone tip", () => {
    const scene = fireScene();
    spawnFireConeFan(asScene(scene), 0, 0, 0, CONE_RANGE_PX, CONE_ARC_DEG);
    for (const cfg of scene.tweenConfigs) finishTween(cfg);

    const arcHalfWidthPerDistance = Math.tan(
      Phaser.Math.DegToRad(CONE_ARC_DEG / 2),
    );
    for (const flame of flamesOf(scene)) {
      const distance = distanceOf(flame);
      const { width, height } = sizeOf(flame);
      // The flame is turned along the aim: its long side runs toward the tip.
      expect(distance + width / 2).toBeLessThanOrEqual(CONE_RANGE_PX);
      // Across the aim its half height must stay inside the arc wall.
      expect(height / 2).toBeLessThanOrEqual(
        distance * arcHalfWidthPerDistance,
      );
    }
  });

  it("throws when the ground-flame texture is missing", () => {
    const scene = fakeScene({ textures: [], anims: [] });
    expect(() =>
      playConeOfFireFan(asScene(scene), 0, 0, 0, 100, CONE_ARC_DEG),
    ).toThrow(/PVFX texture missing.*cone_of_fire/);
  });
});
