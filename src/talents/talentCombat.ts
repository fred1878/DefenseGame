import { gameplayRandom } from "../core/rng";
import type {
  DamageCause,
  DamageDelivery,
  DamageHit,
  DamageType,
  Damageable,
} from "../combat/rules/DamageSystem";
import type { StackBuffDef } from "../combat/rules/stackBuffs";
import { setTalentHooks } from "../combat/rules/talentHooks";
import { playerTuning } from "../config/player";
import {
  gearArmourIsAllMail,
  gearElementDamagePct,
  gearPhysicalDamagePct,
  gearSpellPowerPct,
} from "../gear/gearRuntime";
import { liveRamps, type LiveRamp } from "../gear/affixRamps";
import { rampLabel } from "../gear/gearText";
import type { StatModifier } from "../gear/gearTypes";
import type { TalentAbilities } from "./talentAbilities";
import {
  adaptiveArmourBonus,
  armourWindowRemainingMs,
  liveArmour,
  noteArmourStack,
  resetArmourState,
} from "./talentArmour";
import { bankReviveKill, gravePactDamageTakenMult } from "./talentBoneChoir";
import {
  coinCutPct,
  coinDamageMult as coinWindowDamageMult,
  coinIsHeads,
  coinPayoutPct,
  coinWindowCrit,
  coinWindowRemainingMs,
  flipCoin,
  resetCoinState,
  type CoinCritBasis,
} from "./talentCoin";
import {
  combatAbilities,
  combatClockMs,
  noteCombatClock,
  setCombatAbilities,
} from "./talentCombatState";
import { abilityLine } from "./talentText";
import type { TalentAbility } from "./talentTypes";
import {
  resetWindHeals,
  tickOutOfCombatRegen,
  tickWindHeals,
  triggerWinds,
} from "./talentWinds";

/**
 * Combat state for the talent behaviours a flat stat cannot express: wide-arc
 * stacks, the riposte window, the heavy-blow roll and the health a Bloodthirsty
 * kill adds.
 *
 * Flurry and momentum are *not* here: they are stacking buffs, so they ride the
 * shared `StackBuffs` runtime that gear mechanics use. `talentStackBuffDefs`
 * hands their defs to `gearRuntime`; the ids are source-scoped, so a talent's
 * stacks never merge with an item's.
 *
 * The learned abilities and the frame clock live in `talentCombatState`, so a
 * split module such as `talentBoneChoir` reads them without importing this one.
 */
/** When each recent melee hit landed, oldest first (wide-arc stacks). */
let stackTimes: number[] = [];
/** Whether the last `meleeHitMultiplier` roll was a heavy blow. */
let heavyLanded = false;
let riposteArmedUntil = 0;
let riposteCooldownUntil = 0;
/** The player a Bloodthirsty kill grants HP to (set by the defense scene). */
let playerRef: Damageable | null = null;
/** Combustion stacks: hits that could crit and did not, since the last crit. */
let nonCritStacks = 0;
/** Shadowform is up (the scene reports it): Deathless's bonuses need it. */
let shadowformUp = false;
/** When the player last moved (0 = not tracked yet). */
let stillSince = 0;
/** When the current run of movement started (-1 = standing still). */
let movingSince = -1;
/** Refused-death charge spent this night (Second Chance and Rewind share it). */
let refusalUsed = false;
/** Spell cast phase the scene last reported (null = idle). */
let castPhase: "windup" | "channeling" | null = null;
/** Hold the Line's planted steps and the clock they decay on. */
let holdSteps = 0;
let holdAt = 0;
let holdCarryMs = 0;
/** When each hit taken landed, for Grit's stacks. */
const hitTakenAt: number[] = [];
/** Ward from a refused death; player hits are ignored until it ends. */
let wardUntilMs = 0;
/** When the player last took a hit (null = not yet this night). */
let lastHitAt: number | null = null;
/** Last clock `talentNightTick` saw, for the frame delta. */
let lastTickAt = 0;
/** Thunderous Rebuke: hits taken since the last shockwave. */
let rebukeHits = 0;
/** Nine Lives: armed, and the hits it still ignores. */
let nineLivesArmed = false;
let nineLivesCharges = 0;
/** Gambler's Edge: melee kills whose crit damage stack is still running. */
const meleeKillAt: number[] = [];
/** Second Cut: when the melee-hit haste window ends. */
let meleeHasteUntil = 0;
/** Fate's Clock: the melee-crit and spell-crit move-speed windows, kept apart. */
let meleeCritSpeedUntil = 0;
let spellCritSpeedUntil = 0;
/** Borrowed Time: the low-health nova has already fired this night. */
let lowHpNovaFired = false;
/** Bone Guard: ally kills banked this fight, each worth weapon damage. */
let allyKillStacks = 0;
/** Burning Effigy: who is burning, until when, and the hit that lit them. */
const burnWindows = new Map<string, { until: number; initial: number }>();
/** Reckless Spellweaving: kills this night, each adding spell crit damage. */
let nightKills = 0;
/** Last Ember: the low-health free cast fires once a night. */
let lowHpCastsFired = false;

/**
 * Notifications the HUD shows for a moment (wind callouts, the Nine Lives
 * save that arms the buffer, a turned crit, a rebuke wave). The runtime queues
 * them; the defense scene drains the queue once a frame and turns each into a
 * callout. Spending a charge is already visible as a pip going dark, so it is
 * not a second full-screen beat.
 */
export type TalentHudEvent =
  | { kind: "wind"; label: string; healPct: number }
  | { kind: "saved" }
  | { kind: "critTurned" }
  | { kind: "rebuke" }
  | { kind: "staticSurge" };

const hudEvents: TalentHudEvent[] = [];

/** Take every event queued since the last call (empty when nothing happened). */
export function drainTalentHudEvents(): TalentHudEvent[] {
  if (hudEvents.length === 0) return [];
  const out = hudEvents.slice();
  hudEvents.length = 0;
  return out;
}

/**
 * The art a HUD buff tile draws: a talent-strip silhouette (tinted) or a
 * coloured spell icon. Plain names/keys only, so the talent layer stays out of
 * the UI's icon modules.
 */
export type TalentBuffIcon =
  | { sheet: "talent"; name: string; tint?: number }
  | { sheet: "spell"; key: string };

/** One live buff the HUD strip shows: stacks and/or the seconds left. */
export type TalentBuffView = {
  id: string;
  label: string;
  icon: TalentBuffIcon;
  stacks?: number;
  stacksMax?: number;
  remainingMs?: number;
  durationMs?: number;
  /** A hit counter rather than stacks (Thunderous Rebuke). */
  counter?: { current: number; max: number };
  /** One-line explanation for the HUD tooltip. */
  detail?: string;
};

/** "Second Wind" … "Sixth Wind" for a threshold; the tree's own order. */
export function windName(hpPct: number): string {
  const names: Record<number, string> = {
    10: "Second Wind",
    20: "Third Wind",
    30: "Fourth Wind",
    40: "Fifth Wind",
    50: "Sixth Wind",
  };
  return names[hpPct] ?? "Wind";
}
/** Player hits whose crit was rolled (The Twenty-First counts them). */
let critHits = 0;
/** Player crits this night (Lucky 7 counts them). */
let critCount = 0;
/** Recent HP samples, oldest first (Rewind). */
const hpHistory: Array<{ at: number; hp: number }> = [];
/** Rewind samples HP this often; the window itself is the node's. */
const HP_SAMPLE_MS = 250;

export type TalentControlStatus = {
  rooted: boolean;
  stunned: boolean;
  slowed: boolean;
};

/** Scene behaviour the talent runtime cannot reach itself (null before/after a night). */
export type TalentSceneHooks = {
  controlStatus: (enemyId: string) => TalentControlStatus;
  spawnKeg: (targetId: string) => void;
  applyBurn: (targetId: string, dps: number) => void;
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

let sceneHooks: TalentSceneHooks | null = null;

/** Install the learned talents' behaviours; clears any live combat state. */
export function setTalentAbilities(next: TalentAbilities): void {
  setCombatAbilities(next);
  resetTalentCombat();
  // Gear owns lifesteal and enemies own the death, so they reach these two
  // behaviours through the shared hook registry instead of importing talents.
  setTalentHooks({
    lifestealScale: lifestealMultiplier,
    onEnemyKilled: noteTalentKill,
    onEnemyDied: noteTalentEnemyDied,
    onSpellHit: noteTalentSpellHit,
    spellEcho: () => combatAbilities().spellEcho,
    spellDamageMult,
    lightningKnockbackPct: stillnessLightningKnockbackPct,
    critChanceBonusPct: critChanceBonus,
    critDamageBonusPct: critDamageBonus,
    controlDurationMult,
    controlCritMult,
    onPlayerCrit: noteCrit,
    onPlayerNonCrit: noteNonCrit,
    critRerollPct,
    weaponFlatDamage,
    incomingHitDamage,
    negatePlayerHit,
    doubleCritBonusPct,
    damageDealtMult: talentDamageMult,
    refuseLethal,
    onDeathRefused: deathRefused,
    playerWarding,
    flatReductionMult,
    slowStrengthMult: slowStrength,
    aoeRadiusMult,
    stunDurationMs: stunAfterRoll,
    dodgePlayerHit,
    onPlayerHitIgnored: reflectIgnoredHit,
    onWeaponHitTalent: lineStunOnHit,
    incomingDamageMult: damageTakenMult,
    flatReductionBonus,
    healingReceivedMult,
    rangedHitMult,
    meleeDamageMult,
    ignoreEnemyCrit,
    nineLivesAbsorb,
    nineLivesSave,
    onPlayerHitTaken: noteTalentPlayerHitTaken,
    frostShadowRiderPct: () => combatAbilities().frostShadowRiderPct,
    meleeElementalRiderPct,
    spellPhysicalRiderPct,
    lifestealBonusPct,
    weaponDamageMult,
  });
}

export function talentCombatAbilities(): TalentAbilities {
  return combatAbilities();
}

/**
 * Stack buffs the learned talents grant, in the gear-mechanic vocabulary so
 * both sources share one runtime (`StackBuffs`). Blade's flurry is melee only,
 * and its `@talent` source keeps it out of every item's melee flurry buff.
 */
export function talentStackBuffDefs(learned: TalentAbilities): StackBuffDef[] {
  const defs: StackBuffDef[] = [];
  if (learned.flurry) {
    defs.push({
      id: "flurryMelee@talent",
      perStackPct: learned.flurry.pctPerStack,
      maxStacks: learned.flurry.maxStacks,
      durationMs: learned.flurry.ms,
      trigger: "meleeHit",
    });
  }
  if (learned.momentum) {
    defs.push({
      id: "momentum@talent",
      perStackPct: learned.momentum.pctPerStack,
      maxStacks: learned.momentum.maxStacks,
      durationMs: learned.momentum.ms,
      trigger: "kill",
    });
  }
  return defs;
}

/** Scene hook: the player Bloodthirsty heals on a kill (null when gone). */
export function setTalentPlayer(player: Damageable | null): void {
  playerRef = player;
}

/** Install the scene hooks for one night (null on teardown). */
export function setTalentSceneHooks(next: TalentSceneHooks | null): void {
  sceneHooks = next;
}

/** The scene reports the player's spell phase each frame (Still Hour, Due Time). */
export function noteTalentCastPhase(
  phase: "windup" | "channeling" | null,
): void {
  castPhase = phase;
}

export function noteTalentMovement(now: number, moving: boolean): void {
  noteCombatClock(now);
  updateHoldSteps(now, moving);
  if (moving || stillSince <= 0) stillSince = now;
  if (moving) {
    if (movingSince < 0) movingSince = now;
  } else {
    movingSince = -1;
  }
  sampleHp(now);
}

/** Hold the Line: one step per `stepMs` planted, one lost per `decayMs` moving. */
function updateHoldSteps(now: number, moving: boolean): void {
  const line = combatAbilities().holdTheLine;
  const dt = holdAt > 0 ? Math.max(0, now - holdAt) : 0;
  holdAt = now;
  if (!line) {
    holdSteps = 0;
    holdCarryMs = 0;
    return;
  }
  if (!moving) {
    holdCarryMs = 0;
    const planted = Math.max(0, now - stillSince);
    holdSteps = Math.min(line.maxSteps, Math.floor(planted / line.stepMs));
    return;
  }
  holdCarryMs += dt;
  const drop = Math.floor(holdCarryMs / line.decayMs);
  if (drop > 0) {
    holdSteps = Math.max(0, holdSteps - drop);
    holdCarryMs -= drop * line.decayMs;
  }
}

/** Player health as a percentage, or null when there is no player body. */
function playerHpPct(): number | null {
  const player = playerRef;
  if (!player || player.maxHp <= 0) return null;
  return (player.hp / player.maxHp) * 100;
}

/** Grit's banked stacks: hits taken inside the window, dropped after the hold. */
function gritStacks(): number {
  const grit = combatAbilities().gritStacks;
  if (!grit) return 0;
  while (
    hitTakenAt.length > 0 &&
    combatClockMs() - hitTakenAt[0]! > grit.holdMs
  ) {
    hitTakenAt.shift();
  }
  return Math.min(grit.maxStacks, hitTakenAt.length);
}

/** Scene hook: a hit taken landed (Grit and Adaptive Armor bank a stack). */
export function noteTalentPlayerHitTaken(): void {
  const abilities = combatAbilities();
  const now = combatClockMs();
  lastHitAt = now;
  noteArmourStack();
  const grit = abilities.gritStacks;
  if (grit) {
    hitTakenAt.push(now);
    while (hitTakenAt.length > 0 && now - hitTakenAt[0]! > grit.holdMs) {
      hitTakenAt.shift();
    }
  }
  const rebuke = abilities.thunderousRebuke;
  if (rebuke) {
    rebukeHits += 1;
    if (rebukeHits >= rebuke.hits) {
      rebukeHits = 0;
      hudEvents.push({ kind: "rebuke" });
      sceneHooks?.rebuke?.(
        rebuke.weaponDamagePct,
        rebuke.maxHpPct,
        rebuke.knockbackWu,
        rebuke.radiusWu,
      );
    }
  }
}

/** Flat reduction from the Survivor pieces, added after the gear total. */
function flatReductionBonus(): number {
  const ctx = talentFlatReductionContext();
  return ctx.holdSteps + ctx.lowHp + ctx.cornered + ctx.grit;
}

function talentFlatReductionContext(): {
  holdSteps: number;
  lowHp: number;
  cornered: number;
  grit: number;
} {
  const abilities = combatAbilities();
  const line = abilities.holdTheLine;
  const low = abilities.lowHpReduction;
  const cornered = abilities.cornered;
  const grit = abilities.gritStacks;
  const hpPct = playerHpPct();
  let lowHp = 0;
  if (low && hpPct !== null && low.fromHpPct > 0) {
    const fall = Math.max(
      0,
      Math.min(1, (low.fromHpPct - hpPct) / low.fromHpPct),
    );
    lowHp = low.maxBonus * fall;
  }
  const corneredBonus =
    cornered && hpPct !== null && hpPct <= cornered.hpPct
      ? cornered.flatReduction
      : 0;
  return {
    holdSteps: line ? holdSteps : 0,
    lowHp,
    cornered: corneredBonus,
    grit: grit ? grit.perStack * gritStacks() : 0,
  };
}

/** Iron Stomach: every heal the player receives is this much larger. */
function healingReceivedMult(): number {
  const heal = combatAbilities().healingReceived;
  return heal ? 1 + heal.pct / 100 : 1;
}

/** Shieldwall: ranged hits land softer while every armour slot is mail. */
function rangedHitMult(): number {
  const guard = combatAbilities().mailRangedGuard;
  if (!guard || !gearArmourIsAllMail()) return 1;
  return Math.max(0, 1 - guard.reductionPct / 100);
}

/** Undying Will: melee damage rising as health falls below `fromHpPct`. */
function meleeDamageMult(): number {
  const low = combatAbilities().lowHpMeleeDamage;
  const hpPct = playerHpPct();
  if (!low || hpPct === null || low.fromHpPct <= 0) return 1;
  const missing = Math.min(
    1,
    Math.max(0, (low.fromHpPct - hpPct) / low.fromHpPct),
  );
  return 1 + (low.maxBonusPct * missing) / 100;
}

/** Stubborn: a chance to shrug off an enemy crit. */
function ignoreEnemyCrit(): boolean {
  const ignore = combatAbilities().critIgnore;
  if (!ignore) return false;
  const turned = gameplayRandom() * 100 < ignore.chancePct;
  if (turned) hudEvents.push({ kind: "critTurned" });
  return turned;
}

/** A flat stat worth `pct` of the player's max HP (Sentinel). */
function maxHpShare(pct: number): number {
  return playerRef && pct > 0 ? (playerRef.maxHp * pct) / 100 : 0;
}

/** Sentinel: lifesteal worth a share of the player's max HP. */
function lifestealBonusPct(): number {
  return maxHpShare(combatAbilities().lifestealFromMaxHpPct);
}

/** Bone Guard: weapon damage multiplier bought by ally kills this fight. */
function weaponDamageMult(): number {
  const stack = combatAbilities().allyKillWeaponDamage;
  return stack ? 1 + (allyKillStacks * stack.pctPerKill) / 100 : 1;
}

/** Warlock: every control the player applies lasts this much longer. */
function controlDurationMult(): number {
  const pct = combatAbilities().controlDurationPct;
  return pct > 0 ? 1 + pct / 100 : 1;
}

/**
 * Fate's Clock rank 3: a control rolls the player's spell crit chance on its
 * own, apart from whatever the applying ability rolled, and a crit control
 * lasts longer by the player's bonus crit damage.
 */
function controlCritMult(targetId: string): number {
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

/**
 * Burning Effigy: a direct fire or shadow spell leaves its target burning for
 * a share of the hit, and the window remembers the hit a death detonates.
 */
function noteTalentSpellHit(
  targetId: string,
  dealt: number,
  type: DamageType,
): void {
  const burn = combatAbilities().elementSpellBurn;
  if (!burn || dealt <= 0) return;
  if (type !== "fire" && type !== "shadow") return;
  const total = (dealt * burn.burnPct) / 100;
  if (total <= 0) return;
  sceneHooks?.applySpellBurn?.(targetId, total, burn.burnMs);
  burnWindows.set(targetId, {
    until: combatClockMs() + burn.burnMs,
    initial: dealt,
  });
}

/**
 * An enemy died, whoever dealt the killing blow: a death-scoped talent such as
 * Burning Effigy's blast pays here; kill-scoped talents use `noteTalentKill`.
 */
function noteTalentEnemyDied(now: number, targetId: string): void {
  noteCombatClock(now);
  detonateBurn(targetId);
}

/**
 * Burning Effigy: an enemy that dies while burning explodes for a share of the
 * hit that lit it. Each window pays once, and only while it is still running.
 */
function detonateBurn(targetId: string): void {
  const burn = combatAbilities().elementSpellBurn;
  const window = burnWindows.get(targetId);
  if (!burn || !window) return;
  burnWindows.delete(targetId);
  if (combatClockMs() >= window.until) return;
  const damage = (window.initial * burn.explodePct) / 100;
  if (damage <= 0) return;
  sceneHooks?.detonateBurn?.(targetId, damage, burn.radiusWu);
}

/** Armour talents add live this frame (the scene pushes it into the resolver). */
export function talentLiveArmour(): number {
  return liveArmour({
    maxHp: playerRef?.maxHp ?? 0,
    enemiesInRange: (rangeWu) => sceneHooks?.enemiesInRange?.(rangeWu) ?? 0,
  });
}

/** Arm Nine Lives once the player sits at 1 HP (a refused death lands there). */
function armNineLives(): void {
  const lives = combatAbilities().nineLives;
  const player = playerRef;
  if (!lives || nineLivesArmed || !player?.alive) return;
  if (player.hp > 1) return;
  nineLivesArmed = true;
  nineLivesCharges = lives.hits;
}

/**
 * Nine Lives: ignore this hit while charges remain. Every hit that would deal
 * damage spends one; a sub-1 tick is left to land instead of buying a free
 * pass (there is no size floor).
 */
function nineLivesAbsorb(dealt: number): boolean {
  if (nineLivesCharges <= 0) return false;
  if (!combatAbilities().nineLives || dealt < 1) return false;
  nineLivesCharges -= 1;
  return true;
}

/** A lethal hit Nine Lives has not armed on yet: survive it and arm. */
function nineLivesSave(): boolean {
  const lives = combatAbilities().nineLives;
  if (!lives || nineLivesArmed) return false;
  nineLivesArmed = true;
  nineLivesCharges = lives.hits;
  hudEvents.push({ kind: "saved" });
  return true;
}

/** Nine Lives' buffer for the HUD pips (null when the tree did not learn it). */
export function nineLivesState(): {
  armed: boolean;
  charges: number;
  max: number;
} | null {
  const lives = combatAbilities().nineLives;
  if (!lives) return null;
  return { armed: nineLivesArmed, charges: nineLivesCharges, max: lives.hits };
}

/**
 * Hold the Line's planted ring: the share (0…1) of its steps banked right now.
 * It fills over `stepMs` while still and gives the current step back over
 * `decayMs` while moving, so the ring drains at the rate the reduction does.
 * Null when the tree did not learn the talent.
 */
export function holdTheLineRing(): number | null {
  const line = combatAbilities().holdTheLine;
  if (!line) return null;
  const max = Math.max(1, line.maxSteps);
  let filled = holdSteps / max;
  if (movingSince >= 0) {
    const losing = Math.min(holdSteps, holdCarryMs / Math.max(1, line.decayMs));
    filled -= losing / max;
  } else if (holdSteps < line.maxSteps) {
    const into = Math.max(
      0,
      combatClockMs() - stillSince - holdSteps * line.stepMs,
    );
    filled += Math.min(1, into / Math.max(1, line.stepMs)) / max;
  }
  return Math.min(1, Math.max(0, filled));
}

/** The refusal that paid a ward: Rewind, Second Chance, or Fate's Favour. */
function wardSource(): TalentAbility | null {
  const abilities = combatAbilities();
  const rewind = abilities.rewind;
  if (rewind) return { kind: "rewind", ...rewind };
  const secondChance = abilities.refuseDeath;
  if (secondChance) return { kind: "refuseDeath", ...secondChance };
  const fate = abilities.fateRoll;
  return fate ? { kind: "fateRoll", ...fate } : null;
}

function armourBuffView(): TalentBuffView | null {
  const armour = combatAbilities().armourStacks;
  if (!armour) return null;
  const bonus = adaptiveArmourBonus();
  const stacks = armour.armourPerRank > 0 ? bonus / armour.armourPerRank : 0;
  const remaining = armourWindowRemainingMs();
  if (stacks <= 0 || remaining <= 0) return null;
  return {
    id: "armourStacks",
    label: "Adaptive Armor",
    icon: { sheet: "talent", name: "armadillo" },
    // Worded and numbered by the talent card's own helper: a rebalance cannot
    // leave the strip quoting the old numbers.
    detail: abilityLine({ kind: "armourStacks", ...armour }),
    stacks,
    stacksMax: armour.maxStacks,
    remainingMs: remaining,
    durationMs: armour.ms,
  };
}

function gritBuffView(): TalentBuffView | null {
  const grit = combatAbilities().gritStacks;
  if (!grit) return null;
  const stacks = gritStacks();
  const newest = hitTakenAt[hitTakenAt.length - 1];
  if (stacks <= 0 || newest === undefined) return null;
  return {
    id: "grit",
    label: "Grit",
    icon: { sheet: "spell", key: "spell_icon_rend" },
    detail: abilityLine({ kind: "gritStacks", ...grit }),
    stacks,
    stacksMax: grit.maxStacks,
    remainingMs: Math.max(0, grit.holdMs - (combatClockMs() - newest)),
    durationMs: grit.holdMs,
  };
}

function holdLineBuffView(): TalentBuffView | null {
  const line = combatAbilities().holdTheLine;
  if (!line || holdSteps <= 0) return null;
  return {
    id: "holdTheLine",
    label: "Hold the Line",
    icon: { sheet: "talent", name: "spears" },
    detail: abilityLine({ kind: "holdTheLine", ...line }),
    stacks: holdSteps,
    stacksMax: line.maxSteps,
  };
}

function staticChargeBuffView(): TalentBuffView | null {
  const still = combatAbilities().stillness;
  const ramp = stillnessRamp();
  if (!still || ramp <= 0) return null;
  return {
    id: "staticCharge",
    label: "Static Charge",
    icon: { sheet: "talent", name: "static" },
    // The percents are the ramp itself: 0 at rest, 100 at full charge.
    stacks: Math.round(ramp * 100),
    stacksMax: 100,
    detail: abilityLine({ kind: "stillness", ...still }),
  };
}

function rebukeBuffView(): TalentBuffView | null {
  const rebuke = combatAbilities().thunderousRebuke;
  if (!rebuke) return null;
  return {
    id: "thunderousRebuke",
    label: "Thunderous Rebuke",
    icon: { sheet: "spell", key: "spell_icon_chain_lightning" },
    detail: abilityLine({ kind: "thunderousRebuke", ...rebuke }),
    counter: { current: rebukeHits, max: rebuke.hits },
  };
}

function wardBuffView(): TalentBuffView | null {
  if (wardUntilMs <= combatClockMs()) return null;
  const source = wardSource();
  return {
    id: "ward",
    label: "Ward",
    icon: { sheet: "talent", name: "templar-shield", tint: 0xf2c96b },
    // A ward only exists because a refusal fired, so the source is there in
    // play; no source means no description rather than a stale sentence.
    detail: source ? abilityLine(source) : "",
    remainingMs: wardUntilMs - combatClockMs(),
  };
}

function meleeHasteBuffView(): TalentBuffView | null {
  const haste = combatAbilities().meleeHaste;
  if (!haste || combatClockMs() >= meleeHasteUntil) return null;
  return {
    id: "meleeHaste",
    label: "Second Cut",
    icon: { sheet: "talent", name: "windy-stripes" },
    detail: abilityLine({ kind: "meleeHasteOnHit", ...haste }),
    remainingMs: meleeHasteUntil - combatClockMs(),
    durationMs: haste.ms,
  };
}

function meleeKillBuffView(): TalentBuffView | null {
  const stack = combatAbilities().critDamageOnMeleeKill;
  if (!stack) return null;
  const stacks = meleeKillStacks();
  const newest = meleeKillAt[meleeKillAt.length - 1];
  if (stacks <= 0 || newest === undefined) return null;
  return {
    id: "critDamageOnMeleeKill",
    label: "Gambler's Edge",
    icon: { sheet: "talent", name: "bloody-sword" },
    detail: abilityLine({ kind: "critDamageOnMeleeKill", ...stack }),
    stacks,
    stacksMax: stack.maxStacks,
    remainingMs: Math.max(0, stack.ms - (combatClockMs() - newest)),
    durationMs: stack.ms,
  };
}

function coinBuffView(): TalentBuffView | null {
  const coin = combatAbilities().coin;
  const remainingMs = coinWindowRemainingMs();
  if (!coin || remainingMs <= 0) return null;
  const heads = coinIsHeads();
  return {
    id: "coin",
    label: heads ? "Coin: heads" : "Coin: tails",
    icon: { sheet: "talent", name: "coinflip", tint: 0xe8c46a },
    detail: abilityLine({ kind: "coinFlip", ...coin }),
    remainingMs,
    durationMs: heads ? coin.payoutMs : coin.penaltyMs,
  };
}

/**
 * Every buff the HUD strip shows right now, in a stable order: armour stacks,
 * Grit, the planted line, the rebuke counter, the refusal ward and the coin.
 * Only live buffs are returned — a lapsed window drops out instead of showing
 * a zero-second entry.
 */
export function talentBuffViews(): TalentBuffView[] {
  return [
    armourBuffView(),
    gritBuffView(),
    holdLineBuffView(),
    staticChargeBuffView(),
    rebukeBuffView(),
    wardBuffView(),
    meleeHasteBuffView(),
    meleeKillBuffView(),
    coinBuffView(),
  ].filter((view): view is TalentBuffView => view !== null);
}

/** Icons the HUD may need this night — baked during load, not on first hit. */
export function talentBuffWarmIcons(): TalentBuffIcon[] {
  const abilities = combatAbilities();
  const icons: TalentBuffIcon[] = [];
  if (abilities.armourStacks) {
    icons.push({ sheet: "talent", name: "armadillo" });
  }
  if (abilities.gritStacks) {
    icons.push({ sheet: "spell", key: "spell_icon_rend" });
  }
  if (abilities.holdTheLine) {
    icons.push({ sheet: "talent", name: "spears" });
  }
  if (abilities.thunderousRebuke) {
    icons.push({ sheet: "spell", key: "spell_icon_chain_lightning" });
  }
  if (abilities.stillness) {
    icons.push({ sheet: "talent", name: "static" });
  }
  if (abilities.rewind || abilities.refuseDeath || abilities.fateRoll) {
    icons.push({ sheet: "talent", name: "templar-shield", tint: 0xf2c96b });
  }
  if (abilities.coin) {
    icons.push({ sheet: "talent", name: "coinflip", tint: 0xe8c46a });
  }
  if (abilities.meleeHaste) {
    icons.push({ sheet: "talent", name: "windy-stripes" });
  }
  if (abilities.critDamageOnMeleeKill) {
    icons.push({ sheet: "talent", name: "bloody-sword" });
  }
  return icons;
}

/** A ramp's HUD title and icon, keyed by the stat it raises. */
function rampBuffLook(stat: StatModifier["stat"]): {
  label: string;
  icon: TalentBuffIcon;
} {
  switch (stat) {
    case "attackSpeedPct":
      return {
        label: "Haste",
        icon: { sheet: "talent", name: "windy-stripes" },
      };
    case "spellDamagePct":
      return {
        label: "Mastery",
        icon: { sheet: "talent", name: "magic-swirl" },
      };
    case "spellCooldownPct":
      return {
        label: "Quickening",
        icon: { sheet: "talent", name: "hourglass" },
      };
    case "damagePct":
      return {
        label: "Reprisal",
        icon: { sheet: "talent", name: "bloody-sword" },
      };
    default:
      return {
        label: "Ramp",
        icon: { sheet: "talent", name: "crossed-swords" },
      };
  }
}

/** One HUD row per live gear ramp: current stacks and the decay clock. */
function rampBuffView(ramp: LiveRamp, now: number): TalentBuffView | null {
  const remainingMs = ramp.decayMs - Math.max(0, now - ramp.lastAt);
  if (remainingMs <= 0 || ramp.stacks <= 0) return null;
  const look = rampBuffLook(ramp.modifier.stat);
  return {
    id: ramp.key,
    label: look.label,
    icon: look.icon,
    stacks: ramp.stacks,
    remainingMs,
    durationMs: ramp.decayMs,
    detail: rampLabel(ramp),
  };
}

/** Gear ramp stacks for the HUD strip, in the equipped ramp order. */
export function gearRampBuffViews(now: number): TalentBuffView[] {
  return liveRamps()
    .map((ramp) => rampBuffView(ramp, now))
    .filter((view): view is TalentBuffView => view !== null);
}

/**
 * One frame of Survivor upkeep: arm Nine Lives, fire any wind whose threshold
 * the player has reached, and pay out the heals and out-of-combat regeneration.
 * The scene calls it after reporting movement, so `nowMs` is current.
 */
export function talentNightTick(now: number): void {
  const deltaMs =
    lastTickAt > 0 ? Math.min(250, Math.max(0, now - lastTickAt)) : 0;
  lastTickAt = now;
  armNineLives();
  const player = playerRef;
  if (!player?.alive) return;
  maybeFireLowHpCasts();
  maybeFireLowHpNova();
  const hpPct = playerHpPct();
  if (hpPct !== null) {
    for (const wind of triggerWinds(now, player, hpPct)) {
      hudEvents.push({
        kind: "wind",
        label: windName(wind.hpPct),
        healPct: wind.healPct,
      });
    }
  }
  tickWindHeals(now, deltaMs, player);
  tickOutOfCombatRegen(now, deltaMs, player, lastHitAt);
}

/**
 * Last Ember: once a night, below its health threshold, the spell casts itself
 * a few times in a row for free. The scene owns the spacing.
 */
function maybeFireLowHpCasts(): void {
  const burst = combatAbilities().lowHpFreeCasts;
  if (!burst || lowHpCastsFired) return;
  const hpPct = playerHpPct();
  if (hpPct === null || hpPct > burst.hpPct) return;
  lowHpCastsFired = true;
  sceneHooks?.castFreeSpellBurst?.(
    burst.spellId,
    burst.casts,
    burst.intervalMs,
  );
}

/**
 * Borrowed Time: the first time health reaches its threshold, a free cast goes
 * off at a multiple radius. Once a night, and no cooldown is touched.
 */
function maybeFireLowHpNova(): void {
  const nova = combatAbilities().lowHpNova;
  if (!nova || lowHpNovaFired) return;
  const hpPct = playerHpPct();
  if (hpPct === null || hpPct > nova.hpPct) return;
  // A refused cast (mid-channel, between actions) is not spent, so the nova
  // goes off at the first opening instead of vanishing.
  if (sceneHooks?.castFreeSpell?.(nova.spellId, nova.radiusMult) === false) {
    return;
  }
  lowHpNovaFired = true;
}

/** Scene hook: Shadowform is up this frame (Deathless's bonuses need it). */
export function noteTalentShadowform(active: boolean): void {
  shadowformUp = active;
}

/** Keep a few seconds of HP so Rewind has something to restore. */
function sampleHp(now: number): void {
  const player = playerRef;
  if (!player) return;
  const last = hpHistory[hpHistory.length - 1];
  if (last && now - last.at < HP_SAMPLE_MS) return;
  hpHistory.push({ at: now, hp: player.hp });
  const keepMs = (combatAbilities().rewind?.windowMs ?? 0) + 1000;
  while (hpHistory.length > 1 && now - hpHistory[0]!.at > keepMs) {
    hpHistory.shift();
  }
}

/** Newest HP sample at or before `at` (the oldest sample when none is that old). */
function hpAt(at: number): number | null {
  let found: number | null = null;
  for (const sample of hpHistory) {
    if (sample.at > at) break;
    found = sample.hp;
  }
  return found ?? hpHistory[0]?.hp ?? null;
}

export function resetTalentCombat(): void {
  stackTimes = [];
  heavyLanded = false;
  riposteArmedUntil = 0;
  riposteCooldownUntil = 0;
  nonCritStacks = 0;
  stillSince = 0;
  movingSince = -1;
  noteCombatClock(0);
  shadowformUp = false;
  refusalUsed = false;
  castPhase = null;
  holdSteps = 0;
  holdAt = 0;
  holdCarryMs = 0;
  hitTakenAt.length = 0;
  resetArmourState();
  wardUntilMs = 0;
  resetWindHeals();
  lastHitAt = null;
  lastTickAt = 0;
  rebukeHits = 0;
  nineLivesArmed = false;
  nineLivesCharges = 0;
  meleeKillAt.length = 0;
  meleeHasteUntil = 0;
  meleeCritSpeedUntil = 0;
  spellCritSpeedUntil = 0;
  lowHpNovaFired = false;
  allyKillStacks = 0;
  burnWindows.clear();
  nightKills = 0;
  lowHpCastsFired = false;
  hudEvents.length = 0;
  resetCoinState();
  critHits = 0;
  critCount = 0;
  hpHistory.length = 0;
}

function pruneStacks(now: number): void {
  const wide = combatAbilities().wideArc;
  if (!wide) {
    stackTimes = [];
    return;
  }
  stackTimes = stackTimes.filter((at) => now - at < wide.ms);
}

/** Wide-arc stacks alive at `now` (prunes expired ones). */
export function wideArcStacks(now: number): number {
  pruneStacks(now);
  return stackTimes.length;
}

/**
 * Multiplier on one melee hit: the wide-arc stacks already banked, times a
 * heavy-blow roll. Call once per enemy hit.
 */
export function meleeHitMultiplier(
  now: number,
  rng: () => number = gameplayRandom,
): number {
  const abilities = combatAbilities();
  const wide = abilities.wideArc;
  let mult =
    1 + ((wide ? wideArcStacks(now) : 0) * (wide?.pctPerStack ?? 0)) / 100;
  const heavy = abilities.heavyBlow;
  heavyLanded = Boolean(heavy && rng() * 100 < heavy.chancePct);
  if (heavy && heavyLanded) mult *= heavy.multiplier;
  return mult;
}

/**
 * Knockback multiplier for the current hit: Crushing Blow doubles the push of
 * a heavy blow (100% extra), and is 1 for every other hit.
 */
export function crushingBlowKnockbackMul(): number {
  const crushing = combatAbilities().crushingBlow;
  if (!crushing || !heavyLanded) return 1;
  return 1 + crushing.knockbackPct / 100;
}

/** An enemy hit the player: open the riposte window unless still cooling. */
export function notePlayerHit(now: number): void {
  const riposte = combatAbilities().riposte;
  if (!riposte || now < riposteCooldownUntil) return;
  riposteArmedUntil = now + riposte.windowMs;
  riposteCooldownUntil = now + riposte.cooldownMs;
}

/**
 * A melee hit landed: bank a wide-arc stack and, if a riposte window is open,
 * spend it. Returns the stun and invulnerability the answer grants.
 */
export function noteMeleeHit(now: number): {
  riposteStunMs: number;
  wardMs: number;
} {
  const abilities = combatAbilities();
  // Second Cut: a melee hit opens a short attack and move speed window.
  const haste = abilities.meleeHaste;
  if (haste) meleeHasteUntil = now + haste.ms;
  const wide = abilities.wideArc;
  if (wide) {
    pruneStacks(now);
    stackTimes.push(now);
    if (stackTimes.length > wide.maxStacks) stackTimes.shift();
  }
  const riposte = abilities.riposte;
  if (!riposte || now > riposteArmedUntil) {
    return { riposteStunMs: 0, wardMs: 0 };
  }
  riposteArmedUntil = 0;
  return {
    riposteStunMs: riposte.stunMs,
    wardMs: abilities.riposteWardMs,
  };
}

/**
 * An enemy died: Bloodthirsty adds current and max HP to the player for the
 * rest of the fight (the scene hands back a fresh player every night). Momentum
 * stacks are the shared stack runtime's job, fed from the same kill.
 */
export function noteTalentKill(now: number, hit?: DamageHit): void {
  const abilities = combatAbilities();
  noteCombatClock(now);
  // Reckless Spellweaving: every kill of the night adds spell crit damage.
  if (abilities.spellCritDamagePerKillPct > 0) nightKills += 1;
  // Gambler's Edge: a melee kill banks a crit damage stack, capped and timed.
  const stack = abilities.critDamageOnMeleeKill;
  if (stack && hit !== undefined && isMeleeWeaponHit(hit)) {
    meleeKillAt.push(now);
    while (meleeKillAt.length > stack.maxStacks) meleeKillAt.shift();
  }
  // Every death banks toward Gravecall's revive; an ally's killing blow adds
  // one more from `noteAllyKillingBlow`.
  if (abilities.zombieRevive) bankReviveKill(1);
  // Bone Guard: an ally's kill banks weapon damage for the fight, and the
  // player's own melee killing blow heals the allies.
  if (abilities.allyKillWeaponDamage && hit?.origin === "ally") {
    allyKillStacks += 1;
  }
  const allyHeal = abilities.meleeKillHealAlliesPct;
  if (allyHeal > 0 && hit !== undefined && isMeleeWeaponHit(hit)) {
    sceneHooks?.healAllies?.(allyHeal);
  }
  const thirst = abilities.bloodthirst;
  const player = playerRef;
  if (!thirst || !player?.alive) return;
  player.maxHp += thirst.hpPerKill;
  player.hp = Math.min(player.maxHp, player.hp + thirst.hpPerKill);
  player.onHealed?.(thirst.hpPerKill);
}

/**
 * Static Charge's ramp, 0…1: how far it has built since the player last moved.
 * 0 when the talent is not learned, which is also what the aura and the HUD
 * tile show as "off".
 */
export function stillnessRamp(): number {
  const still = combatAbilities().stillness;
  if (!still || stillSince <= 0 || still.rampMs <= 0) return 0;
  return Math.min(
    1,
    Math.max(0, (combatClockMs() - stillSince) / still.rampMs),
  );
}

/**
 * A spell landed. At a full Static Charge that is the moment the charge pays
 * off, so the HUD plays its burst. The ramp is not spent: the talent is a
 * standing bonus, so the aura and the tile keep their value after the cast.
 */
export function noteTalentSpellCast(): void {
  if (stillnessRamp() < 1) return;
  hudEvents.push({ kind: "staticSurge" });
}

/**
 * Spell damage from talents: the stillness ramp, plus Deathless's spell and
 * shadow bonuses, which apply only while Shadowform is up.
 */
function spellDamageMult(def?: {
  damageType?: DamageType | undefined;
}): number {
  const abilities = combatAbilities();
  let mult = 1;
  const still = abilities.stillness;
  if (still) mult *= 1 + (stillnessRamp() * still.maxSpellDamagePct) / 100;
  const deathless = abilities.deathlessShadowform;
  if (deathless && shadowformUp) {
    mult *= 1 + deathless.spellDamagePct / 100;
    if (def?.damageType === "shadow") {
      mult *= 1 + deathless.shadowDamagePct / 100;
    }
  }
  return mult;
}

function stillnessLightningKnockbackPct(): number {
  const still = combatAbilities().stillness;
  return still ? stillnessRamp() * still.lightningKnockbackPct : 0;
}

function controlOf(enemyId: string): TalentControlStatus | null {
  return sceneHooks ? sceneHooks.controlStatus(enemyId) : null;
}

function isControlled(enemyId: string): boolean {
  const s = controlOf(enemyId);
  return s !== null && (s.rooted || s.stunned || s.slowed);
}

function isHardControlled(enemyId: string): boolean {
  const s = controlOf(enemyId);
  return s !== null && (s.rooted || s.stunned);
}

/** Combat crit chance from talent state alone (Combustion stacks). */
function stackedCritChancePct(): number {
  const comb = combatAbilities().combustion;
  return comb ? nonCritStacks * comb.critChancePct : 0;
}

/** Live melee-kill crit stacks, dropping every stack past its window. */
function meleeKillStacks(): number {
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

/** Combat crit damage from talent state alone (Combustion, All In, kills). */
function stackedCritDamagePct(): number {
  const abilities = combatAbilities();
  const comb = abilities.combustion;
  let bonus = comb ? nonCritStacks * comb.critDamagePct : 0;
  const killStack = abilities.critDamageOnMeleeKill;
  if (killStack) bonus += meleeKillStacks() * killStack.pctPerStack;
  // All In: nothing at half health, the full cap on the last hit point.
  const allIn = abilities.critDamageAtLowHp;
  const player = playerRef;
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

function critChanceBonus(targetId: string, hit?: DamageHit): number {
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

function critDamageBonus(cause?: DamageCause): number {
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

/** Sharp Edge: flat weapon damage from the player's crit chance. */
function weaponFlatDamage(critChancePct: number): number {
  const sharp = combatAbilities().critWeaponDamage;
  if (!sharp || sharp.perCritPct <= 0) return 0;
  return (
    Math.floor(Math.max(0, critChancePct) / sharp.perCritPct) * sharp.damage
  );
}

/** Fate's Favour: a crit on the defence halves the hit taken. */
function incomingHitDamage(amount: number, critChancePct: number): number {
  const fate = combatAbilities().fateRoll;
  if (!fate || gameplayRandom() * 100 >= critChancePct) return amount;
  return amount / 2;
}

/** Snake Eyes: an enemy crit rolls your crit chance; a crit takes no damage. */
function negatePlayerHit(
  critChancePct: number,
  incomingCrit: boolean,
): boolean {
  if (!combatAbilities().snakeEyes || !incomingCrit) return false;
  return gameplayRandom() * 100 < critChancePct;
}

/** Oddsmaker: the extra damage of a double crit (0 = no double-crit node). */
function doubleCritBonusPct(): number {
  return combatAbilities().doubleCrit?.bonusPct ?? 0;
}

/** A burn or ground-zone tick, not the spell hit that applied it. */
function isDamageOverTime(delivery?: DamageDelivery): boolean {
  return delivery === "dot" || delivery === "lingerTick";
}

function noteCrit(
  targetId: string,
  cause?: DamageCause,
  critChancePct = 0,
  critDamagePct = 0,
  dealt = 0,
  delivery?: DamageDelivery,
): void {
  const abilities = combatAbilities();
  if (abilities.combustion) nonCritStacks = 0;
  if (abilities.powderKeg) sceneHooks?.spawnKeg(targetId);
  const burn = abilities.spellCritBurn;
  // Ignite rides spell crits only, never weapon, proc, talent or reflect crits.
  if (burn && cause === "spell") sceneHooks?.applyBurn(targetId, burn.dps);
  // Gambler's Edge: a melee weapon crit leaves a bleed worth a share of it.
  const bleed = abilities.meleeCritBleed;
  if (bleed && cause === "weapon" && delivery === "melee" && dealt > 0) {
    sceneHooks?.applyBleed(targetId, (dealt * bleed.pct) / 100, bleed.ms);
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

function noteNonCrit(targetId: string, hit: DamageHit): void {
  if (combatAbilities().combustion) nonCritStacks += 1;
  const wild = combatAbilities().wildcard;
  if (!wild || wild.chancePct <= 0) return;
  if (gameplayRandom() * 100 >= wild.chancePct) return;
  const basis = coinCritBasisFromHit(targetId, hit);
  flipWagerCoin(basis.chancePct, basis.critDamagePct);
}

/** A melee swing with the equipped weapon (never a shot, spell or proc). */
function isMeleeWeaponHit(hit: DamageHit): boolean {
  return (
    hit.origin === "player" &&
    hit.cause === "weapon" &&
    hit.delivery === "melee"
  );
}

/** Whether the enemy is inside melee reach plus `extraWu` (false with no scene). */
function isInMeleeRange(targetId: string, extraWu: number): boolean {
  return sceneHooks ? sceneHooks.inMeleeRange(targetId, extraWu) : false;
}

/**
 * Every damage multiplier a learned talent adds to one landed hit: the shared
 * control bonus, the melee-only control and fire-DoT bonuses, the spell bonus
 * inside melee reach, then the coin and Last Stand.
 */
function talentDamageMult(targetId: string, hit?: DamageHit): number {
  const abilities = combatAbilities();
  const controlled = isControlled(targetId);
  let pct = controlled ? abilities.damageVsControlPct : 0;
  if (hit !== undefined && isMeleeWeaponHit(hit)) {
    if (controlled) pct += abilities.meleeDamageVsControlPct;
    if (
      abilities.meleeDamageVsBurningPct > 0 &&
      (sceneHooks?.isBurning(targetId) ?? false)
    ) {
      pct += abilities.meleeDamageVsBurningPct;
    }
  }
  if (
    hit !== undefined &&
    hit.cause === "spell" &&
    abilities.spellDamageInMeleeRangePct > 0 &&
    isInMeleeRange(targetId, 0)
  ) {
    pct += abilities.spellDamageInMeleeRangePct;
  }
  return (
    (pct > 0 ? 1 + pct / 100 : 1) *
    coinWindowDamageMult(coinBasis()) *
    corneredDamageMult()
  );
}

/** Fury of Flames: melee hits carry extra damage worth the spell power bonus. */
function meleeElementalRiderPct(): number {
  return combatAbilities().meleeElementalRider
    ? Math.max(0, gearSpellPowerPct())
    : 0;
}

/** Fury of Flames: spells on a close target carry a slashing rider. */
function spellPhysicalRiderPct(targetId: string): number {
  const rider = combatAbilities().spellPhysicalRider;
  if (!rider || !isInMeleeRange(targetId, rider.rangeWu)) return 0;
  return Math.max(0, gearPhysicalDamagePct());
}

/** Last Stand: more damage while cornered. */
function corneredDamageMult(): number {
  const cornered = combatAbilities().cornered;
  const hpPct = playerHpPct();
  if (!cornered || hpPct === null || hpPct > cornered.hpPct) return 1;
  return 1 + cornered.damagePct / 100;
}

/**
 * The night's one refusal. Rewind supersedes Second Chance: a build that has
 * both refuses through Rewind's payload, and Second Chance's guard adds
 * nothing on top of it.
 */
function activeRefusal(): { hpFloor: number; wardMs: number } | null {
  const abilities = combatAbilities();
  const rewind = abilities.rewind;
  if (rewind) return { hpFloor: 1, wardMs: rewind.wardMs };
  return abilities.refuseDeath;
}

/**
 * HP floor a lethal hit is refused at, or null when no charge is left.
 * Fate's Favour has to roll a crit first; the unconditional refusals
 * (Second Chance, Rewind) do not.
 */
function refuseLethal(critChancePct: number): number | null {
  if (refusalUsed) return null;
  const fate = combatAbilities().fateRoll;
  if (fate && gameplayRandom() * 100 < critChancePct) {
    refusalUsed = true;
    return 1;
  }
  const refusal = activeRefusal();
  if (!refusal) return null;
  refusalUsed = true;
  return Math.max(1, refusal.hpFloor);
}

/** Payload of a refused death: the ward, then Rewind's health restore. */
function deathRefused(): void {
  const abilities = combatAbilities();
  const wardMs = Math.max(
    activeRefusal()?.wardMs ?? 0,
    abilities.fateRoll?.wardMs ?? 0,
  );
  if (wardMs > 0) wardUntilMs = combatClockMs() + wardMs;
  const rewind = abilities.rewind;
  const player = playerRef;
  if (!rewind || !player) return;
  const snapshot = hpAt(combatClockMs() - rewind.windowMs);
  if (snapshot === null) return;
  player.hp = Math.max(player.hp, Math.min(player.maxHp, snapshot));
}

function playerWarding(): boolean {
  return wardUntilMs > 0 && combatClockMs() < wardUntilMs;
}

/**
 * Every multiplier that lands on damage taken after armour and flat reduction
 * (Grave Pact, Still Hour's channel guard, Due Time's cast guard).
 */
function damageTakenMult(): number {
  const abilities = combatAbilities();
  let mult = gravePactDamageTakenMult();
  if (castPhase === "channeling" && abilities.channelGuard) {
    mult *= abilities.channelGuard.damageTakenMult;
  }
  // Due Time covers the cast windup (`castMs`) only; the channel belongs to
  // Still Hour.
  if (castPhase === "windup" && abilities.castGuard) {
    mult *= Math.max(0, 1 - abilities.castGuard.pct / 100);
  }
  return mult;
}

function flatReductionMult(): number {
  const field = combatAbilities().stillField;
  if (!field || stillSince <= 0) return 1;
  return combatClockMs() - stillSince >= field.stillMs ? field.multiplier : 1;
}

/** Move speed multiplier from Sands of Time: ramps while the player moves. */
export function movingSpeedMult(): number {
  const speed = combatAbilities().movingSpeed;
  if (!speed || movingSince < 0 || speed.rampMs <= 0) return 1;
  const ramp = Math.min(
    1,
    Math.max(0, (combatClockMs() - movingSince) / speed.rampMs),
  );
  const pct = speed.minPct + (speed.maxPct - speed.minPct) * ramp;
  return 1 + pct / 100;
}

function slowStrength(): number {
  const abilities = combatAbilities();
  return abilities.slowStrength ? 1 + abilities.slowStrength.pct / 100 : 1;
}

/** Radius multiplier for every area the player casts, and Echo Step's trail. */
export function aoeRadiusMult(): number {
  const abilities = combatAbilities();
  return abilities.slowStrength
    ? 1 + abilities.slowStrength.aoeRadiusPct / 100
    : 1;
}

/** Time Well: a stun may last twice as long. */
function stunAfterRoll(ms: number): number {
  const dbl = combatAbilities().stunDouble;
  if (!dbl || dbl.chancePct <= 0) return ms;
  return gameplayRandom() * 100 < dbl.chancePct ? ms * dbl.multiplier : ms;
}

/** De-sync: a hit taken deals no damage. */
function dodgePlayerHit(): boolean {
  const dodge = combatAbilities().dodge;
  return Boolean(
    dodge && dodge.chancePct > 0 && gameplayRandom() * 100 < dodge.chancePct,
  );
}

function reflectIgnoredHit(amount: number, attackerId?: string): void {
  const reflect = combatAbilities().reflectIgnoredHit;
  if (!reflect || !attackerId) return;
  sceneHooks?.reflectHit(attackerId, amount, reflect.stunMs);
}

function lineStunOnHit(targetId: string): void {
  const line = combatAbilities().lineStun;
  if (!line || gameplayRandom() * 100 >= line.chancePct) return;
  sceneHooks?.stunLine(targetId, line.stunMs, line.widthWu, line.lengthWu);
}

/** Loaded Dice: the share of failed crit rolls that are taken again. */
function critRerollPct(): number {
  return combatAbilities().critReroll?.chancePct ?? 0;
}

/**
 * Crit chance and crit damage the coin is priced on right now: the crit that
 * opened the window with its own bonuses (Lucky 7, The Twenty-First), or the
 * player's current stats when those have moved since (All In at low health,
 * Combustion stacks, a gear swap) — whichever is higher. The window is read
 * live, so a change re-prices it without waiting for another flip.
 */
function coinBasis(): CoinCritBasis {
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

const NO_MELEE_HASTE = { attackSpeedPct: 0, moveSpeedPct: 0 };

/**
 * Second Cut: attack and move speed for a moment after a melee hit. Read per
 * frame by the defense scene; zeros once the window lapses or is not learned.
 */
export function meleeHastePct(): {
  attackSpeedPct: number;
  moveSpeedPct: number;
} {
  const haste = combatAbilities().meleeHaste;
  if (!haste || combatClockMs() >= meleeHasteUntil) return NO_MELEE_HASTE;
  return {
    attackSpeedPct: haste.attackSpeedPct,
    moveSpeedPct: haste.moveSpeedPct,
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
  sceneHooks?.coinFlip(flip.heads, flip.jackpotGold);
  if (flip.freeSpellId) sceneHooks?.castFreeSpell?.(flip.freeSpellId);
}

/** "Sweeping Strikes" chance for this build (0 = off). */
export function sweepingStrikeChance(): number {
  return combatAbilities().sweeping?.chancePct ?? 0;
}

/**
 * Lifesteal multiplier from "Hang On": flat at full health, rising to
 * `maxMultiplier` on the last hit point.
 */
export function lifestealMultiplier(hp: number, maxHp: number): number {
  const hang = combatAbilities().hangOn;
  if (!hang || maxHp <= 0) return 1;
  const missing = Math.min(1, Math.max(0, 1 - hp / maxHp));
  return 1 + missing * (hang.maxMultiplier - 1);
}
