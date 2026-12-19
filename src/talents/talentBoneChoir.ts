/**
 * Bone Choir: the risen allies' talents. Gravecall's revive charge, Requiem's
 * spell-vamp windows, Chorus Master's attack speed, Undying's summon health,
 * Grave Pact's heal and Deathless's Shadowform. Their state lives here; the
 * learned abilities and clock come from `talentCombatState`.
 */

import { combatAbilities, combatClockMs } from "./talentCombatState";

/** Kills banked toward Gravecall's revive this night. */
let reviveKills = 0;
/** Grave Pact's window: when it ends and the healing it still owes. */
let gravePactUntil = 0;
let gravePactHealRemaining = 0;
let gravePactHealCarry = 0;
/** Requiem: per-ally spell-vamp windows, keyed by ally id. */
const requiemUntil = new Map<string, number>();

function reviveRequirement(): number {
  const revive = combatAbilities().zombieRevive;
  if (!revive) return 0;
  return Math.max(5, revive.kills - revive.reductionPerRank);
}

export function bankReviveKill(count: number): void {
  const need = reviveRequirement();
  if (need <= 0) return;
  reviveKills = Math.min(need, reviveKills + count);
}

/** Gravecall's charge, for the HUD button. */
export function reviveCharge(): {
  learned: boolean;
  kills: number;
  required: number;
} {
  return {
    learned: combatAbilities().zombieRevive !== null,
    kills: reviveKills,
    required: reviveRequirement(),
  };
}

/** An ally landed the killing blow: the charge counts it `allyKillsCount`. */
export function noteAllyKillingBlow(): void {
  bankReviveKill(combatAbilities().zombieRevive?.allyKillsCount ?? 1);
}

/** Spend the charge when the button raises a zombie. */
export function spendReviveCharge(): void {
  reviveKills = 0;
}

/** Requiem: record one ally's hit window. */
export function noteAllyHit(allyId: string): void {
  const requiem = combatAbilities().allySpellVamp;
  if (!requiem) return;
  requiemUntil.set(allyId, combatClockMs() + requiem.ms);
}

/** Remaining Requiem windows, after dropping lapsed ones. */
function requiemLiveRemainingMs(): number[] {
  const now = combatClockMs();
  const remaining: number[] = [];
  for (const [id, until] of requiemUntil) {
    if (until <= now) requiemUntil.delete(id);
    else remaining.push(until - now);
  }
  return remaining;
}

/** Spell vamp from Requiem's live windows, in percent. */
export function requiemSpellVampPct(): number {
  const requiem = combatAbilities().allySpellVamp;
  if (!requiem) return 0;
  return requiemLiveRemainingMs().length * requiem.pct;
}

/** Requiem's live HUD row: ally windows and the longest one left. */
export function requiemBuffStatus(): {
  stacks: number;
  remainingMs: number;
} | null {
  if (!combatAbilities().allySpellVamp) return null;
  const remaining = requiemLiveRemainingMs();
  if (remaining.length === 0) return null;
  return { stacks: remaining.length, remainingMs: Math.max(...remaining) };
}

/** Chorus Master: attack speed the player gains per living ally. */
export function chorusAttackSpeedPct(aliveAllies: number): number {
  const chorus = combatAbilities().chorusSpeed;
  return chorus ? chorus.pctPerAlly * Math.max(0, aliveAllies) : 0;
}

/** Choir Initiate: max HP one summon grants. */
export function summonMaxHpBonus(): number {
  return combatAbilities().summonMaxHp;
}

/** Undying: max HP each ally currently summoned adds, as a share of base max HP. */
export function summonedMaxHpPct(): number {
  return combatAbilities().summonedMaxHp?.pctPerAlly ?? 0;
}

/**
 * Undying: spell vamp rising from `fromHpPct` down to 0 HP, reaching `maxPct`.
 * Full health (or above the threshold) pays nothing.
 */
export function lowHpSpellVampPct(hp: number, maxHp: number): number {
  const vamp = combatAbilities().lowHpSpellVamp;
  if (!vamp || maxHp <= 0 || vamp.fromHpPct <= 0) return 0;
  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  if (hpPct >= vamp.fromHpPct) return 0;
  return vamp.maxPct * (1 - hpPct / vamp.fromHpPct);
}

/** Deathless: Shadowform's length, or the spell's own when not learned. */
export function deathlessShadowformDurationMs(fallback: number): number {
  return combatAbilities().deathlessShadowform?.durationMs ?? fallback;
}

/** Deathless: the twin bolts one cast adds (null when not learned). */
export function deathlessCastBolts(): { powerPct: number } | null {
  const deathless = combatAbilities().deathlessShadowform;
  return deathless ? { powerPct: deathless.boltPowerPct } : null;
}

/** An ally died: Grave Pact heals and halves incoming damage for its window. */
export function noteAllyDeath(maxHp: number): void {
  const pact = combatAbilities().gravePact;
  if (!pact) return;
  gravePactUntil = combatClockMs() + pact.ms;
  gravePactHealRemaining = Math.max(
    gravePactHealRemaining,
    (maxHp * pact.healPct) / 100,
  );
}

export function gravePactDamageTakenMult(): number {
  const pact = combatAbilities().gravePact;
  if (!pact || combatClockMs() >= gravePactUntil) return 1;
  return pact.damageTakenMult;
}

/** Grave Pact's window left in ms (0 when it is off or lapsed). */
export function gravePactWindowRemainingMs(): number {
  if (!combatAbilities().gravePact) return 0;
  return Math.max(0, gravePactUntil - combatClockMs());
}

/**
 * Per frame (`deltaMs` is this frame's step): hand back the HP Grave Pact owes,
 * as whole numbers. The debt pays out evenly over the window still left.
 */
export function drainGravePactHeal(deltaMs: number): number {
  const now = combatClockMs();
  if (gravePactHealRemaining <= 0) return 0;
  if (now >= gravePactUntil) {
    gravePactHealRemaining = 0;
    gravePactHealCarry = 0;
    return 0;
  }
  // The window is still open, so this span is always longer than one frame.
  const spanMs = gravePactUntil - now + deltaMs;
  const slice = gravePactHealRemaining * Math.min(1, deltaMs / spanMs);
  gravePactHealRemaining = Math.max(0, gravePactHealRemaining - slice);
  gravePactHealCarry += slice;
  const whole = Math.floor(gravePactHealCarry);
  gravePactHealCarry -= whole;
  return whole;
}

/** New night: no charge, no pact window, no Requiem windows. */
export function resetAllyTalentState(): void {
  reviveKills = 0;
  gravePactUntil = 0;
  gravePactHealRemaining = 0;
  gravePactHealCarry = 0;
  requiemUntil.clear();
}
