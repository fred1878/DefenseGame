import type Phaser from "phaser";
import { defenseGroundTileStep, defenseTileCenter } from "../config/defense";
import type { NavStructureRect } from "../pathfinding/grid";
import {
  levelStats,
  type PlacedStructure,
  type StructureTypeId,
  type StructuresConfig,
} from "./structureTypes";

/** One structure as it exists during a night (no Phaser objects). */
export type StructureRuntime = {
  /** Position in the run's list; stable for the whole night (nav `breakId - 1` for solids). */
  index: number;
  uid: string;
  typeId: StructureTypeId;
  level: number;
  tileX: number;
  tileY: number;
  solid: boolean;
  /** World-space footprint (centre + size) at the active world scale. */
  rect: NavStructureRect;
  hp: number;
  hpMax: number;
  /** Charges left (traps, tar, keg); undefined for structures without charges. */
  charges?: number | undefined;
  chargesMax?: number | undefined;
  /** False once destroyed (or loaded as a ruin): no collider, no art body, no effects. */
  alive: boolean;
  /** Per-enemy trigger cooldowns left (ms), keyed by enemy id (spike traps, turrets). */
  cooldowns: Map<string, number>;
  /** Accumulated ms for the structure's own timer (tar pit wear, turret reload). */
  timerMs: number;
  /** Spike traps: uid of the solid structure this spike is mounted on. */
  anchorUid?: string | undefined;
};

/** World rect of a footprint whose top-left tile is (tileX, tileY). */
export function structureWorldRect(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
  tileX: number,
  tileY: number,
  registry?: Phaser.Data.DataManager,
): NavStructureRect {
  const def = cfg.types[typeId];
  const step = defenseGroundTileStep(registry);
  const first = defenseTileCenter(tileX, tileY, registry);
  return {
    x: first.x + ((def.w - 1) * step) / 2,
    y: first.y + ((def.h - 1) * step) / 2,
    w: def.w * step,
    h: def.h * step,
  };
}

/** Night-start runtime for every saved structure (ruins load as dead). */
export function createStructureRuntimes(
  cfg: StructuresConfig,
  placed: readonly PlacedStructure[],
  registry?: Phaser.Data.DataManager,
): StructureRuntime[] {
  return placed.map((p, index) => {
    const def = cfg.types[p.typeId];
    const stats = levelStats(def, p.level);
    const chargesMax = stats.charges;
    const hpMax = stats.hp;
    const alive = p.ruined !== true && (!def.solid || p.hp > 0);
    return {
      index,
      uid: p.uid,
      typeId: p.typeId,
      level: p.level,
      tileX: p.tileX,
      tileY: p.tileY,
      solid: def.solid,
      rect: structureWorldRect(cfg, p.typeId, p.tileX, p.tileY, registry),
      hp: Math.min(hpMax, Math.max(0, p.hp)),
      hpMax,
      charges: chargesMax === undefined ? undefined : (p.charges ?? chargesMax),
      chargesMax,
      alive,
      cooldowns: new Map(),
      timerMs: 0,
      ...(p.anchorUid === undefined ? {} : { anchorUid: p.anchorUid }),
    };
  });
}

/** Solid runtimes in nav order: `breakId - 1` indexes this list. */
export function solidStructures(
  runtimes: readonly StructureRuntime[],
): StructureRuntime[] {
  return runtimes.filter((r) => r.solid);
}

/** Nav footprints for `buildNavGrid`: `null` for solids that already fell. */
export function structureNavRects(
  solids: readonly StructureRuntime[],
): (NavStructureRect | null)[] {
  return solids.map((s) => (s.alive ? s.rect : null));
}

/** Apply damage to a solid structure; returns true when this hit destroyed it. */
export function damageStructureRuntime(
  runtime: StructureRuntime,
  amount: number,
): boolean {
  if (!runtime.alive || amount <= 0) return false;
  runtime.hp = Math.max(0, runtime.hp - amount);
  if (runtime.hp > 0) return false;
  runtime.alive = false;
  return true;
}
