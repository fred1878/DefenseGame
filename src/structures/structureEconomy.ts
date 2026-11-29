import type { EconomyPolicy } from "../core/economyPolicy";
import { hasEnoughGold, spendGold } from "../core/economyPolicy";
import type { SaveGame } from "../core/save/saveTypes";
import {
  maxTier,
  type PlacementRules,
  placementErrorText,
  structureCap,
  validatePlacement,
} from "./placement";
import type {
  PlacedStructure,
  StructureTypeId,
  StructuresConfig,
} from "./structureTypes";

/** `buildings.json` id of Gravewright's Yard. */
export const YARD_BUILDING_ID = "yard";

export type StructureEconomyResult =
  | { ok: true; save: SaveGame; message: string; uid?: string }
  | { ok: false; save: SaveGame; message: string };

/** Yard level in the save (0 = not built). */
export function yardLevel(save: SaveGame): number {
  return Math.max(0, Math.floor(save.buildings[YARD_BUILDING_ID] ?? 0));
}

/** Placement rules for the persistent base layout (never the sandbox). */
export function baseRules(save: SaveGame): PlacementRules {
  return { yardLevel: Math.max(1, yardLevel(save)), sandbox: false };
}

/** Whether Fortify is available: the Yard is built. */
export function isFortifyOpen(save: SaveGame): boolean {
  return yardLevel(save) >= 1;
}

/** Gold to build a fresh level-1 structure of this type. */
export function structureBuildCost(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
): number {
  return cfg.types[typeId].levels[0]?.cost ?? 0;
}

/** Total gold put into a structure (build + upgrades up to its level). */
export function structureInvestedGold(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level">,
): number {
  const levels = cfg.types[s.typeId].levels;
  let sum = 0;
  for (let i = 0; i < Math.min(s.level, levels.length); i++) {
    sum += levels[i]?.cost ?? 0;
  }
  return sum;
}

/** Gold returned when a structure is sold (ruins are worth nothing). */
export function structureSellRefund(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level" | "ruined">,
): number {
  if (s.ruined === true) return 0;
  return Math.floor((structureInvestedGold(cfg, s) * cfg.refundPct) / 100);
}

/** First unused `s<N>` uid in the layout. */
export function nextStructureUid(existing: readonly { uid: string }[]): string {
  let max = 0;
  for (const s of existing) {
    const n = /^s(\d+)$/.exec(s.uid);
    if (n) max = Math.max(max, Number(n[1]));
  }
  return `s${max + 1}`;
}

function fail(save: SaveGame, message: string): StructureEconomyResult {
  return { ok: false, save, message };
}

function withStructures(
  save: SaveGame,
  structures: PlacedStructure[],
): SaveGame {
  return { ...save, defense: { ...save.defense, structures } };
}

/** Build a new level-1 structure on the base layout. */
export function placeStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  typeId: StructureTypeId,
  tileX: number,
  tileY: number,
  policy?: EconomyPolicy,
): StructureEconomyResult {
  if (!isFortifyOpen(save)) return fail(save, "Build the Yard first");
  const error = validatePlacement(
    cfg,
    baseRules(save),
    save.defense.structures,
    { typeId, tileX, tileY, level: 1 },
  );
  if (error) return fail(save, placementErrorText(error));
  const cost = structureBuildCost(cfg, typeId);
  if (!hasEnoughGold(save, cost, policy)) {
    return fail(save, `Need ${cost}g (have ${save.gold}g)`);
  }
  const level = cfg.types[typeId].levels[0];
  const uid = nextStructureUid(save.defense.structures);
  const placed: PlacedStructure = {
    uid,
    typeId,
    tileX,
    tileY,
    level: 1,
    hp: level?.hp ?? 0,
    ...(level?.charges === undefined ? {} : { charges: level.charges }),
  };
  const next = withStructures(save, [...save.defense.structures, placed]);
  return {
    ok: true,
    save: { ...next, gold: spendGold(save.gold, cost, policy) },
    message: `${cfg.types[typeId].label} built`,
    uid,
  };
}

/** Sell a structure for `refundPct` of what was invested in it. */
export function sellStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
): StructureEconomyResult {
  const target = save.defense.structures.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  const refund = structureSellRefund(cfg, target);
  const next = withStructures(
    save,
    save.defense.structures.filter((s) => s.uid !== uid),
  );
  return {
    ok: true,
    save: { ...next, gold: save.gold + refund },
    message: refund > 0 ? `Sold for ${refund}g` : "Cleared",
  };
}

/** Move a structure to a new top-left tile (free, keeps its HP and level). */
export function moveStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
  tileX: number,
  tileY: number,
): StructureEconomyResult {
  const target = save.defense.structures.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  const others = save.defense.structures.filter((s) => s.uid !== uid);
  const error = validatePlacement(cfg, baseRules(save), others, {
    typeId: target.typeId,
    tileX,
    tileY,
    level: Math.min(target.level, maxTier(cfg, baseRules(save))),
  });
  if (error) return fail(save, placementErrorText(error));
  const moved = save.defense.structures.map((s) =>
    s.uid === uid ? { ...s, tileX, tileY } : s,
  );
  return { ok: true, save: withStructures(save, moved), message: "Moved" };
}

/** How many more structures the base layout can take. */
export function structureSlotsLeft(
  cfg: StructuresConfig,
  save: SaveGame,
): number {
  return Math.max(
    0,
    structureCap(cfg, baseRules(save)) - save.defense.structures.length,
  );
}
