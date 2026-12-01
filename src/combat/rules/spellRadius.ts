import type { SpellDefinition } from "../../content/spells";
import { talentAoeRadiusMult } from "./talentHooks";

/**
 * Authored blast radius in WU, widened by talents that grow the player's
 * areas. Winds of Change widens every area spell, not only the ones that
 * apply a slow. Every damage, telegraph and FX site measures a blast through
 * this, so the ring the player sees is the area that actually resolves.
 */
export function spellBlastRadiusWu(def: SpellDefinition): number {
  return (def.blastRadiusWu ?? 0) * talentAoeRadiusMult();
}
