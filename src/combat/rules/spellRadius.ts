import type { SpellDefinition } from "../../content/spells";
import { talentSlowAoeRadiusMult } from "./talentHooks";

/** Whether this spell's area also applies a slow (Winds of Change widens it). */
export function spellSlowsInArea(def: SpellDefinition): boolean {
  return (def.onHit?.slowPct ?? 0) > 0;
}

/**
 * Authored blast radius in WU, widened by talents that grow slowing areas.
 * Every damage, telegraph and FX site measures a blast through this, so the
 * ring the player sees is the area that actually applies the slow.
 */
export function spellBlastRadiusWu(def: SpellDefinition): number {
  const base = def.blastRadiusWu ?? 0;
  return spellSlowsInArea(def) ? base * talentSlowAoeRadiusMult() : base;
}
