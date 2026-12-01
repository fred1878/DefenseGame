/**
 * Damage taxonomy (see `docs/DAMAGE.md`).
 *
 * A hit has one **type** (what it is made of), one **cause** (what produced
 * it), one **delivery** (its shape/cadence) and one **origin** (who owns it).
 * The **class** is derived from the type and is never authored.
 */

export const DAMAGE_TYPES = [
  "impact",
  "slashing",
  "piercing",
  "bludgeoning",
  "fire",
  "frost",
  "lightning",
  "water",
  "shadow",
  "arcane",
] as const;

export type DamageType = (typeof DAMAGE_TYPES)[number];

export const DAMAGE_CLASSES = ["physical", "magic"] as const;

export type DamageClass = (typeof DAMAGE_CLASSES)[number];

/** The class is a pure function of the type; never store it next to the type. */
export const DAMAGE_CLASS_BY_TYPE = {
  impact: "physical",
  slashing: "physical",
  piercing: "physical",
  bludgeoning: "physical",
  fire: "magic",
  frost: "magic",
  lightning: "magic",
  water: "magic",
  shadow: "magic",
  arcane: "magic",
} as const satisfies Record<DamageType, DamageClass>;

export function damageClass(type: DamageType): DamageClass {
  return DAMAGE_CLASS_BY_TYPE[type];
}

/**
 * Presentation is keyed by family so the physical subtypes (`slashing`,
 * `piercing`, `bludgeoning`) reuse the `physical` art.
 */
export const PRESENTATION_FAMILIES = [
  "physical",
  "fire",
  "frost",
  "lightning",
  "water",
  "shadow",
  "arcane",
] as const;

export type PresentationFamily = (typeof PRESENTATION_FAMILIES)[number];

export const PRESENTATION_BY_TYPE = {
  impact: "physical",
  slashing: "physical",
  piercing: "physical",
  bludgeoning: "physical",
  fire: "fire",
  frost: "frost",
  lightning: "lightning",
  water: "water",
  shadow: "shadow",
  arcane: "arcane",
} as const satisfies Record<DamageType, PresentationFamily>;

export function presentationFamily(type: DamageType): PresentationFamily {
  return PRESENTATION_BY_TYPE[type];
}

/** Player-facing label; `impact` reads as the physical class it belongs to. */
export function damageTypeLabel(type: DamageType): string {
  if (type === "impact") return "Physical";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/** What produced the hit. Reflect and thorns are causes, not deliveries. */
export const DAMAGE_CAUSES = [
  "weapon",
  "spell",
  "proc",
  "talent",
  "reflect",
  "thorns",
  "structure",
  "hazard",
] as const;

export type DamageCause = (typeof DAMAGE_CAUSES)[number];

/** The shape and cadence of one damage instance. */
export const DAMAGE_DELIVERIES = [
  "melee",
  "instant",
  "projectile",
  "blast",
  "cone",
  "dot",
  "lingerTick",
  "channelTick",
  "channelAoeTick",
] as const;

export type DamageDelivery = (typeof DAMAGE_DELIVERIES)[number];

/** Who or what owns the hit. */
export const DAMAGE_ORIGINS = [
  "player",
  "ally",
  "enemy",
  "structure",
  "world",
] as const;

export type DamageOrigin = (typeof DAMAGE_ORIGINS)[number];
