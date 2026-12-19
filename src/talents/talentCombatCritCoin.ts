import type { DamageHit } from "../combat/rules/DamageSystem";
import { playerTuning } from "../config/player";
import { gameplayRandom } from "../core/rng";
import {
  type CoinCritBasis,
  coinCutPct,
  coinPayoutPct,
  coinWindowCrit,
  flipCoin,
  resetCoinState,
} from "./talentCoin";
import {
  hitCritChanceBonus,
  loadedDeckCritChancePct,
  stackedCritChancePct,
} from "./talentCombatCritChance";
import {
  critDamageBonus,
  stackedCritDamagePct,
} from "./talentCombatCritDamage";
import { talentSceneHooks } from "./talentCombatScene";
import { combatAbilities } from "./talentCombatState";

/**
 * The wager coin as the crit family reads it: the live crit stats that price
 * its window, the flip a crit starts, and Wildcard's flip on a miss. The
 * window's own state lives in `talentCoin`.
 */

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
      playerTuning().critChancePct +
        stackedCritChancePct() +
        loadedDeckCritChancePct(),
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
export function noteWagerFlip(
  critChancePct: number,
  critDamagePct: number,
): void {
  const flip = flipCoin(critChancePct, critDamagePct);
  if (!flip) return;
  talentSceneHooks()?.coinFlip(flip.heads, flip.jackpotGold);
  if (flip.freeSpellId) talentSceneHooks()?.castFreeSpell?.(flip.freeSpellId);
}

/** Crit stats that price a coin window, without spending a sure-crit hit. */
function coinCritBasisFromHit(targetId: string, hit: DamageHit) {
  return {
    chancePct: playerTuning().critChancePct + hitCritChanceBonus(targetId, hit),
    critDamagePct: playerTuning().critDamagePct + critDamageBonus(hit.cause),
  };
}

/** Wildcard: a hit that failed to crit still flips the coin, at its chance. */
export function noteWildcard(targetId: string, hit: DamageHit): void {
  const wild = combatAbilities().wildcard;
  if (!wild || wild.chancePct <= 0) return;
  if (gameplayRandom() * 100 >= wild.chancePct) return;
  const basis = coinCritBasisFromHit(targetId, hit);
  noteWagerFlip(basis.chancePct, basis.critDamagePct);
}

/** New night: no window, no crit basis, no refresh lock. */
export function resetCritCoin(): void {
  resetCoinState();
}
