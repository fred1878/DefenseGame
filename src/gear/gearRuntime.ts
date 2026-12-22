import { gameplayRandom } from "../core/rng";
import type { Damageable } from "../combat/rules/DamageSystem";
import {
  setDamageDealtModifier,
  setDamageSplitResolver,
  setPlayerHitResolver,
} from "../combat/rules/DamageSystem";
import {
  activeRampModifiers,
  clearRampSource,
  configureRamps,
  noteRampEvent,
  rampTick,
  resetRamps,
} from "./affixRamps";
import { applyActiveRiders } from "./affixRiders";
import { planAffixSplits } from "./affixSplits";
import type { LiveStackBuff, StackBuffDef } from "../combat/rules/stackBuffs";
import { setDotDamageMult } from "../combat/rules/dotDamage";
import { frostArmorMitigateMelee } from "../combat/rules/frostArmorRuntime";
import { playerStatusWeaponDamageMult } from "../combat/rules/playerStatusRuntime";
import {
  talentFlatReductionMult,
  talentFlatReductionBonus,
  talentIncomingDamageMult,
  talentRangedHitMult,
  talentSpellEcho,
} from "../combat/rules/talentHooks";
import { applyEffectivePlayerTuning, basePlayerTuning } from "../config/player";
import { getGearCatalog } from "./gearCatalog";
import {
  applyThorns,
  type GearHudWindows,
  type RallyResult,
  SPELL_ECHO_CHANCE_CAP,
} from "./gearMechanics";

export type { GearHudWindows } from "./gearMechanics";
import {
  emptyRuntime,
  gearRuntime,
  replaceGearRuntime,
  resetGearRuntimeState,
} from "./gearRuntimeState";
import {
  gearDamageTypeMult,
  gearDefenceStats,
  notePlayerHitTaken,
  riderDamageMult,
  syncLiveMaxHp,
} from "./gearRuntimeStats";
import type {
  ActiveAbilityDef,
  GearCatalog,
  GearEffectHost,
  FlatStatId,
  SaveGear,
  StatBonus,
  WeaponKind,
} from "./gearTypes";
import {
  effectivePlayerTuning,
  gearStatsFor,
  type GearStats,
} from "./itemStats";

export * from "./gearRuntimeStats";

/** Back to "no gear" combat hooks (test setup; runs share module state). */
export function resetGearRuntime(): void {
  resetGearRuntimeState();
  configureRamps([]);
  gearRuntime.mechanics.configure([], [], []);
  setDamageDealtModifier(null);
  setPlayerHitResolver(null);
  setDamageSplitResolver(null);
  gearRuntime.mechanics.setEffectHost(null);
}

/** Replace the talent-provided stack buffs (call before `applyGearLoadout`). */
export function setTalentStackBuffs(defs: readonly StackBuffDef[]): void {
  gearRuntime.talentStackBuffs = defs;
}

/** Set the non-stacking talent attack speed and re-apply the player's timing. */
export function gearSetTalentAttackSpeedPct(pct: number): void {
  if (pct === gearRuntime.talentAttackSpeedPct) return;
  gearRuntime.talentAttackSpeedPct = pct;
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

/** Set the live talent armour; the next damage-taken read includes it. */
export function gearSetTalentArmourBonus(armour: number): void {
  if (armour === gearRuntime.talentArmourBonus) return;
  gearRuntime.talentArmourBonus = armour;
}

/** Current value of one flat stat from live ramp stacks. */
function rampValue(stat: FlatStatId): number {
  let value = 0;
  for (const m of activeRampModifiers()) {
    if (m.stat === stat) value += m.value;
  }
  return value;
}

/** Recompute player tuning from the equipped stats plus live stacks. */
function applyTuning(): void {
  const stats = gearRuntime.stats;
  const attackSpeedPct = Math.min(
    gearRuntime.attackSpeedCapPct,
    stats.flat.attackSpeedPct +
      gearRuntime.mechanics.attackSpeedBonus +
      gearRuntime.talentAttackSpeedPct +
      rampValue("attackSpeedPct"),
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
    const player = gearRuntime.playerLookup?.();
    const playerHpPct =
      player && player.maxHp > 0 ? (player.hp / player.maxHp) * 100 : undefined;
    // Conditional riders are the live half of a stat row: itemStats emits them
    // as data, and only this pass decides whether they pay out. Damage-type
    // riders land here; defence riders read the same API in the damage-taken
    // path, where the wearer's stationary / recent-hit state is known.
    const activeRiders = applyActiveRiders(gearRuntime.stats.riders, {
      playerHpPct,
      targetHpPct:
        target.maxHp > 0 ? (target.hp / target.maxHp) * 100 : undefined,
    });
    const riderMult =
      hit.origin === "player"
        ? riderDamageMult(activeRiders, hit.type, hit.cause)
        : 1;
    // Element and class bonuses land here, once per instance: no hit can take
    // them twice. Enemy, ally and structure hits carry their own numbers.
    const typeMult =
      hit.origin === "player"
        ? gearDamageTypeMult(hit.type, hit.cause) * riderMult
        : 1;
    let amount =
      hit.amount *
      gearRuntime.mechanics.damageDealtMult(target, hit, { playerHpPct }) *
      typeMult;
    if (hit.origin === "player" && hit.cause === "weapon") {
      amount *= playerStatusWeaponDamageMult();
    }
    return Math.max(0, amount);
  });
  setDamageSplitResolver((target, hit, physicalAmount) => {
    const plan = planAffixSplits(
      gearRuntime.stats.splits,
      hit.cause,
      physicalAmount,
      (type) => gearDamageTypeMult(type, hit.cause),
    );
    if (!plan) return null;
    // Generation-3 splash: the copy also lands on the nearest other enemy.
    const host = gearRuntime.mechanics.effectHost;
    const origin = host?.playerPosition();
    if (host && origin) {
      for (const splash of plan.splashes) {
        const [victim] = host.enemiesNear(
          origin.x,
          origin.y,
          splash.radiusWu,
          1,
          target.id,
        );
        if (victim) host.damageEnemy(victim, splash.amount, splash.type);
      }
    }
    return { converts: plan.converts, gains: plan.gains };
  });
  setPlayerHitResolver((amount, meleeAttackerId) => {
    // Defensive riders read the same context as the damage-dealt pass; the
    // max-HP rider has already grown the pool (fraction-preserving) so this
    // hit is taken against the live maximum.
    syncLiveMaxHp();
    const defence = gearDefenceStats();
    // Mark after the read: this hit's mitigation sees the previous hit's
    // window, and the next hit sees this one.
    notePlayerHitTaken();
    if (noteRampEvent("hitTaken", gearRuntime.now)) applyTuning();
    const hit = gearRuntime.mechanics.playerHit(gearRuntime.now);
    // Thorns is melee-only: shots and splash never pass an attacker id. Queue it
    // rather than hit back from inside the enemy loop; `gearFlushDeferredHits`
    // lands it.
    if (hit.thorns > 0 && meleeAttackerId) {
      gearRuntime.pendingThorns.push({
        enemyId: meleeAttackerId,
        flat: hit.thorns,
      });
    }
    // Flat mitigation lands after armour: the amount here is already reduced.
    if (hit.blocked) return { damage: 0, blocked: true };
    // Melee swings carry an attacker id; shots and splash do not.
    const melee = Boolean(meleeAttackerId);
    let mitigated = amount;
    if (melee) mitigated = frostArmorMitigateMelee(mitigated);
    // A negative gear total (Nimble) is a penalty: it adds damage taken.
    // Still Field only boosts positive flat reduction, never a penalty.
    const flatCut =
      defence.flatReduction > 0
        ? defence.flatReduction * talentFlatReductionMult()
        : defence.flatReduction;
    return {
      // Grave Pact halves what is left after armour and flat reduction, and
      // the Survivor talents add flat reduction on top of the gear total.
      damage:
        Math.max(0, mitigated - flatCut - talentFlatReductionBonus()) *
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
  if (
    gearRuntime.pendingThorns.length === 0 &&
    gearRuntime.pendingDetonations.length === 0
  )
    return;
  const thorns = gearRuntime.pendingThorns;
  const detonations = gearRuntime.pendingDetonations;
  gearRuntime.pendingThorns = [];
  gearRuntime.pendingDetonations = [];
  for (const { enemyId, flat } of thorns) {
    applyThorns(gearRuntime.enemyLookup?.(enemyId), flat);
  }
  for (const blast of detonations) {
    const host = gearRuntime.mechanics.effectHost;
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
  armourNight = 1,
): GearStats {
  const stats = gearStatsFor(catalog, gear, bonus);
  const effectHost = gearRuntime.mechanics.effectHost;
  const hadLiveMaxHp = gearRuntime.liveMaxHpApplied;
  replaceGearRuntime({
    ...emptyRuntime(),
    stats,
    armourNight: Math.max(1, Math.floor(armourNight)),
    armourAllMail: armourAllMail(gear, catalog),
    cooldownCapPct: catalog.statCaps.spellCooldownPct ?? 99,
    attackSpeedCapPct:
      catalog.statCaps.attackSpeedPct ?? Number.POSITIVE_INFINITY,
    enemyLookup: gearRuntime.enemyLookup,
    playerLookup: gearRuntime.playerLookup,
    // Talents install their stack defs before this call; keep them across the
    // fresh runtime so `configure` below sees them.
    talentStackBuffs: gearRuntime.talentStackBuffs,
  });
  gearRuntime.liveMaxHpApplied = hadLiveMaxHp;
  gearRuntime.mechanics.setEffectHost(effectHost);
  gearRuntime.mechanics.configure(
    stats.mechanics,
    stats.actives,
    gearRuntime.talentStackBuffs,
  );
  configureRamps(stats.ramps);
  setDotDamageMult(1 + stats.flat.dotDamagePct / 100);
  applyTuning();
  syncLiveMaxHp();
  installCombatHooks();
  return stats;
}

/**
 * Scene hook: resolve thorns retaliation by enemy id. Set once per scene; it
 * survives `applyGearLoadout` so a reload does not lose it.
 */
export function setGearEnemyLookup(
  lookup: ((id: string) => Damageable | undefined) | null,
): void {
  gearRuntime.enemyLookup = lookup;
}

/**
 * Scene hook: resolve the player for kill heals. Set once per scene next to
 * `setGearEnemyLookup`; it survives `applyGearLoadout`.
 */
export function setGearPlayerLookup(
  lookup: (() => Damageable | undefined) | null,
): void {
  gearRuntime.playerLookup = lookup;
}

/**
 * Scene hook: the effect surface the reaction mechanics read (player position,
 * nearby enemies, enemy states and a damage sink). Set once per scene next to
 * `setGearEnemyLookup`; it survives `applyGearLoadout`.
 */
export function setGearEffectHost(host: GearEffectHost | null): void {
  gearRuntime.mechanics.setEffectHost(host);
}

/** Every live gear/talent stack buff (flurry, momentum, rally) for the HUD. */
export function liveGearStackBuffs(now: number): LiveStackBuff[] {
  return gearRuntime.mechanics.liveStackBuffs(now);
}

/** Configured stack-buff defs, so the HUD can draw and warm them from data. */
export function gearStackBuffDefs(): StackBuffDef[] {
  return gearRuntime.mechanics.stackBuffDefs();
}

/** Live aegis, riposte and thermal-shock state for the HUD strip. */
export function liveGearHudWindows(now: number): GearHudWindows {
  return gearRuntime.mechanics.hudWindows(now);
}

/** Frame tick: advance stack / aegis / ability timers and re-apply attack speed. */
export function gearTick(now: number): void {
  gearRuntime.now = now;
  syncLiveMaxHp();
  // Death ends the fight's build-up; the next loadout/zone also clears it.
  const player = gearRuntime.playerLookup?.();
  if (player && !player.alive && resetRamps()) applyTuning();
  if (rampTick(now) || gearRuntime.mechanics.tick(now)) applyTuning();
}

/**
 * A weapon hit landed: that weapon's flurry gains a stack and the hit counts
 * toward the stormchain meter, which arcs when it fills.
 */
export function gearNoteWeaponHit(now: number, weapon: WeaponKind): void {
  gearRuntime.now = now;
  const ramped = noteRampEvent("consecutiveHit", now);
  if (gearRuntime.mechanics.weaponHit(now, weapon) || ramped) applyTuning();
  const chain = gearRuntime.mechanics.consumeStormchain(now);
  if (!chain) return;
  const host = gearRuntime.mechanics.effectHost;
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
  gearRuntime.now = now;
  if (gearRuntime.mechanics.enemyKilled(now)) applyTuning();
  // No host means no blast can ever be drawn or landed, so the window is not
  // spent. This is not the flush's check: that one guards landing a queued
  // blast, this one guards opening a window that could never pay out.
  if (victim && gearRuntime.mechanics.effectHost) {
    const flare = gearRuntime.mechanics.consumeSoulflare(now);
    if (flare) gearRuntime.pendingDetonations.push({ ...victim, ...flare });
  }
  const healPct = gearRuntime.mechanics.killHealPct;
  const player = healPct > 0 ? gearRuntime.playerLookup?.() : undefined;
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

/**
 * A weapon swing / shot missed: a consecutive-hit ramp drops every stack, not
 * just one, because the chain itself is broken.
 */
export function gearNoteWeaponMiss(now: number): void {
  gearRuntime.now = now;
  if (clearRampSource("consecutiveHit")) applyTuning();
}

/** A spell cast was accepted: `skillUsed` ramps gain a stack. */
export function gearNoteSkillUsed(now: number): void {
  gearRuntime.now = now;
  if (noteRampEvent("skillUsed", now)) applyTuning();
}

/** Wallbond proximity, set each frame by the defense scene. */
export function gearSetWallProximity(nearWall: boolean): void {
  gearRuntime.mechanics.setNearWall(nearWall);
}

/** Wallbond radius in world units (0 = no wallbond gear). */
export function gearWallbondRangeWu(): number {
  return gearRuntime.mechanics.wallbondRangeWu;
}

/**
 * One echo roll for a cast, adding gear and talent chances and powers.
 * `chain` lets the repeat roll again (Cascade).
 */
export function gearSpellEchoRoll(
  rng: () => number = gameplayRandom,
): { powerPct: number; chain: boolean } | null {
  const gear = gearRuntime.mechanics.spellEchoStats();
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
  return gearRuntime.mechanics.activeAbilities;
}

/** Milliseconds until `abilityId` is ready again (0 = ready or not granted). */
export function gearActiveCooldownRemaining(
  now: number,
  abilityId: string,
): number {
  return gearRuntime.mechanics.activeCooldownRemaining(now, abilityId);
}

/** Make every equipped active ability ready now (Stutter). */
export function gearResetActiveCooldown(): void {
  gearRuntime.mechanics.resetActiveCooldown();
}

/** Use one active ability (heals the player, buffs attack speed). */
export function gearUseActiveAbility(
  now: number,
  player: Damageable,
  abilityId: string,
): RallyResult | null {
  gearRuntime.now = now;
  const result = gearRuntime.mechanics.useActive(now, player, abilityId);
  if (result) applyTuning();
  return result;
}
