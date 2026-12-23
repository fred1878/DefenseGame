import type { SaveCaps, SaveGame } from "../core/save/saveTypes";
import { structureSlotCapBonus } from "./permanents";

export type MaterialSpendResult =
  | { ok: true; save: SaveGame; message: string }
  | { ok: false; save: SaveGame; message: string };

export type CapMaterialId = "heartwood" | "stone" | "mortar" | "resin";

/** Percent off trap charge refills once resin sets `trapChargeDiscount`. */
export const TRAP_CHARGE_DISCOUNT_PCT = 25;

const CAP_MATERIAL_IDS: readonly string[] = [
  "heartwood",
  "stone",
  "mortar",
  "resin",
];

function isCapMaterial(materialId: string): materialId is CapMaterialId {
  return CAP_MATERIAL_IDS.includes(materialId);
}

function fail(save: SaveGame, message: string): MaterialSpendResult {
  return { ok: false, save, message };
}

export function materialCount(save: SaveGame, materialId: string): number {
  return Math.max(0, Math.floor(save.materials?.[materialId] ?? 0));
}

/** Write one canonical `save.caps` field for the spent material. */
function addCap(
  save: SaveGame,
  materialId: CapMaterialId,
  qty: number,
): SaveGame {
  const caps: SaveCaps = { ...(save.caps ?? {}) };
  if (materialId === "heartwood") {
    caps.buildings = {
      ...(caps.buildings ?? {}),
      wall: (caps.buildings?.wall ?? 0) + qty,
    };
  } else if (materialId === "stone") {
    caps.structureSlots = (caps.structureSlots ?? 0) + qty;
  } else if (materialId === "mortar") {
    caps.buildBandRows = (caps.buildBandRows ?? 0) + qty;
  } else {
    caps.trapChargeDiscount = true;
  }
  return { ...save, caps };
}

/**
 * Spend `qty` stacks of a cap material to raise the matching town/Fortify cap.
 * Free town action: no gold cost, no segment cost.
 */
export function spendMaterial(
  save: SaveGame,
  materialId: string,
  qty = 1,
): MaterialSpendResult {
  if (!isCapMaterial(materialId)) {
    return fail(save, `Unknown material ${materialId}`);
  }
  const amount = Math.max(1, Math.floor(qty));
  const have = materialCount(save, materialId);
  if (have < amount) {
    return fail(save, `Need ${amount} ${materialId} (have ${have})`);
  }
  if (materialId === "resin" && trapChargeDiscount(save)) {
    return fail(save, "Trap charge discount is already active");
  }
  const nextMaterials = { ...save.materials };
  nextMaterials[materialId] = have - amount;
  const nextSave: SaveGame = {
    ...addCap(save, materialId, amount),
    materials: nextMaterials,
  };
  return {
    ok: true,
    save: nextSave,
    message:
      materialId === "resin"
        ? "Trap charge discount active"
        : `Raised cap with ${amount} ${materialId}`,
  };
}

export function spendHeartwood(save: SaveGame, qty = 1): MaterialSpendResult {
  return spendMaterial(save, "heartwood", qty);
}

export function spendStone(save: SaveGame, qty = 1): MaterialSpendResult {
  return spendMaterial(save, "stone", qty);
}

export function spendMortar(save: SaveGame, qty = 1): MaterialSpendResult {
  return spendMaterial(save, "mortar", qty);
}

export function spendResin(save: SaveGame, qty = 1): MaterialSpendResult {
  return spendMaterial(save, "resin", qty);
}

/** Read helpers used by town/Fortify code. */
export function buildingCapBonus(save: SaveGame, buildingId: string): number {
  return save.caps?.buildings?.[buildingId] ?? 0;
}

export function effectiveBuildingMaxLevel(
  save: SaveGame,
  buildingId: string,
  baseMaxLevel: number,
): number {
  return baseMaxLevel + buildingCapBonus(save, buildingId);
}

export function structureCapBonus(save: SaveGame): number {
  return structureSlotCapBonus(save);
}

export function buildBandBonus(save: SaveGame): number {
  return save.caps?.buildBandRows ?? 0;
}

export function trapChargeDiscount(save: SaveGame): boolean {
  return save.caps?.trapChargeDiscount === true;
}

/** Percent off trap charge refills; 0 until resin sets the flag. */
export function trapChargeRepairDiscountPct(save: SaveGame): number {
  return trapChargeDiscount(save) ? TRAP_CHARGE_DISCOUNT_PCT : 0;
}

export function hasMaterial(
  save: SaveGame,
  materialId: string,
  qty = 1,
): boolean {
  return materialCount(save, materialId) >= Math.max(1, Math.floor(qty));
}
