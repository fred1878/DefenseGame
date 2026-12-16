/**
 * Wager coin: the heads/tails window a crit opens, what it pays or takes, and
 * the haste, spell vamp and free cast that ride on heads. The window is priced
 * from a crit basis the combat runtime passes in, since that basis also reads
 * the crit stacks it owns.
 */

import { gameplayRandom } from "../core/rng";
import { combatAbilities, combatClockMs } from "./talentCombatState";

/** The coin is re-flipped at most this often, so a crit burst is not a flip burst. */
export const COIN_REFRESH_MS = 500;

/**
 * Wager coin: the side that is up and when its window ends. One window only —
 * the side that lands next replaces the other instead of stacking with it.
 */
let headsUp = false;
let windowUntil = 0;
/** When the window may be replaced again (a crit inside the gap is no flip). */
let refreshAt = 0;
/** Crit chance and crit damage of the crit that opened the window. */
let windowChancePct = 0;
let windowDamagePct = 0;

/** The crit chance and crit damage a coin window is priced on. */
export type CoinCritBasis = { chancePct: number; damagePct: number };

/**
 * The heads bonus of one coin window: the build's own crit, crit chance × crit
 * damage ÷ 50 (base 10% / +50% pays 10%), doubled by Double or Nothing. It is
 * not capped.
 */
export function coinHeadsPct(
  critChancePct: number,
  critDamagePct: number,
  doubleMult = 1,
): number {
  return (
    ((Math.max(0, Math.min(100, critChancePct)) * Math.max(0, critDamagePct)) /
      50) *
    Math.max(0, doubleMult)
  );
}

/**
 * The cut a lost flip takes: the same as the heads bonus, so a lost flip risks
 * exactly what a won flip pays at every crit stat. A cut of 100% or more zeroes
 * the hit's damage, but a hit that would land still deals at least 1.
 */
export function coinTailsPct(
  critChancePct: number,
  critDamagePct: number,
  doubleMult = 1,
): number {
  return coinHeadsPct(critChancePct, critDamagePct, doubleMult);
}

/** The coin's heads bonus as the window stands now. */
export function coinPayoutPct(basis: CoinCritBasis): number {
  return coinHeadsPct(
    basis.chancePct,
    basis.damagePct,
    combatAbilities().coinDoubleMult,
  );
}

/** The coin's cut as the window stands now: the same as the heads bonus. */
export function coinCutPct(basis: CoinCritBasis): number {
  return coinTailsPct(
    basis.chancePct,
    basis.damagePct,
    combatAbilities().coinDoubleMult,
  );
}

/** Damage multiplier of the coin window running right now (1 = none). */
export function coinDamageMult(basis: CoinCritBasis): number {
  if (!combatAbilities().coin || combatClockMs() >= windowUntil) return 1;
  return headsUp
    ? 1 + coinPayoutPct(basis) / 100
    : Math.max(0, 1 - coinCutPct(basis) / 100);
}

/** The crit that opened the window, for the coin's live re-pricing. */
export function coinWindowCrit(): CoinCritBasis {
  return { chancePct: windowChancePct, damagePct: windowDamagePct };
}

/** The side that is up right now (false when tails or no window). */
export function coinIsHeads(): boolean {
  return headsUp;
}

/** How much of the coin window is left, in ms (0 or less = lapsed). */
export function coinWindowRemainingMs(): number {
  return windowUntil - combatClockMs();
}

const NO_HASTE = { attackSpeedPct: 0, moveSpeedPct: 0 };

/**
 * The House Always Wins: attack and move speed while the coin is heads. Read
 * per frame by the defense scene; zeros when the coin is tails, lapsed or not
 * learned.
 */
export function coinHeadsBuffPct(): {
  attackSpeedPct: number;
  moveSpeedPct: number;
} {
  const abilities = combatAbilities();
  const haste = abilities.coinHeadsHaste;
  if (!haste || !abilities.coin || !headsUp) return NO_HASTE;
  return combatClockMs() < windowUntil ? haste : NO_HASTE;
}

/**
 * Roll the Bones: spell vamp while the wager coin is heads. Zero on tails, on
 * a lapsed window, or when the coin node itself is not learned.
 */
export function coinHeadsSpellVampPct(): number {
  const abilities = combatAbilities();
  const pct = abilities.coinHeadsSpellVampPct;
  if (pct <= 0 || !abilities.coin || !headsUp) return 0;
  return combatClockMs() < windowUntil ? pct : 0;
}

/** What one flip decided: the side, the gold it banks, the free cast it grants. */
export type CoinFlip = {
  heads: boolean;
  jackpotGold: number;
  freeSpellId: string | null;
};

/**
 * Flip the wager coin on a crit: heads pays for `payoutMs`, tails cuts for
 * `penaltyMs`. Only one window is up at a time — the side that lands replaces
 * the other — and it can only be replaced once every `COIN_REFRESH_MS`, so a
 * crit burst is one gamble, not one per hit. The crit's own numbers price the
 * window. Null when there is no coin to flip. The caller tells the scene.
 */
export function flipCoin(
  critChancePct: number,
  critDamagePct: number,
): CoinFlip | null {
  const abilities = combatAbilities();
  const coin = abilities.coin;
  if (!coin || combatClockMs() < refreshAt) return null;
  windowChancePct = critChancePct;
  windowDamagePct = critDamagePct;
  refreshAt = combatClockMs() + COIN_REFRESH_MS;
  const headsChancePct = Math.min(
    100,
    coin.winChancePct + abilities.coinBiasPct,
  );
  headsUp = gameplayRandom() * 100 < headsChancePct;
  windowUntil = combatClockMs() + (headsUp ? coin.payoutMs : coin.penaltyMs);
  // Reckless Spellweaving: heads costs nothing and casts the spell for free.
  const free = abilities.coinHeadsFreeSpell;
  return {
    heads: headsUp,
    jackpotGold: headsUp ? abilities.coinGold : 0,
    freeSpellId: headsUp && free ? free.spellId : null,
  };
}

/** New night: no window, no crit basis, no refresh lock. */
export function resetCoinState(): void {
  headsUp = false;
  windowUntil = 0;
  refreshAt = 0;
  windowChancePct = 0;
  windowDamagePct = 0;
}
