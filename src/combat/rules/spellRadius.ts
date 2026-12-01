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

/**
 * Authored cone range in WU, widened the same way a blast is. A cone is an
 * area the player casts, so Winds of Change reaches it (Cone of Cold, Cone of
 * Fire) and the FX is drawn at the widened reach.
 */
export function spellConeRangeWu(def: SpellDefinition): number {
  return (def.coneRangeWu ?? 0) * talentAoeRadiusMult();
}
