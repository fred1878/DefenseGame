/**
 * Talent behaviours that non-talent layers need: the low-health lifesteal rate
 * (gear owns the healing) and the kill hook (enemies own the death).
 *
 * The talent runtime registers them, exactly like `setTalentStackBuffs` does for
 * stacks, so `gear/` and `entities/` never import `talents/`.
 */
export type TalentHooks = {
  /** Multiplier on the lifesteal rate for a player at `hp`/`maxHp`. */
  lifestealScale: (hp: number, maxHp: number) => number;
  /** An enemy died at `nowMs`. */
  onEnemyKilled: (nowMs: number) => void;
  /** Echo power percent for this cast (0 = the spell does not repeat). */
  spellEchoPowerPct: (rng: () => number) => number;
};

const NO_HOOKS: TalentHooks = {
  lifestealScale: () => 1,
  onEnemyKilled: () => undefined,
  spellEchoPowerPct: () => 0,
};

let hooks: TalentHooks = NO_HOOKS;

/** Replace the talent hooks; null clears them (no talents learned). */
export function setTalentHooks(next: Partial<TalentHooks> | null): void {
  hooks = next ? { ...NO_HOOKS, ...next } : NO_HOOKS;
}

/** Lifesteal rate multiplier from talents (1 when none applies). */
export function talentLifestealScale(hp: number, maxHp: number): number {
  return hooks.lifestealScale(hp, maxHp);
}

/** Report an enemy death to the talent runtime. */
export function noteTalentEnemyKilled(nowMs: number): void {
  hooks.onEnemyKilled(nowMs);
}

/** Echo power percent a learned talent adds to this cast (0 = none). */
export function talentSpellEchoPowerPct(
  rng: () => number = Math.random,
): number {
  return hooks.spellEchoPowerPct(rng);
}
