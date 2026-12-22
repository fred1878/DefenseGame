import { tuning } from "../tuning/gameTuning";
import type { DataStore } from "../core/data/DataStore";
import type { SaveGame } from "../core/save/saveTypes";
import type { TownBuildingDef } from "../core/data/townBuildingTypes";
import { wallHpBonusFromBuildings } from "../core/save/GameState";
import type { BuildingDef } from "../core/data/DataStore";
import {
  type EconomyPolicy,
  hasEnoughGold,
  spendGold,
} from "../core/economyPolicy";

import type { TownPlateInfo } from "../ui/hud/townBuildingPlate";
import { getStructuresConfig } from "../structures/structuresConfig";
import { YARD_BUILDING_ID } from "../structures/structureEconomy";
import {
  effectiveBuildingMaxLevel,
  hasMaterial,
  spendHeartwood,
} from "./materialCaps";

function upgradeEffectLabel(effect: string): string {
  if (effect === "wallHpMax") return "Wall HP";
  if (effect === "shopLevel") return "Shop";
  if (effect === "fortifyLevel") return "Yard";
  return effect;
}

/** Short action on a building's name plate (what a tap does). */
function townBuildingAction(def: TownBuildingDef): string {
  if (def.opensFortify) return "Fortify";
  if (def.opensDayPlanner) return "Plan day";
  if (def.startsNight) return "Start night";
  if (def.opensSpellBar) return "Spells";
  if (def.opensEndlessMode) return "Endless";
  if (def.opensWavePlanner) return "Wave plan";
  if (def.opensSaveMenu) return "Save";
  if (def.opensTraitwright) return "Traitwright";
  if (def.opensShop === "trader") return "Trader";
  if (def.opensShop === "blacksmith") return "Blacksmith";
  if (def.upgradeId === "wall") return "Wall";
  if (def.upgradeId) return "Upgrade";
  return "Not available yet";
}

/**
 * Name plate for a town building: name, level / max for buildings with an upgrade or shop
 * level (`buildings.json`), the tap action, and whether the next level is affordable.
 */
/**
 * Gold for the next upgrade level. Above the authored cost table (a cap raised
 * with materials), each level adds the last step in the table.
 */
export function buildingUpgradeCost(
  costByLevel: readonly number[],
  level: number,
  baseMaxLevel: number = costByLevel.length,
): number | undefined {
  const listed = costByLevel[level];
  if (listed !== undefined) return listed;
  // A missing price under the authored cap is unavailable, not extrapolated.
  if (level < baseMaxLevel) return undefined;
  const last = costByLevel[costByLevel.length - 1];
  if (last === undefined) return undefined;
  const prev = costByLevel[costByLevel.length - 2];
  const step = Math.max(last - (prev ?? last), 1);
  return last + step * (level - costByLevel.length + 1);
}

export function townBuildingPlateInfo(
  store: DataStore,
  save: SaveGame,
  def: TownBuildingDef,
  policy?: EconomyPolicy,
): TownPlateInfo {
  const info: TownPlateInfo = {
    name: def.label,
    action: townBuildingAction(def),
  };
  const id = def.upgradeId ?? def.opensShop;
  const up = id ? store.buildings[id] : undefined;
  if (!id || !up) return info;
  const level = save.buildings[id] ?? 0;
  const cost = buildingUpgradeCost(up.costByLevel, level, up.maxLevel);
  if (def.opensFortify && level === 0) {
    // Empty plot: a locked plate until the unlock night, then "Build" on the
    // normal plate (still no upgrade badge until level 1 exists).
    const unlock = getStructuresConfig().yardUnlockNight;
    const open = save.night >= unlock;
    return {
      ...info,
      action: open ? "Build" : `Night ${unlock}`,
      cost: open ? `${cost ?? "?"}g` : null,
      ...(open ? {} : { locked: true }),
      upgradeReady: false,
    };
  }
  const maxLevel = effectiveBuildingMaxLevel(save, id, up.maxLevel);
  const canRaiseCap =
    id === "wall" && level >= maxLevel && hasMaterial(save, "heartwood", 1);
  return {
    ...info,
    action: canRaiseCap ? "Raise cap" : info.action,
    level,
    maxLevel,
    upgradeReady:
      canRaiseCap ||
      (level < maxLevel &&
        cost !== undefined &&
        hasEnoughGold(save, cost, policy)),
  };
}

export type TownBuildingTapResult =
  | { kind: "noop"; message: string }
  | { kind: "upgraded"; message: string }
  | { kind: "capRaised"; message: string }
  | { kind: "blocked"; message: string }
  | { kind: "startNight"; message: string }
  | { kind: "openDayPlanner"; message: string }
  | { kind: "openSpellBar"; message: string }
  | { kind: "openEndlessMode"; message: string }
  | { kind: "openWavePlanner"; message: string }
  | { kind: "openSaveMenu"; message: string }
  | { kind: "openTraitwright"; message: string }
  | { kind: "openFortify"; message: string }
  | { kind: "openWallUpgrade"; message: string }
  | { kind: "openShop"; shop: "trader" | "blacksmith"; message: string };

/**
 * Tap handler for a town building menu row (upgrade when wired, else
 * status-only). The wall opens its upgrade confirmation sheet; the purchase
 * itself runs from `upgradeWall`.
 */
export function handleTownBuildingTap(
  store: DataStore,
  save: SaveGame,
  def: TownBuildingDef,
  policy?: EconomyPolicy,
): { save: SaveGame; result: TownBuildingTapResult } {
  if (def.opensDayPlanner) {
    // Night 1 has no calendar day yet: the same tap starts the watch.
    if (!save.day) {
      return { save, result: { kind: "startNight", message: "" } };
    }
    return { save, result: { kind: "openDayPlanner", message: "" } };
  }
  if (def.startsNight) {
    return { save, result: { kind: "startNight", message: "" } };
  }
  if (def.opensSpellBar) {
    return { save, result: { kind: "openSpellBar", message: "" } };
  }
  if (def.opensEndlessMode) {
    return { save, result: { kind: "openEndlessMode", message: "" } };
  }
  if (def.opensWavePlanner) {
    return { save, result: { kind: "openWavePlanner", message: "" } };
  }
  if (def.opensSaveMenu) {
    return { save, result: { kind: "openSaveMenu", message: "" } };
  }
  if (def.opensTraitwright) {
    return { save, result: { kind: "openTraitwright", message: "" } };
  }
  if (def.opensShop) {
    return {
      save,
      result: { kind: "openShop", shop: def.opensShop, message: "" },
    };
  }
  if (def.opensFortify) {
    return tapYard(store, save, def, policy);
  }

  const upgradeId = def.upgradeId;
  if (!upgradeId) {
    return {
      save,
      result: {
        kind: "noop",
        message: `${def.label} — not available yet`,
      },
    };
  }

  const up = store.buildings[upgradeId];
  if (!up) {
    return {
      save,
      result: { kind: "noop", message: `${def.label} — not available yet` },
    };
  }
  if (upgradeId === "wall") {
    return { save, result: { kind: "openWallUpgrade", message: "" } };
  }

  const attempt = tryApplyBuildingUpgrade(save, up, upgradeId, policy);
  return attempt;
}

/**
 * Gravewright's Yard tap: before it is built (level 0) a tap builds level 1 once
 * the unlock night is reached; afterwards it opens Fortify (more levels are bought there).
 */
function tapYard(
  store: DataStore,
  save: SaveGame,
  def: TownBuildingDef,
  policy?: EconomyPolicy,
): { save: SaveGame; result: TownBuildingTapResult } {
  const id = def.upgradeId ?? YARD_BUILDING_ID;
  const level = save.buildings[id] ?? 0;
  if (level > 0) {
    return { save, result: { kind: "openFortify", message: "" } };
  }
  const unlock = getStructuresConfig().yardUnlockNight;
  if (save.night < unlock) {
    return {
      save,
      result: {
        kind: "blocked",
        message: `${def.label} — unlocks at night ${unlock}`,
      },
    };
  }
  const up = store.buildings[id];
  if (!up) {
    return {
      save,
      result: { kind: "noop", message: `${def.label} — not available yet` },
    };
  }
  const attempt = tryApplyBuildingUpgrade(save, up, id, policy);
  if (attempt.result.kind !== "upgraded") return attempt;
  return {
    save: attempt.save,
    result: { kind: "upgraded", message: `${def.label} built` },
  };
}

/**
 * Buy the next upgrade level of a shop (`buildings.json` trader / blacksmith).
 * The shop's stock for the day is cleared so it restocks at the new level.
 */
export function upgradeShop(
  buildings: Readonly<Record<string, BuildingDef>>,
  save: SaveGame,
  shop: "trader" | "blacksmith",
  policy?: EconomyPolicy,
): { save: SaveGame; result: TownBuildingTapResult } {
  const up = buildings[shop];
  if (!up) {
    return {
      save,
      result: { kind: "blocked", message: "Upgrade unavailable" },
    };
  }
  const attempt = tryApplyBuildingUpgrade(save, up, shop, policy);
  if (attempt.result.kind !== "upgraded") return attempt;
  return {
    save: {
      ...attempt.save,
      shops: { ...attempt.save.shops, [shop]: null },
    },
    result: attempt.result,
  };
}

/** Buy the next Yard level (bought inside Fortify); unlocks types, caps and tiers. */
export function upgradeYard(
  buildings: Readonly<Record<string, BuildingDef>>,
  save: SaveGame,
  policy?: EconomyPolicy,
): { save: SaveGame; result: TownBuildingTapResult } {
  const up = buildings[YARD_BUILDING_ID];
  if (!up) {
    return {
      save,
      result: { kind: "blocked", message: "Upgrade unavailable" },
    };
  }
  return tryApplyBuildingUpgrade(save, up, YARD_BUILDING_ID, policy);
}

/** Buy the next wall level (price and HP from `buildings.json` and `gameplay.wall`). */
export function upgradeWall(
  buildings: Readonly<Record<string, BuildingDef>>,
  save: SaveGame,
  policy?: EconomyPolicy,
): { save: SaveGame; result: TownBuildingTapResult } {
  const up = buildings.wall;
  if (!up) {
    return {
      save,
      result: { kind: "blocked", message: "Upgrade unavailable" },
    };
  }
  return tryApplyBuildingUpgrade(save, up, "wall", policy);
}

function tryApplyBuildingUpgrade(
  save: SaveGame,
  def: BuildingDef,
  id: string,
  policy?: EconomyPolicy,
): { save: SaveGame; result: TownBuildingTapResult } {
  const level = save.buildings[id] ?? 0;
  const maxLevel = effectiveBuildingMaxLevel(save, id, def.maxLevel);
  if (level >= maxLevel) {
    if (id === "wall" && hasMaterial(save, "heartwood", 1)) {
      const spent = spendHeartwood(save, 1, policy);
      return {
        save: spent.save,
        result: { kind: "capRaised", message: spent.message },
      };
    }
    return {
      save,
      result: {
        kind: "blocked",
        message: `${upgradeEffectLabel(def.effect)} — max level`,
      },
    };
  }
  const cost = buildingUpgradeCost(def.costByLevel, level, def.maxLevel);
  if (cost === undefined) {
    return {
      save,
      result: { kind: "blocked", message: "Upgrade unavailable" },
    };
  }
  if (!hasEnoughGold(save, cost, policy)) {
    return {
      save,
      result: {
        kind: "blocked",
        message: `Need ${cost}g (have ${save.gold}g)`,
      },
    };
  }

  const next: SaveGame = {
    ...save,
    gold: spendGold(save.gold, cost, policy),
    buildings: { ...save.buildings, [id]: level + 1 },
  };
  if (def.effect === "wallHpMax") {
    const prevMax = save.townWallHpMax;
    const bonus = wallHpBonusFromBuildings(next.buildings);
    const max = tuning("gameplay").wall.baseHp + bonus;
    const maxDelta = max - prevMax;
    next.townWallHpMax = max;
    // Same HP bonus applied to current wall HP (not just the cap).
    next.townWallHp = Math.min(max, save.townWallHp + maxDelta);
  }

  let message = `Upgraded to L${level + 1}`;
  if (def.effect === "wallHpMax") {
    message = `Wall L${level + 1} · HP ${next.townWallHp}/${next.townWallHpMax}`;
  }

  return { save: next, result: { kind: "upgraded", message } };
}
