import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import type { DefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import type { SaveGame } from "../../core/save/saveTypes";
import { worldToCell } from "../../pathfinding/grid";
import {
  seedMathRandom,
  bootToTown,
  type TownBoot,
} from "../../test/scene/townBoot";
import { waitForDefense, tapTown } from "../../test/scene/sceneFlow";
import { structureWorldRect } from "../../structures/structureRuntime";
import { spawnEnemyProjectile } from "../../entities/Projectile";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { palisadeMaxHp } from "../../test/structuresFixture";
import { applyDefenseMapFixture } from "../../test/defenseMapFixture";
import { getDataStore } from "../../core/registryKeys";
import { isTownReachableReady } from "../loading/GameAssetLoader";
import { setDebugInfiniteStructureHp } from "../../debug/debugCombat";

/** A palisade row across the field at tile row 12 (rocks leave a few tiles free). */
function sealedRowSave(base: SaveGame): SaveGame {
  const structures = [];
  for (let x = 0; x < 9; x++) {
    structures.push({
      uid: `p${x}`,
      typeId: "palisade" as const,
      tileX: x,
      tileY: 13,
      level: 1,
      hp: palisadeMaxHp(),
    });
  }
  return { ...base, defense: { structures, layouts: [] } };
}

describe("DefenseScene structures (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(3);
    boot = await bootToTown({ save: sealedRowSave });
    // Wait for the shipped data, then install the rocky fixture layout so the
    // rock + structure blocker counts below stay meaningful.
    await boot.h.stepUntil(
      () => isTownReachableReady(boot.h.game, getDataStore(boot.town.registry)),
      { maxFrames: 3000 },
    );
    applyDefenseMapFixture();
    tapTown(boot.h, boot.town, "start-night");
    defense = await waitForDefense(boot.h);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("loads the saved layout as blockers, colliders and art", () => {
    const states = e2e.structureStates();
    expect(states).toHaveLength(9);
    expect(states.every((s) => s.alive && s.hp === palisadeMaxHp())).toBe(true);
    // 8 rocks + 9 palisades are live blockers; colliders mirror them.
    expect(defense.run.obstacleBlockers).toHaveLength(17);
    expect(defense.run.obstacleGroup.getChildren()).toHaveLength(17);
  });

  it("puts the footprints in the nav grid and keeps the field sealed for plain A*", () => {
    const grid = defense.getNavGrid();
    const rect = structureWorldRect(getStructuresConfig(), "palisade", 4, 13);
    const cell = worldToCell(grid, rect.x, rect.y)!;
    expect(grid.blocked[cell.row * grid.cols + cell.col]).toBe(1);
    expect(grid.breakId?.[cell.row * grid.cols + cell.col]).toBeGreaterThan(0);
    expect(grid.staticBlocked?.[cell.row * grid.cols + cell.col]).toBe(0);
  });

  it("destroying palisades frees colliders and opens the nav grid; the rest still block", () => {
    const before = defense.getNavGrid();
    const cfg = getStructuresConfig();
    const left = structureWorldRect(cfg, "palisade", 4, 13);
    const right = structureWorldRect(cfg, "palisade", 5, 13);
    const mid = { x: (left.x + right.x) / 2, y: left.y };
    const cell = worldToCell(before, mid.x, mid.y)!;
    expect(before.blocked[cell.row * before.cols + cell.col]).toBe(1);

    const maxHp = palisadeMaxHp();
    const firstHit = Math.floor(maxHp / 2); // leaves it standing
    expect(e2e.damageStructure("p4", firstHit)).toBe(false);
    expect(e2e.structureStates().find((s) => s.uid === "p4")?.hp).toBe(
      maxHp - firstHit,
    );
    expect(defense.getNavGrid()).toBe(before);

    const scene = defense as unknown as { rebuildNavGrid(): void };
    const rebuild = vi.spyOn(scene, "rebuildNavGrid");
    expect(e2e.damageStructure("p4", maxHp - firstHit)).toBe(true); // finishes it
    expect(e2e.damageStructure("p5", 500)).toBe(true);
    expect(rebuild).not.toHaveBeenCalled(); // B10: deferred to the next nav read
    boot.h.step(2);
    const after = defense.getNavGrid();
    expect(rebuild).toHaveBeenCalledTimes(1); // one rebuild for both falls
    rebuild.mockRestore();
    expect(after).not.toBe(before);
    // A two-tile hole is wide enough for the nav clearance band.
    expect(after.blocked[cell.row * after.cols + cell.col]).toBe(0);
    expect(defense.run.obstacleBlockers).toHaveLength(15);
    expect(defense.run.obstacleGroup.getChildren()).toHaveLength(15);
    expect(e2e.structureStates().filter((s) => s.alive)).toHaveLength(7);
    const other = structureWorldRect(cfg, "palisade", 2, 13);
    const oc = worldToCell(after, other.x, other.y)!;
    expect(after.blocked[oc.row * after.cols + oc.col]).toBe(1);
  });

  it("B6: a hit flash that ends after the structure fell leaves the ruin untinted", () => {
    type Entries = Map<string, { art: Phaser.GameObjects.Image }>;
    const entries = (defense.run.structures as unknown as { entries: Entries })
      .entries;
    const art = entries.get("p6")!.art;
    expect(e2e.damageStructure("p6", 10)).toBe(false);
    expect(e2e.damageStructure("p6", 500)).toBe(true);
    boot.h.step(10); // past the 70 ms flash
    expect(art.isTinted).toBe(false);
    expect(art.active).toBe(true);
  });

  it("a destroyed structure takes no further damage", () => {
    expect(e2e.damageStructure("p4", 500)).toBe(false);
  });

  it("the minimap markers list only standing structures", () => {
    const marks = defense.run.structures!.minimapMarkers();
    expect(marks).toHaveLength(6);
    expect(marks.every((m) => m.kind === "wall" && m.w > 0 && m.h > 0)).toBe(
      true,
    );
  });

  it("the infinite building HP cheat holds every structure at full HP", () => {
    const maxHp = palisadeMaxHp();
    const hpOf = (uid: string) =>
      e2e.structureStates().find((s) => s.uid === uid)?.hp;
    setDebugInfiniteStructureHp(defense.registry, true);
    expect(e2e.damageStructure("p2", 500)).toBe(false);
    expect(hpOf("p2")).toBe(maxHp);
    setDebugInfiniteStructureHp(defense.registry, false);
    expect(e2e.damageStructure("p2", 10)).toBe(false);
    expect(hpOf("p2")).toBe(maxHp - 10);
  });

  it("an enemy shot stops at a palisade and damages it", () => {
    const cfg = getStructuresConfig();
    const rect = structureWorldRect(cfg, "palisade", 3, 13);
    const before = defense.run.structures!.get("p3")!.hp;
    // p4 to the east fell earlier: the shot from that side reaches p3 first.
    const shot = spawnEnemyProjectile(
      defense,
      rect.x + rect.w / 2 + 80,
      rect.y,
      rect.x,
      rect.y,
      600,
      9,
      600,
      "ej_structure_test",
    );
    defense.run.enemyProjectiles.push(shot);
    boot.h.step(20);
    expect(defense.run.structures!.get("p3")!.hp).toBe(before - 9);
    expect(defense.run.enemyProjectiles).toHaveLength(0);
  });

  it("a damaged wall shows wear instead of an HP bar", () => {
    type Entries = Map<
      string,
      { art: { depth: number }; runtime: { hp: number; hpMax: number } }
    >;
    const entries = (defense.run.structures as unknown as { entries: Entries })
      .entries;
    const wearKeys = () =>
      boot.h.game.textures
        .getTextureKeys()
        .filter((k) => k.startsWith("structure_wear_"));
    expect(e2e.damageStructure("p0", 30)).toBe(false);
    boot.h.step(20);
    const wall = entries.get("p0")!;
    expect(wall.runtime.hp).toBeLessThan(wall.runtime.hpMax);
    expect(wearKeys().length).toBeGreaterThan(0);
    // No amber HP bar graphics sit just above the structures.
    const bars = (defense as unknown as Phaser.Scene).children.list.filter(
      (o) =>
        o.type === "Graphics" &&
        (o as Phaser.GameObjects.Graphics).depth === wall.art.depth + 1,
    );
    expect(bars).toHaveLength(0);
    expect(e2e.damageStructure("p0", 500)).toBe(true);
  });
});
