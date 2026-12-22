import { gameplayRandom } from "../../core/rng";
import { playerTuning } from "../../config/player";
import type { EnemyCritStats } from "../../core/enemyTuning";
import {
  noteTalentCrit,
  noteTalentDeathRefused,
  noteTalentPlayerHitTaken,
  noteTalentHitIgnored,
  noteTalentNonCrit,
  noteTalentSpellHit,
  talentBrittleDamageTakenMult,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
  talentCritRerollPct,
  talentDamageDealtMult,
  talentDodgePlayerHit,
  talentDoubleCritBonusPct,
  talentIgnoreEnemyCrit,
  talentIncomingHitDamage,
  talentMeleeDamageMult,
  talentWeaponDamageMult,
  talentNegatePlayerHit,
  talentNineLivesAbsorb,
  talentNineLivesSave,
  talentPlayerWarding,
  talentRefuseLethal,
  talentWeaponFlatDamage,
  talentFrostShadowRiderPct,
  talentMeleeElementalRiderPct,
  talentSpellPhysicalRiderPct,
} from "./talentHooks";
import { applyLifeStealFromHit } from "./lifeSteal";
import { applySpellVampFromHit } from "./spellVamp";
import { notePlayerDamagedEnemy } from "./allyAggro";
import { noteSpellDirectHitProcs } from "./talentHooks";
import {
  damageClass,
  type DamageCause,
  type DamageDelivery,
  type DamageOrigin,
  type DamageType,
} from "./damageTypes";

export type {
  DamageCause,
  DamageDelivery,
  DamageOrigin,
  DamageType,
} from "./damageTypes";

/** One damage instance: what it is made of, what made it, its shape and owner. */
export type DamageHit = {
  amount: number;
  type: DamageType;
  cause: DamageCause;
  delivery: DamageDelivery;
  origin: DamageOrigin;
  /** Spell/talent/structure id for FX and logs; never a rule input. */
  sourceId?: string;
  /** Enemy to retaliate against (melee swings only). */
  attackerId?: string;
  /**
   * Spawning enemy instance, for the real-fight harness's per-enemy tally.
   * Telemetry only: no rule reads it, and it is set on ranged hits too, which
   * `attackerId` deliberately is not (that one licenses thorns retaliation).
   */
  sourceEnemyId?: string;
  /** The attacking kit's crit stats; player-dealt hits never crit here. */
  attackerCrit?: EnemyCritStats;
  /** The hit already rolled its crit (allies roll their own swing crit). */
  crit?: true;
  /**
   * This hit was spawned by a conversion / gain row. It is already scaled and
   * typed, so it skips the gear modifier, talents, the crit roll, the split
   * hooks and the on-type riders: a split is one step deep, never a chain.
   */
  gain?: true;
};

type HitOptions = { sourceId?: string | undefined };
type AllyHitOptions = HitOptions & { crit?: boolean | undefined };
type EnemyHitOptions = HitOptions & {
  attackerId?: string | undefined;
  attackerCrit?: EnemyCritStats | undefined;
  sourceEnemyId?: string | undefined;
};

function makeHit(
  amount: number,
  type: DamageType,
  cause: DamageCause,
  delivery: DamageDelivery,
  origin: DamageOrigin,
  opts: EnemyHitOptions = {},
): DamageHit {
  const hit: DamageHit = { amount, type, cause, delivery, origin };
  if (opts.sourceId !== undefined) hit.sourceId = opts.sourceId;
  if (opts.attackerId !== undefined) hit.attackerId = opts.attackerId;
  if (opts.attackerCrit !== undefined) hit.attackerCrit = opts.attackerCrit;
  if (opts.sourceEnemyId !== undefined) hit.sourceEnemyId = opts.sourceEnemyId;
  return hit;
}

export function playerWeaponHit(
  amount: number,
  type: DamageType,
  delivery: "melee" | "projectile",
  opts: HitOptions = {},
): DamageHit {
  return makeHit(amount, type, "weapon", delivery, "player", opts);
}

export function playerSpellHit(
  amount: number,
  type: DamageType,
  delivery: DamageDelivery,
  opts: HitOptions = {},
): DamageHit {
  return makeHit(amount, type, "spell", delivery, "player", opts);
}

export function playerProcHit(
  amount: number,
  type: DamageType,
  delivery: DamageDelivery,
  opts: HitOptions = {},
): DamageHit {
  return makeHit(amount, type, "proc", delivery, "player", opts);
}

export function playerTalentHit(
  amount: number,
  type: DamageType,
  delivery: DamageDelivery,
  opts: HitOptions = {},
): DamageHit {
  return makeHit(amount, type, "talent", delivery, "player", opts);
}

export function playerReflectHit(
  amount: number,
  type: DamageType,
  opts: HitOptions = {},
): DamageHit {
  return makeHit(amount, type, "reflect", "instant", "player", opts);
}

export function playerThornsHit(
  amount: number,
  type: DamageType,
  opts: HitOptions = {},
): DamageHit {
  return makeHit(amount, type, "thorns", "instant", "player", opts);
}

export function allyWeaponHit(
  amount: number,
  type: DamageType,
  delivery: DamageDelivery,
  opts: AllyHitOptions = {},
): DamageHit {
  const hit = makeHit(amount, type, "weapon", delivery, "ally", opts);
  if (opts.crit === true) hit.crit = true;
  return hit;
}

export function enemyHit(
  amount: number,
  type: DamageType,
  cause: DamageCause,
  delivery: DamageDelivery,
  opts: EnemyHitOptions = {},
): DamageHit {
  return makeHit(amount, type, cause, delivery, "enemy", opts);
}

export function structureHit(
  amount: number,
  type: DamageType,
  delivery: DamageDelivery,
  opts: HitOptions = {},
): DamageHit {
  return makeHit(amount, type, "structure", delivery, "structure", opts);
}

export function worldHit(
  amount: number,
  type: DamageType,
  delivery: DamageDelivery,
  opts: HitOptions = {},
): DamageHit {
  return makeHit(amount, type, "hazard", delivery, "world", opts);
}

export type Damageable = {
  id: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  team: "player" | "enemy" | "ally";
  /**
   * Share of every incoming hit this body takes (1 = full damage). A risen
   * ally's armour writes it, and an enemy's curse raises it above 1, so the
   * damage path reads it for both teams' targets.
   */
  damageTakenMult?: number;
  /** Risen allies only: flat damage removed after armour. */
  flatDamageTaken?: number;
  /** The hit that landed the killing blow, for attribution by origin. */
  onDeath?: (hit: DamageHit) => void;
  onDamaged?: (
    /** What the hit dealt, after mitigation and any crit. */
    amount: number,
    /** The hit that landed; read its type, cause and origin here. */
    hit: DamageHit,
    /** The hit crit; only passed as `true`, so non-crits keep 2 args. */
    crit?: boolean,
  ) => void;
  onHealed?: (amount: number) => void;
  /**
   * A hit was ignored by gear (aegis) instead of costing HP. The scene plays
   * the block cue and floater from here, since no damage number is drawn.
   */
  onBlocked?: (damageType: DamageType) => void;
};

/**
 * Scales a hit the player deals (gear `execute` / `wallbond`). It returns the
 * damage to deal; the hit carries the amount to start from.
 */
export type DamageDealtModifier = (
  target: Damageable,
  hit: DamageHit,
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

/**
 * One hit the player's gear splits off its physical damage. `convert` slices
 * are **moved** (taken out of the physical hit), `gain` hits are **copied**
 * (the physical hit keeps every point). Amounts are already scaled by the
 * element's own bonus, so `applyDamage` only has to land them.
 */
export type DamageSplitPlan = {
  converts: Array<{ type: DamageType; pct: number }>;
  gains: Array<{ type: DamageType; amount: number }>;
};

/**
 * Reads the equipped conversion / gain rows for one physical hit. Only called
 * for player hits that deal physical damage and were not spawned by a split.
 */
export type DamageSplitResolver = (
  target: Damageable,
  hit: DamageHit,
  physicalAmount: number,
) => DamageSplitPlan | null;

let damageDealtModifier: DamageDealtModifier | null = null;
let playerHitResolver: PlayerHitResolver | null = null;
let damageSplitResolver: DamageSplitResolver | null = null;

/**
 * Everything the player deals to an enemy can crit: swings, shots, spells and
 * the ticks, procs or talents they apply. Thorns, structures, hazards and
 * untagged damage deal the plain amount, and the player is never crit.
 */
function hitCansCrit(hit: DamageHit): boolean {
  return (
    hit.origin === "player" &&
    hit.cause !== "thorns" &&
    hit.cause !== "structure" &&
    hit.cause !== "hazard"
  );
}

/** Roll the attacking kit's crit chance on a hit against the player. */
function rollEnemyCrit(
  target: Damageable,
  attackerCrit?: EnemyCritStats,
): boolean {
  if (target.team !== "player") return false;
  if (!attackerCrit || attackerCrit.critChancePct <= 0) return false;
  if (gameplayRandom() * 100 >= attackerCrit.critChancePct) return false;
  // Stubborn turns a landed crit back into a plain hit.
  return !talentIgnoreEnemyCrit();
}

/** A landed enemy crit scales the hit by that kit's `critDamagePct`. */
function enemyCritDamage(dealt: number, crit: EnemyCritStats): number {
  return dealt * (1 + crit.critDamagePct / 100);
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
function rollCrit(target: Damageable, hit: DamageHit): CritRoll {
  if (target.team !== "enemy" || !hitCansCrit(hit)) return NO_CRIT;
  const chancePct =
    playerTuning().critChancePct + talentCritChanceBonusPct(target.id, hit);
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

/**
 * Night-report hooks for hits on the hero, installed by the defense scene.
 * Null outside a run (sims and tests have no report to fill).
 */
export type PlayerHitGuardSink = {
  /** A talent made the hit miss the hero outright. */
  dodged: () => void;
  /** A hit reached the hero: HP before and after its gear / talent mitigation. */
  mitigated: (incoming: number, landed: number) => void;
};

let playerHitGuardSink: PlayerHitGuardSink | null = null;

/** Install / clear the night-report hooks for hits on the hero. */
export function setPlayerHitGuardSink(next: PlayerHitGuardSink | null): void {
  playerHitGuardSink = next;
}

/** Install / clear the hit-on-player resolver (gear runtime sets it). */
export function setPlayerHitResolver(next: PlayerHitResolver | null): void {
  playerHitResolver = next;
}

/** Install / clear the conversion / gain resolver (gear runtime sets it). */
export function setDamageSplitResolver(next: DamageSplitResolver | null): void {
  damageSplitResolver = next;
}

/**
 * Player-hit guards: an ignored hit (De-sync), a refused death's ward, and a
 * lethal hit the talents refuse. True when the hit was already accounted for.
 */
function guardPlayerHit(
  target: Damageable,
  dealt: number,
  hit: DamageHit,
  critChancePct: number,
  incomingCrit: boolean,
): boolean {
  if (talentDodgePlayerHit()) {
    // De-sync: the hit never lands. Stolen Frame returns it to its attacker.
    playerHitGuardSink?.dodged();
    noteTalentHitIgnored(dealt, hit.attackerId);
    return true;
  }
  if (talentPlayerWarding()) return true;
  // Nine Lives: an armed charge ignores the hit outright.
  if (talentNineLivesAbsorb(dealt)) return true;
  // Snake Eyes: an enemy crit is rolled against the player's own crit chance.
  if (talentNegatePlayerHit(critChancePct, incomingCrit)) return true;
  if (dealt < target.hp) return false;
  const floor = talentRefuseLethal(critChancePct);
  if (floor === null) {
    // Nine Lives: the first lethal hit is survived at 1 HP and arms the rest.
    if (!talentNineLivesSave()) return false;
    const applied = Math.max(0, target.hp - 1);
    target.hp = 1;
    target.onDamaged?.(applied, hit);
    return true;
  }
  const applied = Math.max(0, target.hp - floor);
  target.hp = Math.max(floor, target.hp - applied);
  target.onDamaged?.(applied, hit);
  noteTalentDeathRefused();
  return true;
}

/**
 * Player-dealt damage after talent multipliers (the Wager coin rides here).
 * The coin's tails cut never turns a hit that would land into nothing: a hit
 * the cut would zero deals 1 instead.
 */
function talentScaledDamage(
  target: Damageable,
  hit: DamageHit,
  dealt: number,
): number {
  if (target.team !== "enemy") return dealt;
  const scaled = dealt * talentDamageDealtMult(target.id, hit);
  return dealt > 0 && scaled < 1 ? 1 : scaled;
}

/** Undying Will: extra melee damage the player deals, never shots or spells. */
function meleeDamageScaled(
  target: Damageable,
  hit: DamageHit,
  dealt: number,
): number {
  if (
    target.team !== "enemy" ||
    hit.origin !== "player" ||
    hit.delivery !== "melee"
  ) {
    return dealt;
  }
  return dealt * talentMeleeDamageMult();
}

/**
 * A target's own armour and flat reduction: snapshotted at summon for a risen
 * ally, and carried by an elite with the Armored modifier. The player has its
 * own resolver (`resolvePlayerHit`), so player hits are left alone here.
 */
function mitigateTargetHit(target: Damageable, dealt: number): number {
  if (target.team === "player") return dealt;
  if (
    target.damageTakenMult === undefined &&
    target.flatDamageTaken === undefined
  ) {
    return dealt;
  }
  return Math.max(
    0,
    dealt * (target.damageTakenMult ?? 1) - (target.flatDamageTaken ?? 0),
  );
}

/**
 * A hit taken on the player: talent halving, the kit's crit, the gear resolver
 * (armour, flat reduction, Grave Pact) and the guard hooks. `stopped` means the
 * hit was blocked or ignored, so nothing lands.
 */
function resolvePlayerHit(
  target: Damageable,
  amount: number,
  hit: DamageHit,
  enemyCrit: boolean,
): { damage: number; stopped: boolean } {
  // Fate's Favour: a crit on the defence halves the hit taken.
  let dealt = talentIncomingHitDamage(amount, playerTuning().critChancePct);
  // An enemy crit hits harder by its kit's crit damage.
  // `enemyCrit` is rolled from the kit's crit row, so the row is here.
  if (enemyCrit) dealt = enemyCritDamage(dealt, hit.attackerCrit!);
  // What reached the hero before the gear resolver's armour / flat cuts.
  const beforeMitigation = dealt;
  if (playerHitResolver) {
    const resolved = playerHitResolver(dealt, hit.attackerId);
    if (resolved.blocked === true) {
      target.onBlocked?.(hit.type);
      return { damage: 0, stopped: true };
    }
    dealt = resolved.damage;
  }
  if (
    guardPlayerHit(target, dealt, hit, playerTuning().critChancePct, enemyCrit)
  ) {
    return { damage: 0, stopped: true };
  }
  playerHitGuardSink?.mitigated(beforeMitigation, dealt);
  if (dealt > 0) noteTalentPlayerHitTaken();
  return { damage: dealt, stopped: false };
}

/** Elements Fury of Flames' melee rider picks between. */
const MELEE_RIDER_ELEMENTS: readonly DamageType[] = [
  "fire",
  "lightning",
  "shadow",
];

/**
 * Repeat a share of a landed hit as a talent hit in `element`. A rider is a
 * talent hit, so it never feeds a rider of its own.
 */
function applyTalentRider(
  target: Damageable,
  hit: DamageHit,
  dealt: number,
  element: DamageType,
  pct: number,
): void {
  if (pct <= 0 || dealt <= 0 || !target.alive) return;
  applyDamage(
    target,
    playerTalentHit((dealt * pct) / 100, element, hit.delivery, {
      sourceId: hit.sourceId,
    }),
  );
}

/**
 * Fury of Flames' two riders: a melee hit carries extra damage in a random
 * element worth the build's spell power, and a spell landing inside melee
 * reach also deals slashing damage worth its physical damage bonus.
 */
function applyTalentRiders(
  target: Damageable,
  hit: DamageHit,
  dealt: number,
): void {
  if (hit.origin !== "player" || target.team !== "enemy") return;
  if (hit.cause === "weapon" && hit.delivery === "melee") {
    // Read the share before rolling: no rider means no random draw.
    const pct = talentMeleeElementalRiderPct();
    if (pct <= 0) return;
    const element =
      MELEE_RIDER_ELEMENTS[
        Math.floor(gameplayRandom() * MELEE_RIDER_ELEMENTS.length)
      ] ?? "fire";
    applyTalentRider(target, hit, dealt, element, pct);
    return;
  }
  if (hit.cause !== "spell") return;
  applyTalentRider(
    target,
    hit,
    dealt,
    "slashing",
    talentSpellPhysicalRiderPct(target.id),
  );
}

/** Ticks of a burn, a lingering zone or a channel: the same hit landing again. */
function isPeriodicDelivery(delivery: DamageDelivery): boolean {
  return (
    delivery === "dot" ||
    delivery === "lingerTick" ||
    delivery === "channelTick" ||
    delivery === "channelAoeTick"
  );
}

/**
 * Post-hit bookkeeping for an enemy: the wraith's held target, sustain routed
 * by the hit's derived class, and Necrotic Bloom's shadow rider (which is
 * shadow, so it never rides again).
 */
function noteEnemyHit(target: Damageable, hit: DamageHit, dealt: number): void {
  if (target.team !== "enemy") return;
  // The wraith holds what the player hit; structure, ally and enemy damage is
  // not the player's, so it must not retarget the wraith. A periodic tick is
  // the same hit landing again, not a new one: only a direct hit assigns.
  if (hit.origin === "player" && !isPeriodicDelivery(hit.delivery)) {
    notePlayerDamagedEnemy(target.id);
  }
  // Weapon hits pay their lifesteal in `gearProcs`, alongside the on-hit proc
  // roll, so they do not feed a sink here. Everything else the player lands
  // (spell, proc, talent, reflect, thorns) pays by its derived class.
  // A split hit is typed, so it routes by its own class even off a weapon: a
  // fire gain pays spell vamp while the swing's lifesteal stays on the swing.
  if (
    hit.origin === "player" &&
    (hit.cause !== "weapon" || hit.gain === true)
  ) {
    if (damageClass(hit.type) === "physical") applyLifeStealFromHit(dealt);
    else applySpellVampFromHit(dealt);
  }
  // A split hit is one step deep: it pays its class's sustain but never feeds
  // an on-type rider, so a frost gain cannot chain a shadow rider.
  if (hit.gain === true) return;
  if (hit.cause === "spell" && hit.type === "frost" && target.alive) {
    applyTalentRider(target, hit, dealt, "shadow", talentFrostShadowRiderPct());
  }
  applyTalentRiders(target, hit, dealt);
  // Burning Effigy: a direct fire or shadow spell burns what it hit. DoT and
  // channel ticks are the burn itself, so they may not re-apply it.
  if (
    target.alive &&
    hit.origin === "player" &&
    hit.cause === "spell" &&
    hit.delivery !== "dot" &&
    hit.delivery !== "channelTick" &&
    hit.delivery !== "channelAoeTick" &&
    hit.delivery !== "lingerTick"
  ) {
    noteTalentSpellHit(target.id, dealt, hit.type);
    noteSpellDirectHitProcs(target.id);
  }
}

/**
 * A hit on the player from an enemy kit: the kit's crit stats ride along and
 * there is no melee attacker to retaliate against, so call sites do not have
 * to spell out the empty positional slots.
 */
export function applyKitDamage(
  target: Damageable,
  amount: number,
  type: DamageType,
  crit: EnemyCritStats | undefined,
  /** Firing enemy instance, for the harness's per-enemy tally. */
  sourceEnemyId?: string,
): void {
  applyDamage(
    target,
    enemyHit(amount, type, "weapon", "projectile", {
      ...(crit ? { attackerCrit: crit } : {}),
      ...(sourceEnemyId !== undefined ? { sourceEnemyId } : {}),
    }),
  );
}

/**
 * Gear conversion / gain rows for one hit. Conversion slices come out of
 * `dealt`; gains ride on top as extra hits. Returns null when no row applies.
 */
function resolveSplitHits(
  target: Damageable,
  hit: DamageHit,
  dealt: number,
  gainMult: number,
): {
  dealt: number;
  extra: Array<{ type: DamageType; amount: number }>;
} | null {
  if (
    hit.gain === true ||
    hit.origin !== "player" ||
    !damageSplitResolver ||
    damageClass(hit.type) !== "physical"
  ) {
    return null;
  }
  const plan = damageSplitResolver(target, hit, hit.amount);
  if (!plan) return null;
  const extra: Array<{ type: DamageType; amount: number }> = [];
  let remaining = dealt;
  // The planner already caps the converted share; these are final slices.
  for (const convert of plan.converts) {
    const slice = (remaining * convert.pct) / 100;
    if (slice <= 0) continue;
    remaining -= slice;
    extra.push({ type: convert.type, amount: slice });
  }
  // A gain is the same swing, so it inherits the parent's crit result.
  extra.push(...plan.gains.map((g) => ({ ...g, amount: g.amount * gainMult })));
  return { dealt: remaining, extra };
}

/**
 * Land the split hits after the physical one. A physical killing blow leaves
 * nothing for the elemental overkill to hit, so it is simply spent.
 */
function landSplitHits(
  target: Damageable,
  hit: DamageHit,
  extra: readonly { type: DamageType; amount: number }[],
): void {
  if (!target.alive) return;
  for (const out of extra) {
    applyDamage(target, {
      ...hit,
      type: out.type,
      amount: out.amount,
      gain: true,
    });
  }
}

/**
 * Player-dealt damage before crit and conversion: the gear modifier
 * (execute / wallbond), Sharp Edge, the talents and melee scaling, then ally
 * mitigation. Allies and split hits are finished numbers, so they pass through.
 */
function playerHitAmount(
  target: Damageable,
  hit: DamageHit,
  fromAlly: boolean,
  fromSplit: boolean,
): number {
  let dealt =
    fromAlly || fromSplit || !damageDealtModifier
      ? hit.amount
      : damageDealtModifier(target, hit);
  if (
    target.team === "enemy" &&
    hit.origin === "player" &&
    hit.cause === "weapon"
  ) {
    // Sharp Edge: flat weapon damage bought by the player's crit chance, then
    // Bone Guard's ally-kill weapon damage.
    dealt += talentWeaponFlatDamage(playerTuning().critChancePct);
    dealt *= talentWeaponDamageMult();
  }
  if (!fromAlly && !fromSplit) dealt = talentScaledDamage(target, hit, dealt);
  if (!fromSplit) dealt = meleeDamageScaled(target, hit, dealt);
  return mitigateTargetHit(target, dealt);
}

/** Scale one hit by its crit result and report it to the talent hooks. */
function applyCrit(
  target: Damageable,
  hit: DamageHit,
  dealt: number,
  roll: CritRoll,
): number {
  if (!roll.crit) {
    // A split hit never rolled: it must not feed the non-crit pity counters.
    if (hit.gain !== true && target.team === "enemy" && hitCansCrit(hit)) {
      noteTalentNonCrit(target.id, hit);
    }
    return dealt;
  }
  // Read the bonus before reporting the crit, so the crit that spends
  // Combustion's stacks still gets their damage.
  const critDamagePct =
    playerTuning().critDamagePct + talentCritDamageBonusPct(hit.cause);
  let scaled = dealt * (1 + critDamagePct / 100);
  // Oddsmaker: a double crit adds a share of the crit's own damage.
  if (roll.double) scaled *= 1 + talentDoubleCritBonusPct() / 100;
  noteTalentCrit(
    target.id,
    hit.cause,
    roll.chancePct,
    critDamagePct,
    scaled,
    hit.delivery,
  );
  return scaled;
}

/**
 * Apply one damage instance. Player-dealt damage passes through the gear
 * modifier (execute / wallbond); hits on the player pass through the resolver
 * (aegis) before any HP is lost. `attackerId` lets the resolver find who to
 * retaliate against; only melee swings set it, so thorns never hits ranged
 * attackers or lobbed blasts.
 */
export function applyDamage(target: Damageable, hit: DamageHit): void {
  if (!target.alive || hit.amount <= 0) return;
  // An ally's swing is its own hit: no gear modifier, no talent damage mult,
  // no player crit roll and no player on-crit hooks. Its crit is rolled by the
  // ally, which hands over the finished number.
  const fromAlly = hit.origin === "ally";
  const fromSplit = hit.gain === true;
  let dealt = playerHitAmount(target, hit, fromAlly, fromSplit);
  const enemyCrit = rollEnemyCrit(target, hit.attackerCrit);
  if (dealt <= 0) return;
  if (target.team === "player") {
    const incoming = resolvePlayerHit(target, dealt, hit, enemyCrit);
    if (incoming.stopped) return;
    dealt = incoming.damage;
  }
  if (dealt <= 0) return;
  const beforeCrit = dealt;
  const roll = fromAlly || fromSplit ? NO_CRIT : rollCrit(target, hit);
  dealt = applyCrit(target, hit, dealt, roll);
  // Conversion moves a slice out of the physical hit before HP is lost, so the
  // total a conversion deals is unchanged. Gains are copies: they land on top,
  // scaled by the parent's crit but not by the physical hit's own bonuses.
  const critMult = dealt / beforeCrit;
  const split = resolveSplitHits(target, hit, dealt, critMult);
  if (split) dealt = split.dealt;
  // A curse on an enemy raises what it takes from every source (see
  // `EnemySpellStatusMap.applyCurse`; the scene writes the multiplier).
  if (target.team === "enemy" && target.damageTakenMult !== undefined) {
    dealt *= Math.max(0, target.damageTakenMult);
  }
  if (target.team === "enemy") {
    dealt *= talentBrittleDamageTakenMult(target.id, hit.type);
  }
  target.hp = Math.max(0, target.hp - dealt);
  // An ally swing arrives with its crit already rolled; still report it so the
  // damage number renders as a crit, without re-entering the player crit path.
  if (roll.crit || hit.crit === true) target.onDamaged?.(dealt, hit, true);
  else target.onDamaged?.(dealt, hit);
  if (target.hp <= 0) {
    target.alive = false;
    target.onDeath?.(hit);
  }
  // After the hit has landed (and any death is reported), so the shadow rider
  // cannot kill a target twice or count its death twice.
  noteEnemyHit(target, hit, dealt);
  if (split) landSplitHits(target, hit, split.extra);
}
