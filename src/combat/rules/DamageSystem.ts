import { gameplayRandom } from "../../core/rng";
import { playerTuning } from "../../config/player";
import type { EnemyCritStats } from "../../core/enemyTuning";
import {
  noteTalentCrit,
  noteTalentDeathRefused,
  noteTalentHitIgnored,
  noteTalentNonCrit,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
  talentCritRerollPct,
  talentDamageDealtMult,
  talentDodgePlayerHit,
  talentDoubleCritBonusPct,
  talentIncomingHitDamage,
  talentNegatePlayerHit,
  talentPlayerWarding,
  talentRefuseLethal,
  talentWeaponFlatDamage,
} from "./talentHooks";

export const DAMAGE_FLAVORS = [
  "fire",
  "frost",
  "physical",
  "water",
  "lightning",
] as const;

export type DamageFlavor = (typeof DAMAGE_FLAVORS)[number];

/** Melee hit-flash flavor for sword arcs and enemy melee (see `hit-flash.json`). */
export const MELEE_HIT_FLAVOR: DamageFlavor = "physical";

/** Keeps explicit spell flavors from data; maps unset swing rows to melee physical. */
export function swingSpellDamageFlavor(fromSpell?: DamageFlavor): DamageFlavor {
  if (fromSpell) return fromSpell;
  return MELEE_HIT_FLAVOR;
}

export type Damageable = {
  id: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  team: "player" | "enemy";
  onDeath?: () => void;
  onDamaged?: (
    amount: number,
    flavor: DamageFlavor,
    /** What dealt it: a spell id, "melee", "ranged" or "proc". */
    source?: string,
    /** The hit crit; only passed as `true`, so non-crits keep 2–3 args. */
    crit?: boolean,
  ) => void;
  onHealed?: (amount: number) => void;
  /**
   * A hit was ignored by gear (aegis) instead of costing HP. The scene plays
   * the block cue and floater from here, since no damage number is drawn.
   */
  onBlocked?: (flavor: DamageFlavor) => void;
};

/** Scales a hit the player deals (gear `execute` / `wallbond`). */
export type DamageDealtModifier = (
  target: Damageable,
  amount: number,
  source?: string,
) => number;

/**
 * Decides what a hit on the player does (gear `aegis`). `blocked: true` means
 * the hit was ignored: no HP is lost and `onBlocked` fires instead of
 * `onDamaged`, so the scene can show the block cue.
 */
export type PlayerHitResolver = (
  amount: number,
  /** Id of the melee enemy that dealt it; unset for shots and splash. */
  meleeAttackerId?: string,
) => { damage: number; blocked?: boolean };

let damageDealtModifier: DamageDealtModifier | null = null;
let playerHitResolver: PlayerHitResolver | null = null;

/** Damage source of Fortify structures (traps, turrets, kegs): no crit, no gear modifiers. */
export const STRUCTURE_DAMAGE_SOURCE = "structure";

/** A hit the player's weapon (not a spell or proc) dealt. */
function isWeaponSource(source?: string): boolean {
  return source === "melee" || source === "ranged";
}

/**
 * Everything the player deals to an enemy can crit once it names its source:
 * swings, shots, spells and the ticks or procs they apply. Thorns and untagged
 * damage (hazards, e2e helpers) deal the plain amount, and the player is never
 * crit.
 */
function sourceCansCrit(source?: string): boolean {
  return (
    source !== undefined &&
    source !== "thorns" &&
    source !== STRUCTURE_DAMAGE_SOURCE
  );
}

/** Roll the attacking kit's crit chance on a hit against the player. */
function rollEnemyCrit(
  target: Damageable,
  attackerCrit?: EnemyCritStats,
): boolean {
  if (target.team !== "player") return false;
  if (!attackerCrit || attackerCrit.critChancePct <= 0) return false;
  return gameplayRandom() * 100 < attackerCrit.critChancePct;
}

/** A landed enemy crit scales the hit by that kit's `critDamagePct`. */
function enemyCritDamage(
  dealt: number,
  crit: EnemyCritStats | undefined,
): number {
  return crit ? dealt * (1 + crit.critDamagePct / 100) : dealt;
}

/** One crit roll: whether it landed, whether both rolls landed, and the chance. */
type CritRoll = { crit: boolean; double: boolean; chancePct: number };

const NO_CRIT: CritRoll = { crit: false, double: false, chancePct: 0 };

/**
 * Roll crit chance for one enemy hit, including talent bonuses. The chance is
 * read once, so Oddsmaker's two rolls (and Loaded Dice's retake) are all at the
 * same chance. Oddsmaker rolls twice every time and pays extra when both land;
 * without it, a failed roll may still be taken again (Loaded Dice, House Odds).
 */
function rollCrit(target: Damageable, source?: string): CritRoll {
  if (target.team !== "enemy" || !sourceCansCrit(source)) return NO_CRIT;
  const chancePct =
    playerTuning().critChancePct + talentCritChanceBonusPct(target.id);
  if (chancePct <= 0) return NO_CRIT;
  const rollAtChance = () => gameplayRandom() * 100 < chancePct;
  const doubleRoll = talentDoubleCritBonusPct() > 0;
  const first = rollAtChance();
  const second = doubleRoll ? rollAtChance() : false;
  if (first || second) {
    return { crit: true, double: first && second, chancePct };
  }
  const reroll = talentCritRerollPct();
  const crit = reroll > 0 && gameplayRandom() * 100 < reroll && rollAtChance();
  return { crit, double: false, chancePct };
}

/** Install / clear the player-dealt damage modifier (gear runtime sets it). */
export function setDamageDealtModifier(next: DamageDealtModifier | null): void {
  damageDealtModifier = next;
}

/** Install / clear the hit-on-player resolver (gear runtime sets it). */
export function setPlayerHitResolver(next: PlayerHitResolver | null): void {
  playerHitResolver = next;
}

/**
 * Apply damage to a target. Player-dealt damage passes through the gear
 * modifier (execute / wallbond); hits on the player pass through the resolver
 * (aegis) before any HP is lost. `meleeAttackerId` lets the resolver find who
 * to retaliate against; only melee swings set it, so thorns never hits ranged
 * attackers or lobbed blasts.
 */
/**
 * Player-hit guards: an ignored hit (De-sync), a refused death's ward, and a
 * lethal hit the talents refuse. True when the hit was already accounted for.
 */
function guardPlayerHit(
  target: Damageable,
  dealt: number,
  flavor: DamageFlavor,
  source: string | undefined,
  meleeAttackerId: string | undefined,
  critChancePct: number,
  incomingCrit: boolean,
): boolean {
  if (talentDodgePlayerHit()) {
    // De-sync: the hit never lands. Stolen Frame returns it to its attacker.
    noteTalentHitIgnored(dealt, meleeAttackerId);
    return true;
  }
  if (talentPlayerWarding()) return true;
  // Snake Eyes: an enemy crit is rolled against the player's own crit chance.
  if (talentNegatePlayerHit(critChancePct, incomingCrit)) return true;
  if (dealt < target.hp) return false;
  const floor = talentRefuseLethal(critChancePct);
  if (floor === null) return false;
  const applied = Math.max(0, target.hp - floor);
  target.hp = Math.max(floor, target.hp - applied);
  target.onDamaged?.(applied, flavor, source);
  noteTalentDeathRefused();
  return true;
}

/**
 * Player-dealt damage after talent multipliers (the Wager coin rides here).
 * The coin's tails cut never turns a hit that would land into nothing: a hit
 * the cut would zero deals 1 instead.
 */
function talentScaledDamage(target: Damageable, dealt: number): number {
  if (target.team !== "enemy") return dealt;
  const scaled = dealt * talentDamageDealtMult(target.id);
  return dealt > 0 && scaled < 1 ? 1 : scaled;
}

export function applyDamage(
  target: Damageable,
  amount: number,
  flavor: DamageFlavor,
  source?: string,
  meleeAttackerId?: string,
  /** The attacking kit's crit stats; player-dealt hits never crit. */
  attackerCrit?: EnemyCritStats,
): void {
  if (!target.alive || amount <= 0) return;
  let dealt = damageDealtModifier
    ? damageDealtModifier(target, amount, source)
    : amount;
  const enemyCrit = rollEnemyCrit(target, attackerCrit);
  if (target.team === "enemy" && isWeaponSource(source)) {
    // Sharp Edge: flat weapon damage bought by the player's crit chance.
    dealt += talentWeaponFlatDamage(playerTuning().critChancePct);
  }
  dealt = talentScaledDamage(target, dealt);
  if (target.team === "player") {
    // Fate's Favour: a crit on the defence halves the hit taken.
    dealt = talentIncomingHitDamage(dealt, playerTuning().critChancePct);
    // An enemy crit hits harder by its kit's crit damage.
    if (enemyCrit) dealt = enemyCritDamage(dealt, attackerCrit);
  }
  if (target.team === "player" && playerHitResolver) {
    const resolved = playerHitResolver(dealt, meleeAttackerId);
    dealt = resolved.damage;
    if (resolved.blocked === true) {
      target.onBlocked?.(flavor);
      return;
    }
  }
  if (
    target.team === "player" &&
    guardPlayerHit(
      target,
      dealt,
      flavor,
      source,
      meleeAttackerId,
      playerTuning().critChancePct,
      enemyCrit,
    )
  ) {
    return;
  }
  if (dealt <= 0) return;
  const roll = rollCrit(target, source);
  if (roll.crit) {
    // Read the bonus before reporting the crit, so the crit that spends
    // Combustion's stacks still gets their damage.
    const critDamagePct =
      playerTuning().critDamagePct + talentCritDamageBonusPct();
    dealt *= 1 + critDamagePct / 100;
    // Oddsmaker: a double crit adds a share of the crit's own damage.
    if (roll.double) dealt *= 1 + talentDoubleCritBonusPct() / 100;
    noteTalentCrit(target.id, source, roll.chancePct, critDamagePct);
  } else if (target.team === "enemy" && sourceCansCrit(source)) {
    noteTalentNonCrit();
  }
  target.hp = Math.max(0, target.hp - dealt);
  if (roll.crit) target.onDamaged?.(dealt, flavor, source, true);
  else if (source === undefined) target.onDamaged?.(dealt, flavor);
  else target.onDamaged?.(dealt, flavor, source);
  if (target.hp <= 0) {
    target.alive = false;
    target.onDeath?.();
  }
}

/**
 * A hit on the player from an enemy kit: the kit's crit stats ride along and
 * there is no melee attacker to retaliate against, so the two positional slots
 * between stay empty here instead of at every projectile call site.
 */
export function applyKitDamage(
  target: Damageable,
  amount: number,
  flavor: DamageFlavor,
  crit: EnemyCritStats | undefined,
): void {
  applyDamage(target, amount, flavor, undefined, undefined, crit);
}
