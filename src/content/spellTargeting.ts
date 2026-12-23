import type { SpellDefinition } from "./spells";

export type SpellTargetMode = "none" | "self" | "enemy" | "ground";

export function spellTargetMode(def: SpellDefinition): SpellTargetMode {
  if (def.targetMode) return def.targetMode;
  switch (def.mechanicType) {
    case "heal":
    case "buff":
    case "shield":
    case "blink":
    case "dash":
      return "self";
    case "instant_targeted":
    case "tracking_projectile":
    case "tracking_swing":
      return "enemy";
    case "channeled_area":
      return "ground";
    case "blast":
      return def.centerOnCaster ? "none" : "ground";
    case "channeled":
      return def.centerOnCaster === false ? "ground" : "none";
    default:
      return "none";
  }
}

export function spellRequiresManualTarget(def: SpellDefinition): boolean {
  const mode = spellTargetMode(def);
  return (
    mode === "ground" || (mode === "enemy" && def.requireEnemyTarget === true)
  );
}

export function spellUsesManualGroundAim(def: SpellDefinition): boolean {
  return spellRequiresManualTarget(def) && spellTargetMode(def) === "ground";
}

export function spellChannelTickMs(def: SpellDefinition): number {
  return def.channelTickMs ?? 250;
}

export function spellCastMs(def: SpellDefinition): number {
  return def.castMs ?? 0;
}

/** Channeled or cast-windup spells (auto-cast skips these while moving). */
export function spellRequiresStationary(def: SpellDefinition): boolean {
  if (def.channelMs > 0) return true;
  if (def.castWhileMoving === true) return false;
  return spellCastMs(def) > 0 && def.castUninterruptible !== true;
}

/** Spells that auto-cast should resolve an enemy target for (manual rules unchanged). */
export function spellAutoCastNeedsEnemyTarget(def: SpellDefinition): boolean {
  if (spellTargetMode(def) === "enemy") return true;
  switch (def.mechanicType) {
    case "cone":
    case "channeled_cone":
    case "swing":
    case "tracking_swing":
      return true;
    default:
      return false;
  }
}

/**
 * Auto-cast waits for a living combat target before firing (manual cast unchanged).
 * Ground AoE waits until an enemy is within place range plus blast radius; it
 * still aims at a picked enemy or along facing once that gate passes.
 * Caster-centered novas wait for an enemy inside blast radius. Other self casts
 * (heal, buff, blink) may still auto-cast with no enemies.
 */
export function spellAutoCastRequiresCombatTarget(
  def: SpellDefinition,
): boolean {
  const mode = spellTargetMode(def);
  if (mode === "ground") return false;
  if (mode === "enemy") return true;
  if (spellAutoCastNeedsEnemyTarget(def)) return true;
  if (def.mechanicType === "blast" && def.centerOnCaster) return true;
  // A summoned totem is only worth its cooldown with something to shoot at.
  if (def.mechanicType === "totem") return true;
  return (
    def.mechanicType === "projectile" || def.mechanicType === "projectile_aoe"
  );
}

/** Bolt-style projectiles always pick/auto-aim using ranged reach, not melee strike band. */
export function spellAutoCastUsesRangedEnemyPick(
  def: SpellDefinition,
): boolean {
  return (
    def.mechanicType === "projectile" ||
    def.mechanicType === "projectile_aoe" ||
    def.mechanicType === "tracking_projectile"
  );
}

/** Spells that fire in the player's facing direction toward a combat target. */
export function spellCastUsesEnemyAim(def: SpellDefinition): boolean {
  switch (def.mechanicType) {
    case "projectile":
    case "projectile_aoe":
    case "tracking_projectile":
    case "cone":
    case "channeled_cone":
    case "swing":
    case "tracking_swing":
      return true;
    default:
      return false;
  }
}
