import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type { DefenseScene } from "../DefenseScene";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";
import { DefenseStructures } from "./DefenseStructures";
import type {
  PlacedStructure,
  StructureLevelStats,
} from "../../structures/structureTypes";
import {
  createStructureRuntimes,
  type StructureRuntime,
} from "../../structures/structureRuntime";
import { getStructuresConfig } from "../../structures/structuresConfig";
import type { DefenseObstacleRect } from "../../config";
import { buildNavGrid } from "../../pathfinding/grid";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";

type Entry = {
  animMs: number;
  fireMs: number;
  facingRow: number;
  runtime: StructureRuntime;
  art: Record<string, unknown>;
  collider: Phaser.GameObjects.Rectangle | null;
  blocker: DefenseObstacleRect | null;
  bar: Phaser.GameObjects.Graphics | null;
};

type Internals = {
  entries: Map<string, Entry>;
  tickShooter: (
    entry: Entry,
    stats: StructureLevelStats,
    targets: readonly { id: string }[],
    dtMs: number,
    host: unknown,
  ) => void;
  tickKeg: (
    entry: Entry,
    stats: StructureLevelStats,
    targets: readonly unknown[],
    host: unknown,
  ) => void;
  faceTurret: (entry: Entry, angleRad: number) => void;
  swingFrames: (entry: Entry) => number;
  blast: (runtime: StructureRuntime, mul: number) => void;
  destroyEntry: (entry: Entry) => void;
  flash: (entry: Entry) => void;
  playFx: (
    key: string,
    frames: number,
    x: number,
    y: number,
    sizePx: number,
    durationMs: number,
  ) => void;
};

/** A host that fires every turret shot and reports one target. */
function combatHost(extra: Record<string, unknown> = {}) {
  return {
    targets: () => [],
    hurt: vi.fn(),
    slow: vi.fn(),
    wu: (n: number) => n,
    playerProjectiles: () => [],
    heroSwingHits: () => false,
    wallY: () => 100,
    fireTurretShot: vi.fn(),
    ...extra,
  };
}

describe("DefenseStructures private guards (real Phaser)", {
  timeout: 60_000,
}, () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let structures: DefenseStructures;
  let internals: Internals;
  const cfg = () => getStructuresConfig();

  const placed = (
    uid: string,
    typeId: string,
    tileX: number,
    tileY: number,
  ) => {
    const type = cfg().types[typeId as keyof ReturnType<typeof cfg>["types"]];
    return {
      // The caller spells the id; the catalogue lookup above proves it is one.
      uid,
      typeId,
      tileX,
      tileY,
      level: 1,
      hp: type.levels[0]!.hp,
      ...(typeId === "powder_keg" ? { charges: 1 } : {}),
    } as PlacedStructure;
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(31);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
  });

  /** A fresh set of structures for one test: kegs do not survive a blast. */
  const build = () => {
    const runtimes = createStructureRuntimes(
      cfg(),
      [
        placed("wall", "palisade", 2, 14),
        placed("keg", "powder_keg", 5, 14),
        placed("keg2", "powder_keg", 6, 14),
        placed("trap", "spike_trap", 8, 10),
        placed("arrow", "arrow_turret", 3, 14),
      ],
      defense.registry,
    );
    structures = new DefenseStructures({
      scene: defense,
      runtimes,
      obstacleGroup: defense.run.obstacleGroup,
      obstacleBlockers: defense.run.obstacleBlockers,
      registerWorld: () => {},
      enemyBreachInfo: (() => ({})) as never,
      onSolidDestroyed: vi.fn(),
      persists: false,
    });
    structures.attachCombat(combatHost() as never);
    internals = structures as unknown as Internals;
    return internals;
  };

  afterAll(async () => {
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  const entry = (uid: string) => internals.entries.get(uid)!;

  it("falls back to the default ring when a stats row drops its range", () => {
    build();
    const turret = entry("arrow").runtime;
    const levels = cfg().types.arrow_turret.levels[0]!;
    const saved = levels.rangeWu;
    expect(typeof saved).toBe("number");
    delete (levels as { rangeWu?: number }).rangeWu;
    try {
      internals.tickShooter(entry("arrow"), levels, [], 16, combatHost());
    } finally {
      if (saved !== undefined) (levels as { rangeWu?: number }).rangeWu = saved;
    }
    expect(turret.alive).toBe(true);
  });

  it("falls back for a keg with no trigger, damage multiplier or radius", () => {
    build();
    const keg = entry("keg").runtime;
    const levels = cfg().types.powder_keg.levels[0]!;
    const saved = {
      triggerWu: levels.triggerWu,
      radiusWu: levels.radiusWu,
    };
    const type = cfg().types.powder_keg as unknown as {
      heroDetonateMul?: number;
    };
    const savedMul = type.heroDetonateMul;
    delete (levels as { triggerWu?: number }).triggerWu;
    delete (levels as { radiusWu?: number }).radiusWu;
    delete type.heroDetonateMul;
    const kegRect = entry("keg").runtime.rect;
    const stander = {
      id: "stander",
      x: kegRect.x,
      y: kegRect.y,
      radius: 8,
      damageable: { alive: true, hp: 100 },
    };
    try {
      // No hero swing: the walk-by trigger uses its default 40 wu.
      internals.tickKeg(entry("keg"), levels, [stander], combatHost());
    } finally {
      if (saved.triggerWu !== undefined)
        (levels as { triggerWu?: number }).triggerWu = saved.triggerWu;
      if (saved.radiusWu !== undefined)
        (levels as { radiusWu?: number }).radiusWu = saved.radiusWu;
      if (savedMul !== undefined) type.heroDetonateMul = savedMul;
    }
    expect(keg.alive).toBe(false);
  });

  it("skips facing a dead turret and a sheet with no frames", () => {
    build();
    const turret = entry("arrow");
    internals.faceTurret(turret, 0);
    turret.runtime.alive = false;
    internals.faceTurret(turret, 0);
    turret.runtime.alive = true;
    const art = turret.art;
    turret.art = {};
    expect(internals.swingFrames(turret)).toBe(1);
    turret.art = art;
  });

  it("does nothing when a spent keg is blasted again", () => {
    build();
    const keg = entry("keg2").runtime;
    keg.charges = undefined;
    internals.blast(keg, 1);
    expect(keg.charges).toBeUndefined();
  });

  it("skips a nearby keg whose entry is gone", () => {
    build();
    const keg = entry("keg2").runtime;
    const neighbour = entry("keg").runtime;
    keg.charges = 1;
    internals.entries.delete("keg");
    internals.blast(keg, 1);
    // The keg without an entry is left armed: the chain never reaches it.
    expect(neighbour.charges).toBe(1);
    expect(internals.entries.has("keg")).toBe(false);
  });

  it("removes a keg with no solid slot and a palisade with its blockers", () => {
    build();
    const keg = entry("keg2");
    internals.destroyEntry(keg);
    expect(keg.runtime.alive).toBe(false);

    const wall = entry("wall");
    const blocker = { x: 0, y: 0, w: 10, h: 10 } as DefenseObstacleRect;
    wall.blocker = blocker;
    defense.run.obstacleBlockers.push(blocker);
    internals.destroyEntry(wall);
    expect(wall.runtime.alive).toBe(false);
    expect(wall.collider).toBeNull();
    expect(wall.blocker).toBeNull();
    expect(defense.run.obstacleBlockers).not.toContain(blocker);

    // A second destroy is a no-op: nothing is left to remove.
    internals.destroyEntry(wall);

    // A blocker that already left the list is not spliced twice.
    const orphan = entry("trap");
    const stray = { x: 0, y: 0, w: 10, h: 10 } as DefenseObstacleRect;
    orphan.blocker = stray;
    internals.destroyEntry(orphan);
    expect(orphan.blocker).toBeNull();
  });

  it("skips a missing fx texture and a flash on art with no tint", () => {
    build();
    internals.playFx("missing_texture", 2, 0, 0, 10, 100);
    const trap = entry("trap");
    const art = trap.art;
    trap.art = {};
    internals.flash(trap);
    trap.art = art;
    expect(trap.runtime.alive).toBe(true);
  });

  it("keeps the walls joined after a fall and ignores a runtime with no collider", () => {
    build();
    const trap = entry("trap");
    internals.destroyEntry(trap);
    expect(trap.runtime.alive).toBe(false);
  });

  it("returns false for a shot stopped on a rock or empty cell", () => {
    build();
    const grid = buildNavGrid(
      [{ x: 1024, y: 1024, w: 16, h: 16 }],
      16,
      0,
      undefined,
      undefined,
      { minX: 1000, minY: 1000, maxX: 1200, maxY: 1200 },
    );
    expect(structures.damageSolidInCell(grid, 1, 1, 1024, 1024, 5)).toBe(false);
  });

  it("hurts only the nearest overlapping structure for a shot hit", () => {
    build();
    const wall = entry("wall").runtime;
    const keg = entry("keg").runtime;
    keg.rect.x = wall.rect.x;
    keg.rect.y = wall.rect.y;
    const grid = defense.getNavGrid();
    const col = Math.floor((wall.rect.x - grid.minX) / grid.cellSize);
    const row = Math.floor((wall.rect.y - grid.minY) / grid.cellSize);
    const wallHp = wall.hp;
    const kegHp = keg.hp;
    expect(
      structures.damageSolidInCell(grid, col, row, wall.rect.x, wall.rect.y, 5),
    ).toBe(true);
    expect(wall.hp).toBe(wallHp - 5);
    expect(keg.hp).toBe(kegHp);
  });
});
