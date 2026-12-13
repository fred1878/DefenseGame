import type {
  DamageCause,
  DamageDelivery,
  DamageHit,
} from "../combat/rules/DamageSystem";
import { playerTuning } from "../config/player";
import { gameplayRandom } from "../core/rng";
import { gearElementDamagePct } from "../gear/gearRuntime";
import {
  coinCutPct,
  coinPayoutPct,
  coinWindowCrit,
  flipCoin,
  resetCoinState,
  type CoinCritBasis,
} from "./talentCoin";
import {
  isHardControlled,
  isMeleeWeaponHit,
  talentPlayer,
  talentSceneHooks,
} from "./talentCombatScene";
import { combatAbilities, combatClockMs } from "./talentCombatState";

/**
 * Every talent that moves a crit: the chance and damage rows, the stacks a
 * non-crit banks (Combustion), the sure-crit counter, the crit windows a crit
 * opens (Fate's Clock), and the wager coin, which is priced on the crit that
 * flipped it.
 */

/** Combustion stacks: hits that could crit and did not, since the last crit. */
let nonCritStacks = 0;
/** Player hits whose crit was rolled (The Twenty-First counts them). */
let critHits = 0;
/** Player crits this night (Lucky 7 counts them). */
let critCount = 0;
/** Reckless Spellweaving: kills this night, each adding spell crit damage. */
let nightKills = 0;
/** Gambler's Edge: melee kills whose crit damage stack is still running. */
const meleeKillAt: number[] = [];
/** Fate's Clock: the melee-crit and spell-crit move-speed windows, kept apart. */
let meleeCritSpeedUntil = 0;
let spellCritSpeedUntil = 0;

/** Fate's Clock rank 2: crit damage worth a share of the frost bonus. */
function frostCritDamageBonus(): number {
  const sharePct = combatAbilities().frostCritDamagePct;
  if (sharePct <= 0) return 0;
  return (gearElementDamagePct("frost") * sharePct) / 100;
}

const NO_CRIT_SPEED = { meleePct: 0, spellPct: 0 };

/**
 * Fate's Clock rank 1: move speed from the melee-crit and spell-crit windows.
 * They are independent, so a build that lands both is faster than either alone.
 * Read per frame by the defense scene; zeros once a window lapses.
 */
export function critMoveSpeedPct(): { meleePct: number; spellPct: number } {
  const speed = combatAbilities().critMoveSpeed;
  if (!speed) return NO_CRIT_SPEED;
  return {
    meleePct: combatClockMs() < meleeCritSpeedUntil ? speed.meleePct : 0,
    spellPct: combatClockMs() < spellCritSpeedUntil ? speed.spellPct : 0,
  };
}

/** Combat crit chance from talent state alone (Combustion stacks). */
function stackedCritChancePct(): number {
  const comb = combatAbilities().combustion;
  return comb ? nonCritStacks * comb.critChancePct : 0;
}

/** Live melee-kill crit stacks, dropping every stack past its window. */
export function meleeKillStacks(): number {
  const stack = combatAbilities().critDamageOnMeleeKill;
  if (!stack) {
    meleeKillAt.length = 0;
    return 0;
  }
  while (
    meleeKillAt.length > 0 &&
    combatClockMs() - meleeKillAt[0]! >= stack.ms
  ) {
    meleeKillAt.shift();
  }
  return meleeKillAt.length;
}

/** When the newest melee kill landed (undefined before the first one). */
export function newestMeleeKillAt(): number | undefined {
  return meleeKillAt[meleeKillAt.length - 1];
}

/** Combat crit damage from talent state alone (Combustion, All In, kills). */
function stackedCritDamagePct(): number {
  const abilities = combatAbilities();
  const comb = abilities.combustion;
  let bonus = comb ? nonCritStacks * comb.critDamagePct : 0;
  const killStack = abilities.critDamageOnMeleeKill;
  if (killStack) bonus += meleeKillStacks() * killStack.pctPerStack;
  // All In: nothing at half health, the full cap on the last hit point.
  const allIn = abilities.critDamageAtLowHp;
  const player = talentPlayer();
  if (allIn && player && player.maxHp > 0) {
    const missing = Math.min(1, Math.max(0, 1 - player.hp / player.maxHp));
    bonus += allIn.maxPct * Math.min(1, Math.max(0, (missing - 0.5) / 0.5));
  }
  return bonus;
}

/**
 * Crit chance talents add to one of the player's rolls, apart from the base
 * stat. `spell` marks a spell roll, which also earns the spell-only rows.
 */
function talentCritChance(targetId: string, spell: boolean): number {
  const abilities = combatAbilities();
  let bonus = stackedCritChancePct();
  if (abilities.critVsControlPct > 0 && isHardControlled(targetId)) {
    bonus += abilities.critVsControlPct;
  }
  if (spell) bonus += abilities.spellCritChancePct;
  return bonus;
}

/** Crit chance bonus for one player-dealt hit, counted from the hook. */
export function critChanceBonus(targetId: string, hit?: DamageHit): number {
  const abilities = combatAbilities();
  let bonus = talentCritChance(targetId, hit?.cause === "spell");
  // Gambler's Edge: the crit chance is bought for melee weapon hits only.
  if (hit !== undefined && isMeleeWeaponHit(hit)) {
    bonus += abilities.meleeCritChancePct;
  }
  // The Twenty-First: one hit in every `hits` is certain to crit. A control's
  // own roll does not spend one of those hits.
  const sure = abilities.sureCrit;
  if (sure && sure.hits > 0) {
    critHits += 1;
    if (critHits % sure.hits === 0) bonus += 100;
  }
  return bonus;
}

/** Crit damage bonus for player-dealt hits (spell rows read `cause`). */
export function critDamageBonus(cause?: DamageCause): number {
  const abilities = combatAbilities();
  let bonus = stackedCritDamagePct();
  // Fate's Clock rank 2: a share of the frost damage bonus is crit damage.
  bonus += frostCritDamageBonus();
  // Reckless Spellweaving: spell crits pay its flat row plus one per kill.
  if (cause === "spell") {
    bonus +=
      abilities.spellCritDamagePct +
      nightKills * abilities.spellCritDamagePerKillPct;
  }
  // Lucky 7: the bonus is read before the crit is counted, so test the next.
  const seven = abilities.luckySeven;
  if (seven && (critCount + 1) % seven.every === 0) bonus += seven.pct;
  return bonus;
}

/**
 * Fate's Clock rank 3: a control rolls the player's spell crit chance on its
 * own, apart from whatever the applying ability rolled, and a crit control
 * lasts longer by the player's bonus crit damage.
 */
export function controlCritMult(targetId: string): number {
  if (!combatAbilities().controlCrit) return 1;
  const chancePct =
    playerTuning().critChancePct + talentCritChance(targetId, true);
  if (chancePct <= 0) return 1;
  if (gameplayRandom() * 100 >= chancePct) return 1;
  // The crit damage stat, not a one-shot rider such as Lucky 7's next crit:
  // a control that stretched by it would bank that bonus again every roll.
  const critDamagePct = playerTuning().critDamagePct + frostCritDamageBonus();
  return 1 + Math.max(0, critDamagePct) / 100;
}

/** Sharp Edge: flat weapon damage from the player's crit chance. */
export function weaponFlatDamage(critChancePct: number): number {
  const sharp = combatAbilities().critWeaponDamage;
  if (!sharp || sharp.perCritPct <= 0) return 0;
  return (
    Math.floor(Math.max(0, critChancePct) / sharp.perCritPct) * sharp.damage
  );
}

/** Fate's Favour: a crit on the defence halves the hit taken. */
export function incomingHitDamage(
  amount: number,
  critChancePct: number,
): number {
  const fate = combatAbilities().fateRoll;
  if (!fate || gameplayRandom() * 100 >= critChancePct) return amount;
  return amount / 2;
}

/** Snake Eyes: an enemy crit rolls your crit chance; a crit takes no damage. */
export function negatePlayerHit(
  critChancePct: number,
  incomingCrit: boolean,
): boolean {
  if (!combatAbilities().snakeEyes || !incomingCrit) return false;
  return gameplayRandom() * 100 < critChancePct;
}

/** Oddsmaker: the extra damage of a double crit (0 = no double-crit node). */
export function doubleCritBonusPct(): number {
  return combatAbilities().doubleCrit?.bonusPct ?? 0;
}

/** Loaded Dice: the share of failed crit rolls that are taken again. */
export function critRerollPct(): number {
  return combatAbilities().critReroll?.chancePct ?? 0;
}

/** A burn or ground-zone tick, not the spell hit that applied it. */
function isDamageOverTime(delivery?: DamageDelivery): boolean {
  return delivery === "dot" || delivery === "lingerTick";
}

/** Reckless Spellweaving: bank one kill toward the night's spell crit damage. */
export function noteSpellCritKill(): void {
  if (combatAbilities().spellCritDamagePerKillPct > 0) nightKills += 1;
}

/** Gambler's Edge: bank one melee kill, capped at the node's stack count. */
export function noteMeleeCritKill(now: number): void {
  const stack = combatAbilities().critDamageOnMeleeKill;
  if (!stack) return;
  meleeKillAt.push(now);
  while (meleeKillAt.length > stack.maxStacks) meleeKillAt.shift();
}

/** Scene hook: a player-dealt hit crit, with the numbers its roll used. */
export function noteCrit(
  targetId: string,
  cause?: DamageCause,
  critChancePct = 0,
  critDamagePct = 0,
  dealt = 0,
  delivery?: DamageDelivery,
): void {
  const abilities = combatAbilities();
  const hooks = talentSceneHooks();
  if (abilities.combustion) nonCritStacks = 0;
  if (abilities.powderKeg) hooks?.spawnKeg(targetId);
  const burn = abilities.spellCritBurn;
  // Ignite rides spell crits only, never weapon, proc, talent or reflect crits.
  if (burn && cause === "spell") hooks?.applyBurn(targetId, burn.dps);
  // Gambler's Edge: a melee weapon crit leaves a bleed worth a share of it.
  const bleed = abilities.meleeCritBleed;
  if (bleed && cause === "weapon" && delivery === "melee" && dealt > 0) {
    hooks?.applyBleed(targetId, (dealt * bleed.pct) / 100, bleed.ms);
  }
  // Fate's Clock rank 1: a melee crit and a direct hit spell crit each open a
  // window. A damage-over-time tick refreshes neither.
  const speed = abilities.critMoveSpeed;
  if (speed) {
    if (cause === "weapon" && delivery === "melee") {
      meleeCritSpeedUntil = combatClockMs() + speed.ms;
    } else if (cause === "spell" && !isDamageOverTime(delivery)) {
      spellCritSpeedUntil = combatClockMs() + speed.ms;
    }
  }
  critCount += 1;
  flipWagerCoin(critChancePct, critDamagePct);
}

/** Crit stats that price a coin window, without spending a sure-crit hit. */
function coinCritBasisFromHit(
  targetId: string,
  hit: DamageHit,
): { chancePct: number; critDamagePct: number } {
  let chanceBonus = talentCritChance(targetId, hit.cause === "spell");
  if (isMeleeWeaponHit(hit)) {
    chanceBonus += combatAbilities().meleeCritChancePct;
  }
  return {
    chancePct: playerTuning().critChancePct + chanceBonus,
    critDamagePct: playerTuning().critDamagePct + critDamageBonus(hit.cause),
  };
}

/** Scene hook: a player-dealt hit that could crit and did not. */
export function noteNonCrit(targetId: string, hit: DamageHit): void {
  if (combatAbilities().combustion) nonCritStacks += 1;
  const wild = combatAbilities().wildcard;
  if (!wild || wild.chancePct <= 0) return;
  if (gameplayRandom() * 100 >= wild.chancePct) return;
  const basis = coinCritBasisFromHit(targetId, hit);
  flipWagerCoin(basis.chancePct, basis.critDamagePct);
}

/**
 * Crit chance and crit damage the coin is priced on right now: the crit that
 * opened the window with its own bonuses (Lucky 7, The Twenty-First), or the
 * player's current stats when those have moved since (All In at low health,
 * Combustion stacks, a gear swap) — whichever is higher. The window is read
 * live, so a change re-prices it without waiting for another flip.
 */
export function coinBasis(): CoinCritBasis {
  const window = coinWindowCrit();
  return {
    chancePct: Math.max(
      playerTuning().critChancePct + stackedCritChancePct(),
      window.chancePct,
    ),
    damagePct: Math.max(
      playerTuning().critDamagePct + stackedCritDamagePct(),
      window.damagePct,
    ),
  };
}

/** The payout (heads) or cut (tails) of the coin as it stands now. */
export function wagerCoinPct(heads: boolean): number {
  const basis = coinBasis();
  return heads ? coinPayoutPct(basis) : coinCutPct(basis);
}

/**
 * Flip the wager coin on a crit: heads pays for `payoutMs`, tails cuts for
 * `penaltyMs`. Only one window is up at a time — the side that lands replaces
 * the other — and it can only be replaced once every `COIN_REFRESH_MS`, so a
 * crit burst is one gamble, not one per hit. The crit's own numbers price the
 * window; Jackpot banks gold on a win.
 */
function flipWagerCoin(critChancePct: number, critDamagePct: number): void {
  const flip = flipCoin(critChancePct, critDamagePct);
  if (!flip) return;
  talentSceneHooks()?.coinFlip(flip.heads, flip.jackpotGold);
  if (flip.freeSpellId) talentSceneHooks()?.castFreeSpell?.(flip.freeSpellId);
}

/** Drop the night's crit stacks, counters and coin windows. */
export function resetCrit(): void {
  nonCritStacks = 0;
  critHits = 0;
  critCount = 0;
  nightKills = 0;
  meleeKillAt.length = 0;
  meleeCritSpeedUntil = 0;
  spellCritSpeedUntil = 0;
  resetCoinState();
}
