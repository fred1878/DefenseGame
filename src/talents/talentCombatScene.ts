import type {
  DamageHit,
  DamageType,
  Damageable,
} from "../combat/rules/DamageSystem";
import { liveArmour } from "./talentArmour";

/**
 * The scene's handles into the talent runtime, in one place: the player body,
 * the hooks a night installs, and the control state an enemy is in. Every
 * talent module reads them from here, so none of them needs the runtime face
 * and no module cycle appears between the rule families.
 */

/** Control state the scene reports for one enemy. */
export type TalentControlStatus = {
  rooted: boolean;
  stunned: boolean;
  slowed: boolean;
};

/** Scene behaviour the talent runtime cannot reach itself (null before/after a night). */
export type TalentSceneHooks = {
  controlStatus: (enemyId: string) => TalentControlStatus;
  spawnKeg: (targetId: string) => void;
  applyBurn: (targetId: string, dps: number, ms: number) => void;
  /** A melee crit bleeds the target for `totalDamage` over `ms` (Gambler's Edge). */
  applyBleed: (targetId: string, totalDamage: number, ms: number) => void;
  /** The enemy is burning with a fire DoT (Fury of Flames). */
  isBurning: (enemyId: string) => boolean;
  /** The enemy stands inside melee reach plus `extraWu` (Fury of Flames). */
  inMeleeRange: (enemyId: string, extraWu: number) => boolean;
  /** Return an ignored hit to its attacker (Stolen Frame). */
  reflectHit: (attackerId: string, amount: number, stunMs: number) => void;
  /** Stun a target and every enemy in a line behind it (Kairos' Due). */
  stunLine: (
    targetId: string,
    stunMs: number,
    widthWu: number,
    lengthWu: number,
  ) => void;
  /**
   * The wager coin landed: heads pays, tails takes its cut (Wager).
   * `jackpotGold` is the gold the flip banks for a won night (Jackpot, 0 on
   * tails).
   */
  coinFlip: (heads: boolean, jackpotGold: number) => void;
  /** How many enemies stand within `rangeWu` of the player (Bone Guard). */
  enemiesInRange?: (rangeWu: number) => number;
  /** Heal every living ally for `pctOfMaxHp` of its maximum (Bone Guard). */
  healAllies?: (pctOfMaxHp: number) => void;
  /** Burn for `totalDamage` over `ms` as fire (Burning Effigy). */
  applySpellBurn?: (targetId: string, totalDamage: number, ms: number) => void;
  /** Kairos slow/stun procs on a spell direct hit. */
  applySpellDirectHitProcs?: (enemyId: string) => void;
  /** Brittle after a frost spell direct hit (Brittle). */
  applyBrittle?: (enemyId: string, pct: number, ms: number) => void;
  /** Non-frost damage amp while an enemy is Brittle. */
  brittleDamageTakenMult?: (enemyId: string, type: DamageType) => number;
  /** The burn's death blast: `damage` in `radiusWu` around the target. */
  detonateBurn?: (targetId: string, damage: number, radiusWu: number) => void;
  /**
   * Cast a spell for free, without touching its cooldown. Return `false` when
   * the scene refused the cast (no night running, the player cannot act yet),
   * so a low-health cast can wait for the next tick instead of being spent.
   */
  castFreeSpell?: (spellId: string, radiusMult?: number) => boolean | undefined;
  /** Cast `spellId` `casts` times, `intervalMs` apart, for free. */
  castFreeSpellBurst?: (
    spellId: string,
    casts: number,
    intervalMs: number,
  ) => void;
  /** Thunderous Rebuke: the shockwave centred on the player. */
  rebuke?: (
    weaponDamagePct: number,
    maxHpPct: number,
    knockbackWu: number,
    radiusWu: number,
  ) => void;
};

let playerRef: Damageable | null = null;
let hooks: TalentSceneHooks | null = null;

/** Scene hook: the player Bloodthirsty heals on a kill (null when gone). */
export function setTalentPlayer(player: Damageable | null): void {
  playerRef = player;
}

/** The player body this night reads (null before/after a night). */
export function talentPlayer(): Damageable | null {
  return playerRef;
}

/** Install the scene hooks for one night (null on teardown). */
export function setTalentSceneHooks(next: TalentSceneHooks | null): void {
  hooks = next;
}

/** The hooks of the current night (null before/after a night). */
export function talentSceneHooks(): TalentSceneHooks | null {
  return hooks;
}

/** Player health as a percentage, or null when there is no player body. */
export function playerHpPct(): number | null {
  const player = playerRef;
  if (!player || player.maxHp <= 0) return null;
  return (player.hp / player.maxHp) * 100;
}

/** A flat stat worth `pct` of the player's max HP (Sentinel). */
export function maxHpShare(pct: number): number {
  return playerRef && pct > 0 ? (playerRef.maxHp * pct) / 100 : 0;
}

/** A melee swing with the equipped weapon (never a shot, spell or proc). */
export function isMeleeWeaponHit(hit: DamageHit): boolean {
  return (
    hit.origin === "player" &&
    hit.cause === "weapon" &&
    hit.delivery === "melee"
  );
}

/** Control state the scene reports for `enemyId` (null without a scene). */
function controlOf(enemyId: string): TalentControlStatus | null {
  return hooks ? hooks.controlStatus(enemyId) : null;
}

/** Whether `enemyId` is rooted, stunned or slowed right now. */
export function isControlled(enemyId: string): boolean {
  const s = controlOf(enemyId);
  return s !== null && (s.rooted || s.stunned || s.slowed);
}

/** Whether `enemyId` is rooted or stunned right now (a hard control). */
export function isHardControlled(enemyId: string): boolean {
  const s = controlOf(enemyId);
  return s !== null && (s.rooted || s.stunned);
}

/** Whether the enemy is inside melee reach plus `extraWu` (false with no scene). */
export function isInMeleeRange(targetId: string, extraWu: number): boolean {
  return hooks ? hooks.inMeleeRange(targetId, extraWu) : false;
}

/** Armour talents add live this frame (the scene pushes it into the resolver). */
export function talentLiveArmour(): number {
  return liveArmour({
    maxHp: playerRef?.maxHp ?? 0,
    enemiesInRange: (rangeWu) => hooks?.enemiesInRange?.(rangeWu) ?? 0,
  });
}
