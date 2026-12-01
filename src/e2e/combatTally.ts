/**
 * E2E-only damage tally for the real-fight harness (`npm run sim:fights`):
 * damage dealt to enemies by damage type (`impact` = weapons, elements =
 * spells, procs and bombs), so fights can be compared with the sim's power
 * model term by term.
 */
export type CombatTally = Record<string, { damage: number; hits: number }>;

/**
 * Spell casts started (by spell id), HP the player regained, and damage to
 * enemies by source: a spell id (its DoTs included), "melee" / "ranged"
 * weapon hits, "proc" (gear on-hit DoTs) or "other". `taken`: hits that
 * landed on the player (damage after mitigation) and hits an aegis blocked.
 */
export type CastTally = {
  casts: Record<string, number>;
  healed: number;
  bySource: CombatTally;
  taken: { damage: number; hits: number; blocked: number };
};

let tally: CombatTally = {};
let bySource: CombatTally = {};
let casts: Record<string, number> = {};
let healed = 0;
let taken = { damage: 0, hits: 0, blocked: 0 };

export function resetCombatTally(): void {
  tally = {};
  bySource = {};
  casts = {};
  healed = 0;
  taken = { damage: 0, hits: 0, blocked: 0 };
}

/** A hit on the player: `amount` HP lost, or blocked (aegis) when `blocked`. */
export function recordPlayerHit(amount: number, blocked = false): void {
  if (blocked) taken.blocked += 1;
  else if (amount > 0) {
    taken.damage += amount;
    taken.hits += 1;
  }
}

export function recordSpellCast(spellId: string): void {
  casts[spellId] = (casts[spellId] ?? 0) + 1;
}

export function recordPlayerHealed(amount: number): void {
  if (amount > 0) healed += amount;
}

/** Copy of the cast / heal tally since the last reset. */
export function castTally(): CastTally {
  return {
    casts: { ...casts },
    healed,
    bySource: structuredClone(bySource),
    taken: { ...taken },
  };
}

function add(into: CombatTally, key: string, amount: number): void {
  const row = into[key] ?? { damage: 0, hits: 0 };
  row.damage += amount;
  row.hits += 1;
  into[key] = row;
}

export function recordCombatDamage(
  damageType: string | undefined,
  amount: number,
  source?: string,
) {
  if (!(amount > 0)) return;
  add(tally, damageType || "impact", amount);
  add(bySource, source || "other", amount);
}

/** Copy of the tally since the last reset. */
export function combatTally(): CombatTally {
  return structuredClone(tally);
}
