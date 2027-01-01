import type {
  StructuresConfig,
  StructureTypeId,
  WearVisualsConfig,
} from "./structureTypes";

/**
 * How worn a standing solid structure looks, from its HP share. Ruins are not
 * a wear stage: a destroyed structure shows the ruin sprite instead.
 */
export type StructureWearStage = "clean" | "scuffed" | "cracked" | "crumbling";

/** Stage number, 0 clean .. 3 crumbling (overlay frames and tints use it). */
export const WEAR_STAGE_INDEX: Record<StructureWearStage, 0 | 1 | 2 | 3> = {
  clean: 0,
  scuffed: 1,
  cracked: 2,
  crumbling: 3,
};

/**
 * Wear stage of a structure from its HP share (`structures.json` ->
 * `wearVisuals`): clean at or above `scuffedBelowPct`, scuffed at or above
 * `crackedBelowPct`, cracked at or above `crumblingBelowPct`, crumbling below.
 * A ruin, or a structure with no HP pool (traps), is clean.
 */
export function structureWearStage(
  s: { hp: number; hpMax: number; ruined?: boolean | undefined },
  wear: WearVisualsConfig,
): StructureWearStage {
  if (s.ruined === true || !(s.hpMax > 0) || s.hp <= 0) return "clean";
  const pct = (s.hp / s.hpMax) * 100;
  if (pct >= wear.scuffedBelowPct) return "clean";
  if (pct >= wear.crackedBelowPct) return "scuffed";
  if (pct >= wear.crumblingBelowPct) return "cracked";
  return "crumbling";
}

/**
 * The wear stage drawn on a structure itself. Ruins, traps and types with
 * `wearStyle: "none"` draw none. Spike warnings do not use this: they follow
 * their anchor's HP whatever the anchor draws.
 */
export function visibleWearStage(
  s: {
    typeId: StructureTypeId;
    hp: number;
    hpMax: number;
    solid: boolean;
    alive: boolean;
  },
  cfg: Pick<StructuresConfig, "wearVisuals" | "types">,
): StructureWearStage {
  if (!s.solid || !s.alive) return "clean";
  if (cfg.types[s.typeId].wearStyle === "none") {
    return "clean";
  }
  return structureWearStage(s, cfg.wearVisuals);
}

/**
 * True when a spike trap's anchor is crumbling, so the spike is close to
 * breaking with it and shows the warning hint.
 */
export function spikeAnchorCrumbling(
  spike: {
    typeId: string;
    anchorUid?: string | undefined;
    alive?: boolean | undefined;
  },
  anchor:
    | {
        hp: number;
        hpMax: number;
        ruined?: boolean | undefined;
        alive?: boolean | undefined;
      }
    | undefined,
  cfg: Pick<StructuresConfig, "wearVisuals">,
): boolean {
  if (spike.typeId !== "spike_trap" || spike.alive === false) return false;
  if (spike.anchorUid === undefined) return false;
  if (!anchor || anchor.alive === false || anchor.ruined === true) return false;
  return structureWearStage(anchor, cfg.wearVisuals) === "crumbling";
}
