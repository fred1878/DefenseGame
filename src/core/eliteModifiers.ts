import type { EnemyInstance } from "../entities/Enemy";
import type { EnemyDef } from "./data/DataStore";

/**
 * Elite modifiers: one extra rule on a wave-group elite (a group at or above
 * `waves.eliteHpMul`), picked from the group's identity so every enemy in that
 * group carries the same one for the night.
 *
 * Implemented levers only:
 * - `armored`  → hit damage taken (all sources) × `damageTakenMul`
 * - `swift`    → walk / dash speed × `speedMul`
 * - `volatile` → a blast on the player when it dies
 *
 * Drafts that need new code paths are listed in `docs/ELITE_MODIFIERS.md`.
 */

export const ELITE_MODIFIER_IDS = ["armored", "swift", "volatile"] as const;

export type EliteModifierId = (typeof ELITE_MODIFIER_IDS)[number];

export type EliteDeathBlast = {
  damage: number;
  radiusWu: number;
};

export type EliteModifier = {
  id: EliteModifierId;
  /** Name used in the nameplate ("Elite Armored Grunt"). */
  name: string;
  summary: string;
  damageTakenMul?: number;
  speedMul?: number;
  deathBlast?: EliteDeathBlast;
};

export const ELITE_MODIFIERS: Record<EliteModifierId, EliteModifier> = {
  armored: {
    id: "armored",
    name: "Armored",
    summary: "Takes 25% less damage from every source.",
    damageTakenMul: 0.75,
  },
  swift: {
    id: "swift",
    name: "Swift",
    summary: "Moves 20% faster; dashes carry the same bonus.",
    speedMul: 1.2,
  },
  volatile: {
    id: "volatile",
    name: "Volatile",
    summary: "Explodes on death, damaging the player nearby.",
    deathBlast: { damage: 18, radiusWu: 60 },
  },
};

export function eliteModifierDef(
  id: EliteModifierId | undefined,
): EliteModifier | undefined {
  return id ? ELITE_MODIFIERS[id] : undefined;
}

/** Small stable string hash (FNV-1a), so a group keeps one modifier all night. */
function hashKey(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Deterministic modifier for a wave group's identity. */
export function pickEliteModifier(key: string): EliteModifierId {
  return ELITE_MODIFIER_IDS[hashKey(key) % ELITE_MODIFIER_IDS.length]!;
}

/**
 * Apply the def's elite modifier to a freshly spawned (or pooled) shell. Resets
 * both levers every spawn, so a shell recycled from another def keeps no bonus.
 */
export function applyEliteModifier(enemy: EnemyInstance, def: EnemyDef): void {
  const modifier = def.elite ? eliteModifierDef(def.eliteModifier) : undefined;
  enemy.speedWu = def.speedWu * (modifier?.speedMul ?? 1);
  if (modifier?.damageTakenMul === undefined) {
    delete enemy.damageable.damageTakenMult;
  } else {
    enemy.damageable.damageTakenMult = modifier.damageTakenMul;
  }
}

/** Nameplate text: "Elite Armored Grunt" for a modified elite. */
export function eliteDisplayName(defName: string, id: EliteModifierId): string {
  const name = ELITE_MODIFIERS[id].name;
  return `Elite ${name} ${defName}`;
}
