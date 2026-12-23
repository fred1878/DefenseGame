import type {
  DamageCause,
  DamageDelivery,
  DamageHit,
  DamageType,
} from "./DamageSystem";

/**
 * Talent behaviours that non-talent layers need: the low-health lifesteal rate
 * (gear owns the healing), the kill hook (enemies own the death), the crit
 * roll (damage owns it) and the spell-damage multipliers (gear owns the cast).
 *
 * The talent runtime registers them, exactly like `setTalentStackBuffs` does for
 * stacks, so `gear/`, `combat/` and `entities/` never import `talents/`.
 */
export type TalentSpellEcho = {
  chancePct: number;
  powerPct: number;
  /** Echoes roll again and may echo themselves (Cascade). */
  chain: boolean;
};

/** The spell a damage multiplier is asked about (only its type matters). */
type SpellDamageTarget = { damageType?: DamageType | undefined };

export type TalentHooks = {
  /** Multiplier on the lifesteal rate for a player at `hp`/`maxHp`. */
  lifestealScale: (hp: number, maxHp: number) => number;
  /** An enemy died at `nowMs`, with the hit that killed it when known. */
  onEnemyKilled: (nowMs: number, hit?: DamageHit) => void;
  /**
   * An enemy died, whatever killed it (Burning Effigy's blast fires on any
   * death inside the burn, not only a player's kill).
   */
  onEnemyDied: (nowMs: number, targetId: string) => void;
  /** A player spell landed on an enemy for `dealt` in `type`. */
  onSpellHit: (targetId: string, dealt: number, type: DamageType) => void;
  /** Echo chance and power from talents (null when none is learned). */
  spellEcho: () => TalentSpellEcho | null;
  /**
   * Spell damage multiplier from talents (1 when none applies). `def` lets a
   * talent tell shadow spells from the other types.
   */
  spellDamageMult: (def?: SpellDamageTarget) => number;
  /** Extra lightning-spell knockback percent from talents. */
  lightningKnockbackPct: () => number;
  /** Extra crit chance for one player-dealt hit (percent). */
  critChanceBonusPct: (targetId: string, hit?: DamageHit) => number;
  /** Extra crit damage for player-dealt hits (percent; `cause` scopes spell-only rows). */
  critDamageBonusPct: (cause?: DamageCause) => number;
  /** Multiplier on every control duration the player applies (Warlock). */
  controlDurationMult: () => number;
  /** Multiplier on a control's own crit roll, on `targetId` (Fate's Clock rank 3). */
  controlCritMult: (targetId: string) => number;
  /** A player-dealt hit crit, with the chance, damage and result of the roll. */
  onPlayerCrit: (
    targetId: string,
    cause: DamageCause | undefined,
    critChancePct: number,
    critDamagePct: number,
    dealt?: number,
    delivery?: DamageDelivery,
  ) => void;
  /** A player-dealt hit could have crit and did not. */
  onPlayerNonCrit: (targetId: string, hit: DamageHit) => void;
  /** Chance a failed crit roll is taken again (percent, Loaded Dice). */
  critRerollPct: () => number;
  /** Extra weapon damage from crit chance (Sharp Edge). */
  weaponFlatDamage: (critChancePct: number) => number;
  /** A hit taken is rolled against crit: Fate's Favour halves it on a crit. */
  incomingHitDamage: (amount: number, critChancePct: number) => number;
  /** An enemy crit rolls the player's crit chance; a crit takes no damage. */
  negatePlayerHit: (critChancePct: number, incomingCrit: boolean) => boolean;
  /** Extra damage of a double crit (percent, Oddsmaker; 0 = none). */
  doubleCritBonusPct: () => number;
  /** Extra damage multiplier against one target, for the hit that landed. */
  damageDealtMult: (targetId: string, hit?: DamageHit) => number;
  /** HP floor to survive a lethal player hit at, or null to let it kill. */
  refuseLethal: (critChancePct: number) => number | null;
  /** A lethal player hit was refused; run the ability payload (Rewind). */
  onDeathRefused: () => void;
  /** Player hits are ignored while a refused death's ward is up. */
  playerWarding: () => boolean;
  /** Multiplier on the player's flat damage reduction (Still Field). */
  flatReductionMult: () => number;
  /** Flat reduction talents add on top (Hold the Line, Grit, All In, Last Stand). */
  flatReductionBonus: () => number;
  /** Multiplier on healing the player receives (Iron Stomach). */
  healingReceivedMult: () => number;
  /** Multiplier on ranged hits taken while every armour slot is mail (Shieldwall). */
  rangedHitMult: () => number;
  /** Multiplier on melee damage the player deals (Undying Will). */
  meleeDamageMult: () => number;
  /** Whether an enemy crit is ignored outright (Stubborn). */
  ignoreEnemyCrit: () => boolean;
  /** A hit that would deal `dealt` damage is ignored while charges remain. */
  nineLivesAbsorb: (dealt: number) => boolean;
  /** A lethal hit is survived once and arms Nine Lives. */
  nineLivesSave: () => boolean;
  /** A hit taken landed; Grit banks a stack. */
  onPlayerHitTaken: () => void;
  /** Multiplier on damage taken after armour and flat reduction (Grave Pact). */
  incomingDamageMult: () => number;
  /** Share of a frost spell's damage repeated as shadow (Necrotic Bloom). */
  frostShadowRiderPct: () => number;
  /** Elemental rider share on melee hits (percent; 0 = none). */
  meleeElementalRiderPct: () => number;
  /** Slashing rider share on a spell landing on a close target (percent). */
  spellPhysicalRiderPct: (targetId: string) => number;
  /** Extra lifesteal worth a share of max HP (percent; 0 = none). */
  lifestealBonusPct: () => number;
  /** Multiplier on the player's weapon hits (Bone Guard ally-kill stacks). */
  weaponDamageMult: () => number;
  /** Multiplier on every slow the player applies (Winds of Change). */
  slowStrengthMult: () => number;
  /** Multiplier on the radius of every area the player casts. */
  aoeRadiusMult: () => number;
  /** Stun duration after a possible doubling roll (Time Well). */
  stunDurationMs: (ms: number) => number;
  /** Whether a hit taken deals no damage (De-sync). */
  dodgePlayerHit: () => boolean;
  /** A hit was ignored; return it to its attacker (Stolen Frame). */
  onPlayerHitIgnored: (amount: number, attackerId?: string) => void;
  /** Apply a stunned on-hit proc, with Kairos' Due line spread when it applies. */
  applyStunFromProc: (
    enemyId: string,
    ms: number,
    source: string | undefined,
    apply: (enemyId: string, ms: number) => void,
  ) => void;
  /** A spell direct hit landed; roll scoped on-hit procs (Kairos slow/stun). */
  onSpellDirectHitProcs: (targetId: string) => void;
  /**
   * Extra damage taken from brittle on non-frost hits (1 = none). Wired from
   * the scene's enemy status map.
   */
  brittleDamageTakenMult: (enemyId: string, type: DamageType) => number;
};

const NO_HOOKS: TalentHooks = {
  lifestealScale: () => 1,
  onEnemyKilled: () => undefined,
  onEnemyDied: () => undefined,
  onSpellHit: () => undefined,
  spellEcho: () => null,
  spellDamageMult: () => 1,
  lightningKnockbackPct: () => 0,
  critChanceBonusPct: () => 0,
  critDamageBonusPct: () => 0,
  controlDurationMult: () => 1,
  controlCritMult: () => 1,
  onPlayerCrit: () => undefined,
  onPlayerNonCrit: () => undefined,
  critRerollPct: () => 0,
  weaponFlatDamage: () => 0,
  incomingHitDamage: (amount) => amount,
  negatePlayerHit: () => false,
  doubleCritBonusPct: () => 0,
  damageDealtMult: () => 1,
  refuseLethal: () => null,
  onDeathRefused: () => undefined,
  playerWarding: () => false,
  flatReductionMult: () => 1,
  flatReductionBonus: () => 0,
  healingReceivedMult: () => 1,
  rangedHitMult: () => 1,
  meleeDamageMult: () => 1,
  ignoreEnemyCrit: () => false,
  nineLivesAbsorb: () => false,
  nineLivesSave: () => false,
  onPlayerHitTaken: () => undefined,
  incomingDamageMult: () => 1,
  frostShadowRiderPct: () => 0,
  meleeElementalRiderPct: () => 0,
  spellPhysicalRiderPct: () => 0,
  lifestealBonusPct: () => 0,
  weaponDamageMult: () => 1,
  slowStrengthMult: () => 1,
  aoeRadiusMult: () => 1,
  stunDurationMs: (ms) => ms,
  dodgePlayerHit: () => false,
  onPlayerHitIgnored: () => undefined,
  applyStunFromProc: (_enemyId, _ms, _source, apply) => apply(_enemyId, _ms),
  onSpellDirectHitProcs: () => undefined,
  brittleDamageTakenMult: () => 1,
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
export function noteTalentEnemyKilled(nowMs: number, hit?: DamageHit): void {
  hooks.onEnemyKilled(nowMs, hit);
}

/** Report an enemy death to the talent runtime, whoever dealt it. */
export function noteTalentEnemyDied(nowMs: number, targetId: string): void {
  hooks.onEnemyDied(nowMs, targetId);
}

/** Report a player spell hitting an enemy. */
export function noteTalentSpellHit(
  targetId: string,
  dealt: number,
  type: DamageType,
): void {
  hooks.onSpellHit(targetId, dealt, type);
}

/** Echo chance and power a learned talent adds to a cast (null = none). */
export function talentSpellEcho(): TalentSpellEcho | null {
  return hooks.spellEcho();
}

/** Spell damage multiplier from talents (stillness, Deathless). */
export function talentSpellDamageMult(def?: SpellDamageTarget): number {
  return hooks.spellDamageMult(def);
}

/** Extra lightning knockback percent from talents. */
export function talentLightningKnockbackPct(): number {
  return hooks.lightningKnockbackPct();
}

/** Extra crit chance percent for one hit. */
export function talentCritChanceBonusPct(
  targetId: string,
  hit?: DamageHit,
): number {
  return hooks.critChanceBonusPct(targetId, hit);
}

/** Extra crit damage percent for player-dealt hits. */
export function talentCritDamageBonusPct(cause?: DamageCause): number {
  return hooks.critDamageBonusPct(cause);
}

/** Multiplier on every control duration the player applies (Warlock). */
export function talentControlDurationMult(): number {
  return hooks.controlDurationMult();
}

/** Extra duration from a control's own crit roll (Fate's Clock rank 3). */
export function talentControlCritMult(targetId: string): number {
  return hooks.controlCritMult(targetId);
}

/** Report a player-dealt crit and the chance/damage its roll used. */
export function noteTalentCrit(
  targetId: string,
  cause?: DamageCause,
  critChancePct = 0,
  critDamagePct = 0,
  dealt = 0,
  delivery?: DamageDelivery,
): void {
  hooks.onPlayerCrit(
    targetId,
    cause,
    critChancePct,
    critDamagePct,
    dealt,
    delivery,
  );
}

/** Report a player-dealt hit that could crit and did not. */
export function noteTalentNonCrit(targetId: string, hit: DamageHit): void {
  hooks.onPlayerNonCrit(targetId, hit);
}

/** Chance a failed crit roll is taken again (percent). */
export function talentCritRerollPct(): number {
  return hooks.critRerollPct();
}

/** Extra weapon damage from the player's crit chance (Sharp Edge). */
export function talentWeaponFlatDamage(critChancePct: number): number {
  return hooks.weaponFlatDamage(critChancePct);
}

/** Damage a hit taken deals after Fate's Favour's crit roll. */
export function talentIncomingHitDamage(
  amount: number,
  critChancePct: number,
): number {
  return hooks.incomingHitDamage(amount, critChancePct);
}

/** Whether an enemy crit is parried by the player's crit chance (Snake Eyes). */
export function talentNegatePlayerHit(
  critChancePct: number,
  incomingCrit: boolean,
): boolean {
  return hooks.negatePlayerHit(critChancePct, incomingCrit);
}

/** Extra damage of a double crit (percent; 0 = no double-crit roll). */
export function talentDoubleCritBonusPct(): number {
  return hooks.doubleCritBonusPct();
}

/** Damage multiplier from talents against one target, for one hit. */
export function talentDamageDealtMult(
  targetId: string,
  hit?: DamageHit,
): number {
  return hooks.damageDealtMult(targetId, hit);
}

/** HP floor a lethal player hit is refused at, or null to let it kill. */
export function talentRefuseLethal(critChancePct = 0): number | null {
  return hooks.refuseLethal(critChancePct);
}

/** A lethal player hit was refused; run the ability payload. */
export function noteTalentDeathRefused(): void {
  hooks.onDeathRefused();
}

/** Player hits are ignored while a refused death's ward is up. */
export function talentPlayerWarding(): boolean {
  return hooks.playerWarding();
}

/** Multiplier on the player's flat damage reduction. */
export function talentFlatReductionMult(): number {
  return hooks.flatReductionMult();
}

/** Flat reduction talents add after the gear total (Hold the Line, Grit, All In). */
export function talentFlatReductionBonus(): number {
  return hooks.flatReductionBonus();
}

/** Multiplier on healing the player receives (Iron Stomach). */
export function talentHealingReceivedMult(): number {
  return hooks.healingReceivedMult();
}

/** Multiplier on a ranged hit taken while every armour slot is mail. */
export function talentRangedHitMult(): number {
  return hooks.rangedHitMult();
}

/** Multiplier on melee damage the player deals (Undying Will). */
export function talentMeleeDamageMult(): number {
  return hooks.meleeDamageMult();
}

/** Extra lifesteal worth a share of max HP (Sentinel; percent). */
export function talentLifestealBonusPct(): number {
  return hooks.lifestealBonusPct();
}

/** Multiplier on the player's weapon hits (Bone Guard ally-kill stacks). */
export function talentWeaponDamageMult(): number {
  return hooks.weaponDamageMult();
}

/** Whether an enemy crit is ignored outright (Stubborn). */
export function talentIgnoreEnemyCrit(): boolean {
  return hooks.ignoreEnemyCrit();
}

/** Whether Nine Lives ignores this hit. */
export function talentNineLivesAbsorb(dealt: number): boolean {
  return hooks.nineLivesAbsorb(dealt);
}

/** Whether a lethal hit is survived by Nine Lives arming. */
export function talentNineLivesSave(): boolean {
  return hooks.nineLivesSave();
}

/** A hit taken landed; bank a Grit stack. */
export function noteTalentPlayerHitTaken(): void {
  hooks.onPlayerHitTaken();
}

/** Multiplier on damage taken after armour and flat reduction (Grave Pact). */
export function talentIncomingDamageMult(): number {
  return hooks.incomingDamageMult();
}

/** Share of a frost spell's damage repeated as shadow (Necrotic Bloom). */
export function talentFrostShadowRiderPct(): number {
  return hooks.frostShadowRiderPct();
}

/** Elemental rider share a melee hit carries (percent; 0 = none). */
export function talentMeleeElementalRiderPct(): number {
  return hooks.meleeElementalRiderPct();
}

/** Slashing rider share a spell landing on `targetId` adds (percent). */
export function talentSpellPhysicalRiderPct(targetId: string): number {
  return hooks.spellPhysicalRiderPct(targetId);
}

/** Multiplier on every slow the player applies. */
export function talentSlowStrengthMult(): number {
  return hooks.slowStrengthMult();
}

/** Multiplier on the radius of every area the player casts. */
export function talentAoeRadiusMult(): number {
  return hooks.aoeRadiusMult();
}

/** Stun duration after the doubling roll. */
export function talentStunDurationMs(ms: number): number {
  return hooks.stunDurationMs(ms);
}

/** Whether a hit taken is ignored. */
export function talentDodgePlayerHit(): boolean {
  return hooks.dodgePlayerHit();
}

/** Report a hit the player ignored, for the reflection talent. */
export function noteTalentHitIgnored(
  amount: number,
  attackerId?: string,
): void {
  hooks.onPlayerHitIgnored(amount, attackerId);
}

/** Apply a stunned on-hit proc through the talent runtime (Kairos' Due). */
export function talentApplyStunFromProc(
  enemyId: string,
  ms: number,
  source: string | undefined,
  apply: (enemyId: string, ms: number) => void,
): void {
  hooks.applyStunFromProc(enemyId, ms, source, apply);
}

/** Report a spell direct hit for scoped on-hit procs. */
export function noteSpellDirectHitProcs(targetId: string): void {
  hooks.onSpellDirectHitProcs(targetId);
}

/** Brittle damage-taken multiplier for one hit (1 when none applies). */
export function talentBrittleDamageTakenMult(
  enemyId: string,
  type: DamageType,
): number {
  return hooks.brittleDamageTakenMult(enemyId, type);
}
