import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type Phaser from "phaser";
import { worldUnit } from "../../config/worldScale";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import type { SaveGame } from "../../core/save/saveTypes";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  seedMathRandom,
  bootToTown,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense, tapTown } from "../../test/scene/sceneFlow";

function turretSave(base: SaveGame): SaveGame {
  const cfg = getStructuresConfig();
  const mk = (
    uid: string,
    typeId: "arrow_turret" | "ballista" | "catapult",
    tileX: number,
    tileY: number,
    level = 1,
  ) => ({
    uid,
    typeId,
    tileX,
    tileY,
    level,
    hp: cfg.types[typeId].levels[level - 1]!.hp,
  });
  return {
    ...base,
    defense: {
      structures: [
        mk("arrow", "arrow_turret", 1, 14),
        mk("ballista", "ballista", 6, 14),
        // The catapult and trebuchet have attack sheets: four drawings (south,
        // east, north, west), six and five frames each, so they swap rows.
        mk("catapult", "catapult", 2, 14),
        mk("catapult2", "catapult", 4, 14, 2),
      ],
      layouts: [],
    },
  };
}

/** The world-layer sprite drawn from a texture (the night's structure art). */
function findArt(
  scene: DefenseScene,
  textureKey: string,
): Phaser.GameObjects.Image | undefined {
  const walk = (
    nodes: readonly Phaser.GameObjects.GameObject[],
  ): Phaser.GameObjects.Image | undefined => {
    for (const node of nodes) {
      const n = node as Phaser.GameObjects.Image & {
        list?: Phaser.GameObjects.GameObject[];
      };
      if (n.frame && n.texture?.key === textureKey) return n;
      const found = n.list ? walk(n.list) : undefined;
      if (found) return found;
    }
    return undefined;
  };
  return walk(scene.children.list);
}

describe("turrets in a night (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  const state = (uid: string) =>
    e2e.structureStates().find((s) => s.uid === uid)!;
  const spawn = (x: number, y: number) => {
    defense.spawnEnemyAt(x, y, undefined, "grunt", 5000);
    const e = defense.run.enemies[defense.run.enemies.length - 1]!;
    // Hold still: the test is about the turret, not the walk.
    e.damageable.hp = e.damageable.maxHp = 5000;
    (e.sprite.body as Phaser.Physics.Arcade.Body).moves = false;
    return e;
  };
  const clear = () => {
    for (const x of defense.run.enemies) x.damageable.alive = false;
    boot.h.step(2);
    for (const p of defense.run.projectiles) p.traveled = p.maxTravel;
    boot.h.step(2);
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(6);
    boot = await bootToTown({ save: turretSave });
    tapTown(boot.h, boot.town, "start-night");
    defense = await waitForDefense(boot.h);
    e2e = defense.e2e as DefenseSceneE2eHost;
    defense.registry.set("e2eGodMode", true);
    defense.run.spawnPlanComplete = true;
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("an arrow turret shoots an enemy in range with structure-sourced bolts", () => {
    const t = state("arrow");
    const e = spawn(t.x, t.y - 120);
    const hp0 = e.damageable.hp;
    let sawBolt = false;
    for (let i = 0; i < 90; i++) {
      boot.h.step(1);
      if (
        defense.run.projectiles.some((p) => p.sourceStructureId === "arrow")
      ) {
        sawBolt = true;
      }
    }
    expect(sawBolt).toBe(true);
    expect(e.damageable.hp).toBeLessThan(hp0);
    clear();
  });

  it("ignores enemies beyond its range", () => {
    const t = state("arrow");
    const e = spawn(t.x, t.y - 4000);
    const hp0 = e.damageable.hp;
    boot.h.step(90);
    expect(
      defense.run.projectiles.some((p) => p.sourceStructureId === "arrow"),
    ).toBe(false);
    expect(e.damageable.hp).toBe(hp0);
    clear();
  });

  it("a ballista bolt pierces a line of enemies and respects its minimum range", () => {
    const stats = getStructuresConfig().types.ballista.levels[0]!;
    const t = state("ballista");
    const scale = worldUnit(1, defense.registry);
    const minPx = (stats.minRangeWu ?? 0) * scale;
    // Too close: nothing happens.
    const near = spawn(t.x, t.y - minPx * 0.4);
    boot.h.step(60);
    expect(near.damageable.hp).toBe(near.damageable.maxHp);
    clear();
    // In a line straight up from the turret (far enough to be in the ring).
    const a = spawn(t.x, t.y - minPx * 1.6);
    const b = spawn(t.x, t.y - minPx * 2.1);
    for (let i = 0; i < 120; i++) {
      boot.h.step(1);
    }
    expect(a.damageable.hp).toBeLessThan(a.damageable.maxHp);
    expect(b.damageable.hp).toBeLessThan(b.damageable.maxHp);
    clear();
  });

  /**
   * Aim a siege engine east by spawning a target beside it, then run until two
   * of its bolts have appeared and collect the art frame each one left on.
   */
  function boltsOf(uid: string, art: Phaser.GameObjects.Image, level: number) {
    const scale = worldUnit(1, defense.registry);
    const stats = getStructuresConfig().types.catapult.levels[level - 1]!;
    const t = state(uid);
    spawn(t.x + (stats.minRangeWu ?? 0) * scale * 1.6, t.y);
    const seen = new Set<string>();
    const framesAtShot: string[] = [];
    let hadBolt = false;
    let firstBoltTick = -1;
    for (let i = 0; i < 420 && framesAtShot.length < 2; i++) {
      boot.h.step(1);
      seen.add(String(art.frame.name));
      const bolt = defense.run.projectiles.some(
        (p) => p.sourceStructureId === uid,
      );
      if (bolt && !hadBolt) {
        framesAtShot.push(String(art.frame.name));
        if (firstBoltTick < 0) firstBoltTick = i;
      }
      hadBolt = bolt;
    }
    return { seen, framesAtShot, firstBoltTick };
  }

  it.each([
    {
      uid: "catapult",
      key: "structure_catapult",
      level: 1,
      rest: "6",
      forward: "11",
    },
    {
      uid: "catapult2",
      key: "structure_catapult_l2",
      level: 2,
      rest: "5",
      forward: "9",
    },
  ])("$key swings so its bolt leaves on the arm-forward frame", (tier) => {
    const art = findArt(defense, tier.key);
    expect(art).toBeDefined();
    const { seen, framesAtShot, firstBoltTick } = boltsOf(
      tier.uid,
      art!,
      tier.level,
    );
    // Two shots, each leaving while the arm is forward, never while it is cocked.
    expect(framesAtShot).toEqual([tier.forward, tier.forward]);
    // The turret is ready when the target appears, so the first shot waits for
    // the swing instead of snapping the art forward.
    expect(firstBoltTick).toBeGreaterThan(8);
    // A real swing that passes through the rest pose and more than one step.
    expect(seen.has(tier.rest)).toBe(true);
    expect(seen.size).toBeGreaterThan(2);
    // The target sits east, so the engine shows its east drawing: row 1 of the
    // four-drawing sheet, not a mirrored or turned sprite.
    expect(art!.flipX).toBe(false);
    const rowFrames = tier.key === "structure_catapult" ? 6 : 5;
    expect(Math.floor(Number(art!.frame.name) / rowFrames)).toBe(1);
    // It ends back at rest rather than stuck forward.
    boot.h.step(40);
    expect(String(art!.frame.name)).toBe(tier.rest);
    clear();
  });

  it("a catapult stone bursts and damages a cluster", () => {
    const stats = getStructuresConfig().types.catapult.levels[0]!;
    const scale = worldUnit(1, defense.registry);
    const minPx = (stats.minRangeWu ?? 0) * scale;
    const t = state("catapult");
    // Two grunts close together in the ring: the stone strikes one and its
    // blast catches the other, so both lose HP on the same tick.
    const a = spawn(t.x, t.y - minPx * 1.6);
    const b = spawn(t.x + 24, t.y - minPx * 1.6 - 12);
    const hpA = a.damageable.hp;
    const hpB = b.damageable.hp;
    // The arrow turret shares the ring, so look for the one tick that damages
    // both grunts: that is the stone's blast, not a single-target bolt.
    let blastTick = -1;
    let prevA = hpA;
    let prevB = hpB;
    for (let i = 0; i < 200 && blastTick < 0; i++) {
      boot.h.step(1);
      const dA = prevA - a.damageable.hp;
      const dB = prevB - b.damageable.hp;
      prevA = a.damageable.hp;
      prevB = b.damageable.hp;
      if (dA > 0 && dB > 0) blastTick = i;
    }
    expect(blastTick).toBeGreaterThanOrEqual(0);
    expect(hpA - a.damageable.hp).toBeGreaterThanOrEqual(stats.damage!);
    expect(hpB - b.damageable.hp).toBeGreaterThanOrEqual(stats.damage!);
    clear();
  });

  it("a destroyed turret stops firing and no longer collides", () => {
    const before = defense.run.obstacleBlockers.length;
    defense.run.structures?.damage("arrow", 99999);
    expect(state("arrow").alive).toBe(false);
    expect(defense.run.obstacleBlockers.length).toBe(before - 1);
    const t = state("arrow");
    spawn(t.x, t.y - 100);
    boot.h.step(90);
    expect(
      defense.run.projectiles.some((p) => p.sourceStructureId === "arrow"),
    ).toBe(false);
  });
});
