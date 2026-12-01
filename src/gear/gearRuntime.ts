import { gameplayRandom } from "../core/rng";
import type {
  DamageCause,
  DamageType,
  Damageable,
} from "../combat/rules/DamageSystem";
import {
  setDamageDealtModifier,
  setPlayerHitResolver,
} from "../combat/rules/DamageSystem";
import type { StackBuffDef } from "../combat/rules/stackBuffs";
import { setDotDamageMult } from "../combat/rules/dotDamage";
import { damageClass } from "../combat/rules/damageTypes";
import {
  talentFlatReductionMult,
  talentFlatReductionBonus,
  talentIncomingDamageMult,
  talentRangedHitMult,
  talentSpellDamageMult,
  talentSpellEcho,
} from "../combat/rules/talentHooks";
import {
  applyEffectivePlayerTuning,
  basePlayerTuning,
  playerTuning,
} from "../config/player";
import { getGearCatalog } from "./gearCatalog";
import {
  applyThorns,
  GearMechanicsRuntime,
  type RallyResult,
  SPELL_ECHO_CHANCE_CAP,
} from "./gearMechanics";
import type {
  ActiveAbilityDef,
  GearCatalog,
  GearEffectHost,
  OnHitProc,
  SaveGear,
  StatBonus,
  WeaponKind,
} from "./gearTypes";
import {
  armourReduction,
  effectivePlayerTuning,
  emptyGearStats,
  gearStatsFor,
  type GearStats,
} from "./itemStats";

/** Combat-time view of the equipped gear (set by `applyGearLoadout`). */
type GearRuntime = {
  stats: GearStats;
  damageTakenMult: number;
  /** Max total cooldown reduction percent (`statCaps.spellCooldownPct`). */
  cooldownCapPct: number;
  /** Cap for stacked attack speed (`statCaps.attackSpeedPct`; Infinity when uncapped). */
  attackSpeedCapPct: number;
  /** Flurry / momentum / rally stacks, aegis and ability timers. */
  mechanics: GearMechanicsRuntime;
  /** Every armour slot holds mail (Shieldwall's condition). */
  armourAllMail: boolean;
  /** Latest frame timestamp (ms), advanced by `gearTick` / hit hooks. */
  now: number;
  /** Scene lookup for thorns retaliation by enemy id. */
  enemyLookup: ((id: string) => Damageable | undefined) | null;
  /** Scene lookup for the player, so a kill heal has someone to land on. */
  playerLookup: (() => Damageable | undefined) | null;
};

function emptyRuntime(): GearRuntime {
  return {
    stats: emptyGearStats(),
    damageTakenMult: 1,
    armourAllMail: false,
    cooldownCapPct: 99,
    attackSpeedCapPct: Number.POSITIVE_INFINITY,
    mechanics: new GearMechanicsRuntime(),
    now: 0,
    enemyLookup: null,
    playerLookup: null,
  };
}

let runtime: GearRuntime = emptyRuntime();
/** Fractional lifesteal carried between hits so small heals still add up. */
let lifestealCarry = 0;
/**
 * Thorns retaliation waiting for the enemy tick to finish. The hit resolver runs
 * from inside `applyDamage(player, …)`, which the enemy loop itself calls; killing
 * there would free a pooled enemy shell (on death) before `filterDeadEnemies()`
 * drops it from the live list, letting a spawn hand the same object out twice.
 * The queue is flushed right after the enemy loop, before the dead are pruned.
 */
let pendingThorns: { enemyId: string; flat: number }[] = [];
/**
 * Soulflare detonations waiting for the same end-of-loop flush as thorns. A
 * blast can kill, and a kill may queue another blast; running them here means
 * a freed enemy shell is never reused while the live list still holds it.
 */
let pendingDetonations: {
  id: string;
  x: number;
  y: number;
  maxHp: number;
  damagePctMaxHp: number;
  radiusWu: number;
  damageType: DamageType;
}[] = [];

/** Back to "no gear" combat hooks (test setup; runs share module state). */
export function resetGearRuntime(): void {
  runtime = emptyRuntime();
  runtime.mechanics.configure([], [], []);
  talentStackBuffs = [];
  setDamageDealtModifier(null);
  setPlayerHitResolver(null);
  lifestealCarry = 0;
  pendingThorns = [];
  pendingDetonations = [];
  runtime.mechanics.setEffectHost(null);
}

/**
 * Stack behaviours learned from talents (melee flurry, momentum). The talent runtime
 * sets them, so gear never imports talents; they merge with the item stacks of
 * the same id inside one `StackBuffs` runtime.
 */
let talentStackBuffs: readonly StackBuffDef[] = [];

/** Replace the talent-provided stack buffs (call before `applyGearLoadout`). */
export function setTalentStackBuffs(defs: readonly StackBuffDef[]): void {
  talentStackBuffs = defs;
}

/**
 * Attack speed (percent) from talents that are not stack buffs — the Wager
 * coin's heads window. The defense scene sets it each frame; 0 clears it.
 */
let talentAttackSpeedPct = 0;

/**
 * Armour from talents that is live during a fight (Adaptive Armor's stacks).
 * The defense scene sets it each frame; 0 clears it.
 */
let talentArmourBonus = 0;

/** Set the non-stacking talent attack speed and re-apply the player's timing. */
export function gearSetTalentAttackSpeedPct(pct: number): void {
  if (pct === talentAttackSpeedPct) return;
  talentAttackSpeedPct = pct;
  applyTuning();
}

/** Armour slots a full mail set has to fill. */
const ARMOUR_SLOTS = ["helm", "chest", "hands", "legs", "boots"] as const;

/** Whether every armour slot is filled with a mail base (Shieldwall). */
function armourAllMail(gear: SaveGear, catalog: GearCatalog): boolean {
  for (const slot of ARMOUR_SLOTS) {
    const uid = gear.equipped[slot];
    const item =
      uid === undefined ? undefined : gear.items.find((i) => i.uid === uid);
    const base = item ? catalog.bases[item.baseId] : undefined;
    if (base?.subtype !== "mail") return false;
  }
  return true;
}

/** Set the live talent armour and re-apply its damage-taken multiplier. */
export function gearSetTalentArmourBonus(armour: number): void {
  if (armour === talentArmourBonus) return;
  talentArmourBonus = armour;
  runtime.damageTakenMult =
    1 - armourReduction(getGearCatalog(), runtime.stats.flat.armour + armour);
}

/** Recompute player tuning from the equipped stats plus live stacks. */
function applyTuning(): void {
  const stats = runtime.stats;
  const attackSpeedPct = Math.min(
    runtime.attackSpeedCapPct,
    stats.flat.attackSpeedPct +
      runtime.mechanics.attackSpeedBonus +
      talentAttackSpeedPct,
  );
  applyEffectivePlayerTuning(
    effectivePlayerTuning(basePlayerTuning(), {
      ...stats,
      flat: { ...stats.flat, attackSpeedPct },
    }),
  );
}

/** Install the damage choke-point hooks (player-dealt / player-taken). */
function installCombatHooks(): void {
  setDamageDealtModifier((target, hit) => {
    // Conditional rows read the live player HP here, at the one choke point
    // every hit the player deals already passes through.
    const player = runtime.playerLookup?.();
    const playerHpPct =
      player && player.maxHp > 0 ? (player.hp / player.maxHp) * 100 : undefined;
    // Element and class bonuses land here, once per instance: no hit can take
    // them twice. Enemy, ally and structure hits carry their own numbers.
    const typeMult =
      hit.origin === "player" ? gearDamageTypeMult(hit.type, hit.cause) : 1;
    return Math.max(
      0,
      hit.amount *
        runtime.mechanics.damageDealtMult(target, hit, { playerHpPct }) *
        typeMult,
    );
  });
  setPlayerHitResolver((amount, meleeAttackerId) => {
    const hit = runtime.mechanics.playerHit(runtime.now);
    // Thorns is melee-only: shots and splash never pass an attacker id. Queue it
    // rather than hit back from inside the enemy loop; `gearFlushDeferredHits`
    // lands it.
    if (hit.thorns > 0 && meleeAttackerId) {
      pendingThorns.push({ enemyId: meleeAttackerId, flat: hit.thorns });
    }
    // Flat mitigation lands after armour: the amount here is already reduced.
    if (hit.blocked) return { damage: 0, blocked: true };
    // Melee swings carry an attacker id; shots and splash do not.
    const melee = Boolean(meleeAttackerId);
    return {
      // Grave Pact halves what is left after armour and flat reduction, and
      // the Survivor talents add flat reduction on top of the gear total.
      damage:
        Math.max(
          0,
          amount -
            runtime.stats.flat.flatDamageReduction * talentFlatReductionMult() -
            talentFlatReductionBonus(),
        ) *
        talentIncomingDamageMult() *
        (melee ? 1 : talentRangedHitMult()),
      blocked: false,
    };
  });
}

/**
 * Land queued thorns retaliation and soulflare detonations. Call once per
 * frame after the enemy tick and before `filterDeadEnemies()`: kills they
 * cause are then pruned in the same frame, so a freed shell is never reused
 * while the list still holds it.
 */
export function gearFlushDeferredHits(): void {
  if (pendingThorns.length === 0 && pendingDetonations.length === 0) return;
  const thorns = pendingThorns;
  const detonations = pendingDetonations;
  pendingThorns = [];
  pendingDetonations = [];
  for (const { enemyId, flat } of thorns) {
    applyThorns(runtime.enemyLookup?.(enemyId), flat);
  }
  for (const blast of detonations) {
    const host = runtime.mechanics.effectHost;
    if (!host) continue;
    const amount = (blast.maxHp * blast.damagePctMaxHp) / 100;
    if (amount <= 0) continue;
    host.showDetonation(blast.x, blast.y, blast.radiusWu, blast.damageType);
    const ids = host.enemiesNear(
      blast.x,
      blast.y,
      blast.radiusWu,
      Number.POSITIVE_INFINITY,
      blast.id,
    );
    for (const id of ids) host.damageEnemy(id, amount, blast.damageType);
  }
}

/**
 * Apply equipped gear (plus `bonus`, e.g. learned talents): player tuning
 * (weapons, attack speed, HP, move speed) plus the combat hooks below. Call
 * when a run starts and after equipment or talent changes.
 */
export function applyGearLoadout(
  gear: SaveGear,
  catalog: GearCatalog = getGearCatalog(),
  bonus?: StatBonus,
): GearStats {
  const stats = gearStatsFor(catalog, gear, bonus);
  const effectHost = runtime.mechanics.effectHost;
  runtime = {
    ...emptyRuntime(),
    stats,
    damageTakenMult: 1 - armourReduction(catalog, stats.flat.armour),
    armourAllMail: armourAllMail(gear, catalog),
    cooldownCapPct: catalog.statCaps.spellCooldownPct ?? 99,
    attackSpeedCapPct:
      catalog.statCaps.attackSpeedPct ?? Number.POSITIVE_INFINITY,
    enemyLookup: runtime.enemyLookup,
    playerLookup: runtime.playerLookup,
  };
  runtime.mechanics.setEffectHost(effectHost);
  runtime.mechanics.configure(stats.mechanics, stats.actives, talentStackBuffs);
  talentAttackSpeedPct = 0;
  talentArmourBonus = 0;
  setDotDamageMult(1 + stats.flat.dotDamagePct / 100);
  applyTuning();
  installCombatHooks();
  lifestealCarry = 0;
  pendingThorns = [];
  pendingDetonations = [];
  return stats;
}

/**
 * Scene hook: resolve thorns retaliation by enemy id. Set once per scene; it
 * survives `applyGearLoadout` so a reload does not lose it.
 */
export function setGearEnemyLookup(
  lookup: ((id: string) => Damageable | undefined) | null,
): void {
  runtime.enemyLookup = lookup;
}

/**
 * Scene hook: resolve the player for kill heals. Set once per scene next to
 * `setGearEnemyLookup`; it survives `applyGearLoadout`.
 */
export function setGearPlayerLookup(
  lookup: (() => Damageable | undefined) | null,
): void {
  runtime.playerLookup = lookup;
}

/**
 * Scene hook: the effect surface the reaction mechanics read (player position,
 * nearby enemies, enemy states and a damage sink). Set once per scene next to
 * `setGearEnemyLookup`; it survives `applyGearLoadout`.
 */
export function setGearEffectHost(host: GearEffectHost | null): void {
  runtime.mechanics.setEffectHost(host);
}

/** Frame tick: advance stack / aegis / ability timers and re-apply attack speed. */
export function gearTick(now: number): void {
  runtime.now = now;
  if (runtime.mechanics.tick(now)) applyTuning();
}

/**
 * A weapon hit landed: that weapon's flurry gains a stack and the hit counts
 * toward the stormchain meter, which arcs when it fills.
 */
export function gearNoteWeaponHit(now: number, weapon: WeaponKind): void {
  runtime.now = now;
  if (runtime.mechanics.weaponHit(now, weapon)) applyTuning();
  const chain = runtime.mechanics.consumeStormchain(now);
  if (!chain) return;
  const host = runtime.mechanics.effectHost;
  const pos = host?.playerPosition();
  if (!host || !pos) return;
  const ids = host.enemiesNear(pos.x, pos.y, chain.rangeWu, chain.jumps);
  for (const id of ids) host.damageEnemy(id, chain.damage, chain.damageType);
  host.showArc(pos, ids);
}

/** Where a killed enemy stood, for a soulflare detonation. */
export type GearKillVictim = {
  id: string;
  x: number;
  y: number;
  maxHp: number;
};

/**
 * An enemy died from player damage: momentum gains a stack, active cooldowns
 * shorten, kill-heal gear mends the player and soulflare queues a detonation
 * at the victim. Returns the HP healed, so the caller can float a number if it
 * wants to.
 */
export function gearNoteEnemyKilled(
  now: number,
  victim?: GearKillVictim,
): number {
  runtime.now = now;
  if (runtime.mechanics.enemyKilled(now)) applyTuning();
  // No host means no blast can ever be drawn or landed, so the window is not
  // spent. This is not the flush's check: that one guards landing a queued
  // blast, this one guards opening a window that could never pay out.
  if (victim && runtime.mechanics.effectHost) {
    const flare = runtime.mechanics.consumeSoulflare(now);
    if (flare) pendingDetonations.push({ ...victim, ...flare });
  }
  const healPct = runtime.mechanics.killHealPct;
  const player = healPct > 0 ? runtime.playerLookup?.() : undefined;
  if (!player || player.hp >= player.maxHp) return 0;
  const healed = Math.min(
    Math.round((player.maxHp * healPct) / 100),
    player.maxHp - player.hp,
  );
  if (healed <= 0) return 0;
  player.hp += healed;
  player.onHealed?.(healed);
  return healed;
}

/** Wallbond proximity, set each frame by the defense scene. */
export function gearSetWallProximity(nearWall: boolean): void {
  runtime.mechanics.setNearWall(nearWall);
}

/** Wallbond radius in world units (0 = no wallbond gear). */
export function gearWallbondRangeWu(): number {
  return runtime.mechanics.wallbondRangeWu;
}

/**
 * One echo roll for a cast, adding gear and talent chances and powers.
 * `chain` lets the repeat roll again (Cascade).
 */
export function gearSpellEchoRoll(
  rng: () => number = gameplayRandom,
): { powerPct: number; chain: boolean } | null {
  const gear = runtime.mechanics.spellEchoStats();
  const talent = talentSpellEcho();
  if (!gear && !talent) return null;
  const chancePct = Math.min(
    SPELL_ECHO_CHANCE_CAP,
    (gear?.chancePct ?? 0) + (talent?.chancePct ?? 0),
  );
  if (chancePct <= 0 || rng() * 100 >= chancePct) return null;
  return {
    powerPct: (gear?.powerPct ?? 0) + (talent?.powerPct ?? 0),
    chain: talent?.chain === true,
  };
}

/** Active abilities granted by the equipped gear, in equip order. */
export function gearActiveAbilities(): readonly ActiveAbilityDef[] {
  return runtime.mechanics.activeAbilities;
}

/** Milliseconds until `abilityId` is ready again (0 = ready or not granted). */
export function gearActiveCooldownRemaining(
  now: number,
  abilityId: string,
): number {
  return runtime.mechanics.activeCooldownRemaining(now, abilityId);
}

/** Make every equipped active ability ready now (Stutter). */
export function gearResetActiveCooldown(): void {
  runtime.mechanics.resetActiveCooldown();
}

/** Use one active ability (heals the player, buffs attack speed). */
export function gearUseActiveAbility(
  now: number,
  player: Damageable,
  abilityId: string,
): RallyResult | null {
  runtime.now = now;
  const result = runtime.mechanics.useActive(now, player, abilityId);
  if (result) applyTuning();
  return result;
}

/**
 * Everything a risen ally inherits from the player. The zombie halves the
 * melee numbers, the wraith takes them whole; both add the tree's ally lines.
 */
export type GearAllySource = {
  maxHp: number;
  armour: number;
  meleeDamage: number;
  damagePct: number;
  critChancePct: number;
  critDamagePct: number;
  lifeStealPct: number;
  attackSpeedPct: number;
  allyArmour: number;
  allyArmourPct: number;
  allyMaxHpPct: number;
  allyFlatReduction: number;
  allyLifeStealPct: number;
  allyDamagePct: number;
  allyAttackSpeedPct: number;
  allyFrostRiderPct: number;
};

export function gearAllySource(): GearAllySource {
  const f = runtime.stats.flat;
  return {
    maxHp: playerTuning().maxHp,
    armour: f.armour,
    meleeDamage: playerTuning().meleeDamage,
    damagePct: f.damagePct,
    critChancePct: playerTuning().critChancePct,
    critDamagePct: playerTuning().critDamagePct,
    lifeStealPct: f.lifestealPct,
    attackSpeedPct: f.attackSpeedPct,
    allyArmour: f.allyArmour,
    allyArmourPct: f.allyArmourPct,
    allyMaxHpPct: f.allyMaxHpPct,
    allyFlatReduction: f.allyFlatReduction,
    allyLifeStealPct: f.allyLifeStealPct,
    allyDamagePct: f.allyDamagePct,
    allyAttackSpeedPct: f.allyAttackSpeedPct,
    allyFrostRiderPct: f.allyFrostRiderPct,
  };
}

/** Spell vamp from gear and talents (Requiem's window is added by the scene). */
export function gearSpellVampPct(): number {
  return runtime.stats.flat.spellVampPct;
}

/** Damage share armour removes at `armour` on the shared curve. */
export function gearArmourReduction(armour: number): number {
  return armourReduction(getGearCatalog(), armour);
}

/** Incoming damage multiplier from armour (1 = no reduction). */
export function gearDamageTakenMult(): number {
  return runtime.damageTakenMult;
}

/**
 * Damage bonus for one hit: `elementDamagePct[type]` plus, for physical
 * damage, the general `damagePct`, plus, for a weapon-caused hit,
 * `classDamagePct`. The percents add before they apply, so a hit takes one
 * bonus — see `docs/DAMAGE.md` §4.3. `cause` is required so a caller cannot
 * silently drop the weapon-only stat.
 */
export function gearDamageTypeMult(
  type: DamageType,
  cause: DamageCause,
): number {
  const s = runtime.stats;
  const cls = damageClass(type);
  const pct =
    (s.elementDamagePct[type] ?? 0) +
    (cls === "physical" ? s.flat.damagePct : 0) +
    (cause === "weapon" ? (s.classDamagePct[cls] ?? 0) : 0);
  return Math.max(0, 1 + pct / 100);
}

/**
 * Spell power × named-spell × blast bonus, plus talent ramp. Element and class
 * bonuses are not here: they ride the hit through `gearDamageTypeMult`.
 */
export function gearSpellDamageMult(def?: {
  id: string;
  damageType?: DamageType | undefined;
  mechanicType?: string | undefined;
}): number {
  const s = runtime.stats;
  let mult = 1 + s.flat.spellPowerPct / 100;
  if (def) mult *= 1 + (s.spellDamagePct[def.id] ?? 0) / 100;
  if (def?.mechanicType === "blast") {
    mult *= 1 + s.flat.blastDamagePct / 100;
  }
  mult *= talentSpellDamageMult(def);
  return Math.max(0, mult);
}

/** Multiplier from one flat percent stat (1 = no bonus). */
function flatPctMult(pct: number): number {
  return Math.max(0, 1 + pct / 100);
}

/** Bomb damage multiplier from gear (flasks only). */
export function gearBombDamageMult(): number {
  return flatPctMult(runtime.stats.flat.bombDamagePct);
}

/** Bomb throw-range multiplier from gear. */
export function gearBombRangeMult(): number {
  return flatPctMult(runtime.stats.flat.bombRangePct);
}

/** Bomb blast-radius multiplier from gear. */
export function gearBombRadiusMult(): number {
  return flatPctMult(runtime.stats.flat.bombRadiusPct);
}

/** Bomb knockback multiplier from gear. */
export function gearBombKnockbackMult(): number {
  return flatPctMult(runtime.stats.flat.bombKnockbackPct);
}

/** Cooldown multiplier for a spell (0.8 = 20% shorter); named + global, capped. */
export function gearSpellCooldownMul(spellId: string): number {
  const s = runtime.stats;
  const pct = Math.min(
    runtime.cooldownCapPct,
    (s.spellCooldownPct[spellId] ?? 0) + s.flat.cooldownPct,
  );
  return Math.max(0, 1 - pct / 100);
}

export function gearWeaponProcs(): readonly OnHitProc[] {
  return runtime.stats.procs;
}

/** Damage type the equipped weapon deals (`impact` when none is equipped). */
export function gearWeaponDamageType(kind: WeaponKind): DamageType {
  const profile = kind === "melee" ? runtime.stats.melee : runtime.stats.ranged;
  return profile?.damageType ?? "impact";
}

/** Whether every armour slot is mail (Shieldwall's condition). */
export function gearArmourIsAllMail(): boolean {
  return runtime.armourAllMail;
}

/** The melee weapon's damage type (slashing, piercing, bludgeoning). */
export function gearMeleeDamageType(): DamageType {
  return runtime.stats.melee?.damageType ?? "bludgeoning";
}

/** Ranged weapon shot sprite (texture key + optional tint), or null for the default stone. */
export function gearRangedProjectile(): {
  textureKey: string;
  tint: number | undefined;
} | null {
  const r = runtime.stats.ranged;
  return r ? { textureKey: r.projectile, tint: r.projectileTint } : null;
}

/**
 * Whole HP to heal from a weapon hit of `damage`, keeping the fraction for
 * later hits. `scale` multiplies the lifesteal rate (low-health talents).
 */
export function takeLifestealHeal(damage: number, scale = 1): number {
  const pct = runtime.stats.flat.lifestealPct;
  if (pct <= 0 || damage <= 0) return 0;
  lifestealCarry += (damage * pct * scale) / 100;
  const whole = Math.floor(lifestealCarry);
  lifestealCarry -= whole;
  return whole;
}
