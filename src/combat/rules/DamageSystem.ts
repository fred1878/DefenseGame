import { playerTuning } from "../../config/player";
import {
  noteTalentCrit,
  noteTalentDeathRefused,
  noteTalentHitIgnored,
  noteTalentNonCrit,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
  talentDamageDealtMult,
  talentDodgePlayerHit,
  talentPlayerWarding,
  talentRefuseLethal,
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

/** Roll crit chance for one enemy hit, including talent bonuses. */
function rollCrit(target: Damageable, source?: string): boolean {
  if (target.team !== "enemy" || !sourceCansCrit(source)) return false;
  const chance =
    playerTuning().critChancePct + talentCritChanceBonusPct(target.id);
  return chance > 0 && Math.random() * 100 < chance;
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
): boolean {
  if (talentDodgePlayerHit()) {
    // De-sync: the hit never lands. Stolen Frame returns it to its attacker.
    noteTalentHitIgnored(dealt, meleeAttackerId);
    return true;
  }
  if (talentPlayerWarding()) return true;
  if (dealt < target.hp) return false;
  const floor = talentRefuseLethal();
  if (floor === null) return false;
  const applied = Math.max(0, target.hp - floor);
  target.hp = Math.max(floor, target.hp - applied);
  target.onDamaged?.(applied, flavor, source);
  noteTalentDeathRefused();
  return true;
}

export function applyDamage(
  target: Damageable,
  amount: number,
  flavor: DamageFlavor,
  source?: string,
  meleeAttackerId?: string,
): void {
  if (!target.alive || amount <= 0) return;
  let dealt = damageDealtModifier
    ? damageDealtModifier(target, amount, source)
    : amount;
  if (target.team === "enemy") {
    dealt *= talentDamageDealtMult(target.id);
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
    guardPlayerHit(target, dealt, flavor, source, meleeAttackerId)
  ) {
    return;
  }
  if (dealt <= 0) return;
  const crit = rollCrit(target, source);
  if (crit) {
    // Read the bonus before reporting the crit, so the crit that spends
    // Combustion's stacks still gets their damage.
    dealt *=
      1 + (playerTuning().critDamagePct + talentCritDamageBonusPct()) / 100;
    noteTalentCrit(target.id, source);
  } else if (target.team === "enemy" && sourceCansCrit(source)) {
    noteTalentNonCrit();
  }
  target.hp = Math.max(0, target.hp - dealt);
  if (crit) target.onDamaged?.(dealt, flavor, source, true);
  else if (source === undefined) target.onDamaged?.(dealt, flavor);
  else target.onDamaged?.(dealt, flavor, source);
  if (target.hp <= 0) {
    target.alive = false;
    target.onDeath?.();
  }
}
