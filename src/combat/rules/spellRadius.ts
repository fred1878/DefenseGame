import type { SpellDefinition } from "../../content/spells";
import { talentAoeRadiusMult } from "./talentHooks";

/** Winds of Change: radius/range bonus on frost spells only. */
function windsOfChangeRadiusMult(def: SpellDefinition): number {
  return def.damageType === "frost" ? talentAoeRadiusMult() : 1;
}

/**
 * Authored blast radius in WU, widened by Winds of Change on frost spells.
 * Every damage, telegraph and FX site measures a blast through this, so the
 * ring the player sees is the area that actually resolves.
 */
export function spellBlastRadiusWu(def: SpellDefinition): number {
  return (def.blastRadiusWu ?? 0) * windsOfChangeRadiusMult(def);
}

/**
 * Authored cone range in WU, widened the same way on frost cones (Cone of
 * Cold). The FX is drawn at the widened reach.
 */
export function spellConeRangeWu(def: SpellDefinition): number {
  return (def.coneRangeWu ?? 0) * windsOfChangeRadiusMult(def);
}
