import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene, finishTween } from "../../test/fakeScene";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { enemiesInCone } from "../rules/spellMechanics";
import { FIRE_BLAST_FX_TEXTURE } from "../../content/fireBlastFxAssets";
import {
  fireConeFlameLayout,
  playConeOfFireFan,
  spawnFireConeFan,
} from "./ConeOfFireFanFx";

/** How far past the wedge's walls a stray flame tip may poke, in degrees. */
const EDGE_SLACK_DEG = 8;
/** How far past the range arc a stray flame tip may poke, as a share of it. */
const RANGE_SLACK = 0.06;

/** Cone of Fire's authored arc: 72° wide, 220 WU long. */
const CONE_ARC_DEG = 72;
const CONE_RANGE_PX = 220;
/** Ring counts of the fan, near to far. */
const RING_COUNTS = [1, 2, 3, 4, 5, 6];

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

  it("runs the flames outward from the caster in widening rings", () => {
    const scene = fireScene();
    spawnFireConeFan(asScene(scene), 0, 0, 0, CONE_RANGE_PX, CONE_ARC_DEG);
    const flames = flamesOf(scene);

    // Every flame erupts right at the caster, not a third of the way out.
    for (const flame of flames) {
      expect(distanceOf(flame)).toBeGreaterThan(0);
      expect(distanceOf(flame)).toBeLessThan(CONE_RANGE_PX * 0.06);
    }

    for (const cfg of scene.tweenConfigs) finishTween(cfg);
    let from = 0;
    let previousEnd = 0;
    for (const count of RING_COUNTS) {
      const ring = flames.slice(from, from + count).map(distanceOf);
      from += count;
      expect(Math.min(...ring)).toBeGreaterThan(previousEnd - 30);
      previousEnd = Math.max(...ring);
    }
  });

  it("turns each flame's tongues along its ray from the caster", () => {
    const facing = Phaser.Math.DegToRad(-90);
    const scene = fireScene();
    spawnFireConeFan(asScene(scene), 0, 0, facing, CONE_RANGE_PX, CONE_ARC_DEG);
    for (const cfg of scene.tweenConfigs) finishTween(cfg);

    for (const flame of flamesOf(scene)) {
      // The sheet's tongues point up (-Y) at rotation 0; rotating by the ray
      // plus a quarter turn must send "up" out along the ray.
      const rotation = flame.last("setRotation")?.[0] as number;
      const up = {
        x: Math.sin(rotation),
        y: -Math.cos(rotation),
      };
      const ray = Math.atan2(flame.y, flame.x);
      expect(up.x).toBeCloseTo(Math.cos(ray), 6);
      expect(up.y).toBeCloseTo(Math.sin(ray), 6);
      // And the ray stays inside the cone around the aim.
      const gap = ray - facing;
      const off = Math.abs(Math.atan2(Math.sin(gap), Math.cos(gap)));
      // Outer flames may lean a few degrees past the wall so their tips fill
      // the edge; the ray itself stays close to the cone.
      expect(off).toBeLessThanOrEqual(
        Phaser.Math.DegToRad(CONE_ARC_DEG / 2 + EDGE_SLACK_DEG),
      );
    }
  });

  it("lands every flame on ground the damage wedge hits, in any direction", () => {
    const range = CONE_RANGE_PX;
    const half = Phaser.Math.DegToRad(CONE_ARC_DEG / 2);
    for (const deg of [0, -90, 135, 180]) {
      const facing = Phaser.Math.DegToRad(deg);
      const scene = fireScene();
      spawnFireConeFan(asScene(scene), 40, 25, facing, range, CONE_ARC_DEG);
      for (const cfg of scene.tweenConfigs) finishTween(cfg);
      // The flame centres, treated as enemies with no body, all take the hit.
      const spots = flamesOf(scene).map((f, i) => ({
        id: String(i),
        x: f.x,
        y: f.y,
        radius: 0,
      }));
      const hit = enemiesInCone(40, 25, facing, range, half, spots);
      expect(hit).toHaveLength(spots.length);
      // Each outer flame's centre sits at most a little past a wall.
      for (const spot of spots) {
        const gap = Math.atan2(spot.y - 25, spot.x - 40) - facing;
        const off = Math.abs(Math.atan2(Math.sin(gap), Math.cos(gap)));
        expect(off).toBeLessThanOrEqual(
          half + Phaser.Math.DegToRad(EDGE_SLACK_DEG),
        );
      }
    }
  });

  it("places the fan around the caster, wherever it stands", () => {
    const scene = fireScene();
    spawnFireConeFan(asScene(scene), 300, -140, 0, CONE_RANGE_PX, CONE_ARC_DEG);
    for (const cfg of scene.tweenConfigs) finishTween(cfg);
    const ends = flamesOf(scene).map((f) => ({ x: f.x - 300, y: f.y + 140 }));
    // Facing east: every flame is east of the caster, none behind it.
    for (const end of ends) expect(end.x).toBeGreaterThan(0);
  });

  it("fades a flame in, holds it, then fades it out", () => {
    const scene = fireScene();
    spawnFireConeFan(asScene(scene), 0, 0, 0, CONE_RANGE_PX, CONE_ARC_DEG);
    const cfg = scene.tweenConfigs[0]!;
    const progress = cfg.targets as { value: number };
    progress.value = 0.075;
    cfg.onUpdate?.();
    expect(flamesOf(scene)[0]!.alpha).toBeCloseTo(0.5, 6);

    progress.value = 0.5;
    cfg.onUpdate?.();
    expect(flamesOf(scene)[0]!.alpha).toBe(1);

    progress.value = 0.9;
    cfg.onUpdate?.();
    expect(flamesOf(scene)[0]!.alpha).toBeCloseTo(0.5, 6);
  });

  it("throws when the ground-flame texture is missing", () => {
    const scene = fakeScene({ textures: [], anims: [] });
    expect(() =>
      playConeOfFireFan(asScene(scene), 0, 0, 0, 100, CONE_ARC_DEG),
    ).toThrow(/PVFX texture missing.*cone_of_fire/);
  });
});

/** Corners of one flame laid out by the fan, in the aim's frame (x along it). */
function flameCorners(slot: ReturnType<typeof fireConeFlameLayout>[number]) {
  const distance = Math.hypot(slot.along, slot.across);
  const ray = Math.atan2(slot.across, slot.along);
  const corners: { x: number; y: number }[] = [];
  for (const u of [-1, 1]) {
    for (const v of [-1, 1]) {
      const along = distance + (u * slot.length) / 2;
      const across = (v * slot.width) / 2;
      corners.push({
        x: along * Math.cos(ray) - across * Math.sin(ray),
        y: along * Math.sin(ray) + across * Math.cos(ray),
      });
    }
  }
  return corners;
}

describe("cone of fire flame layout", () => {
  const cones = [
    { range: 220, arc: 72 },
    // Drain: the other channeled cone that draws this fan.
    { range: 170, arc: 70 },
    { range: 90, arc: 72 },
  ];

  for (const { range, arc } of cones) {
    describe(`${arc}° cone, ${range} px long`, () => {
      const layout = fireConeFlameLayout(range, arc);
      const half = Phaser.Math.DegToRad(arc / 2);

      it("keeps every flame centre inside the hit wedge", () => {
        for (const slot of layout) {
          const r = Math.hypot(slot.along, slot.across);
          expect(r).toBeLessThanOrEqual(range + 1e-6);
          // Same half-angle test the damage uses.
          const off = Math.abs(Math.atan2(slot.across, slot.along));
          expect(off).toBeLessThanOrEqual(half + 1e-9);
        }
      });

      it("lets only stray tips poke a little past the wedge walls and arc", () => {
        for (const slot of layout) {
          for (const c of flameCorners(slot)) {
            expect(Math.hypot(c.x, c.y)).toBeLessThanOrEqual(
              range * (1 + RANGE_SLACK),
            );
            const off = Math.abs(Math.atan2(c.y, c.x));
            expect(off).toBeLessThanOrEqual(
              half + Phaser.Math.DegToRad(EDGE_SLACK_DEG),
            );
          }
        }
      });

      it("starts at the caster and reaches the range arc", () => {
        const near = Math.min(
          ...layout.map((s) => Math.hypot(s.along, s.across) - s.length / 2),
        );
        const far = Math.max(
          ...layout.map((s) => Math.hypot(s.along, s.across) + s.length / 2),
        );
        expect(near).toBeLessThanOrEqual(range * 0.1);
        expect(far).toBeGreaterThanOrEqual(range * 0.95);
        expect(far).toBeLessThanOrEqual(range * (1 + RANGE_SLACK));
      });

      it("covers the arc: each ring spans most of the cone's width", () => {
        const rings = new Map<number, typeof layout>();
        for (const slot of layout) {
          rings.set(slot.ring, [...(rings.get(slot.ring) ?? []), slot]);
        }
        for (const slots of rings.values()) {
          const ys = slots.flatMap((s) => flameCorners(s).map((c) => c.y));
          const covered = Math.max(...ys) - Math.min(...ys);
          const centre = slots[0]!;
          const cone =
            2 *
            Math.tan(half) *
            (Math.hypot(centre.along, centre.across) - centre.length / 2);
          // The ring reaches the walls: at least the full cone width.
          expect(covered).toBeGreaterThanOrEqual(cone * 0.95);
        }
      });
    });
  }

  it("scales with the cone, not with fixed pixel sizes", () => {
    const big = fireConeFlameLayout(220, 72);
    const small = fireConeFlameLayout(110, 72);
    expect(small).toHaveLength(big.length);
    for (let i = 0; i < big.length; i++) {
      expect(small[i]!.width).toBeCloseTo(big[i]!.width / 2, 6);
      expect(small[i]!.along).toBeCloseTo(big[i]!.along / 2, 6);
    }
  });
});
