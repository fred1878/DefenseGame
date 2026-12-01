import {
  applyDamage,
  playerThornsHit,
  type DamageHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { StackBuffs, type StackBuffDef } from "../combat/rules/stackBuffs";
import {
  conditionKey,
  matchesCondition,
  type ConditionContext,
} from "./affixConditions";
import type {
  ActiveAbilityDef,
  AffixCondition,
  GearMechanic,
  WeaponKind,
} from "./gearTypes";

/** Result of a hit on the player after aegis / thorns are applied. */
export type PlayerHitOutcome = {
  /** The hit is ignored (aegis). */
  blocked: boolean;
  /** Flat damage to deal back to a melee attacker (0 = no thorns). */
  thorns: number;
};

export type RallyResult = {
  healed: number;
  attackSpeedPct: number;
  durationMs: number;
};

const NEVER = Number.NEGATIVE_INFINITY;

const WEAPONS: readonly WeaponKind[] = ["melee", "ranged"];

/**
 * Cap on the summed spell-echo chance. One point below 100 so a stack of echo
 * gear can never make the repeat a certainty.
 */
export const SPELL_ECHO_CHANCE_CAP = 99;

/**
 * The buff one weapon's flurry feeds (a swing and a shot never share stacks).
 * Each source keeps its own stacks and timer, so the source is part of the id.
 */
function flurryBuffId(weapon: WeaponKind, source?: string): string {
  const base = weapon === "melee" ? "flurryMelee" : "flurryRanged";
  return source ? `${base}@${source}` : base;
}

/** One momentum buff per source, so two kills' worth of gear never share a timer. */
function momentumBuffId(source?: string): string {
  return source ? `momentum@${source}` : "momentum";
}

/** One rally buff per ability, so two actives buff independently. */
function rallyBuffId(abilityId: string): string {
  return `rally@${abilityId}`;
}

/**
 * Tag a mechanic with the item instance that grants it. Only the stacking kinds
 * (`flurry`, `momentum`) use the tag: it keeps their stacks and timers apart.
 */
export function withMechanicSource(
  mechanic: GearMechanic,
  source: string,
): GearMechanic {
  return mechanic.kind === "flurry" || mechanic.kind === "momentum"
    ? { ...mechanic, source }
    : mechanic;
}

/** Group stacking rows by their source (rows with none fold together). */
function bySource<T extends { source?: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const key = row.source ?? "";
    const group = out.get(key);
    if (group) group.push(row);
    else out.set(key, [row]);
  }
  return out;
}

function byKind<K extends GearMechanic["kind"]>(
  all: readonly GearMechanic[],
  kind: K,
): Array<Extract<GearMechanic, { kind: K }>> {
  return all.filter(
    (m): m is Extract<GearMechanic, { kind: K }> => m.kind === kind,
  );
}

const maxOf = <T>(rows: readonly T[], key: keyof T): number =>
  Math.max(...rows.map((r) => Number(r[key])));

const sumOf = <T>(rows: readonly T[], key: keyof T): number =>
  rows.reduce((n, r) => n + Number(r[key]), 0);

/**
 * Fold the mechanics of every equipped item into one list. Instant effects add
 * their numbers together (thorns, echo chance and power, execute window and
 * bonus, wallbond damage, one aegis charge per item). Flurry and momentum are
 * stacking buffs, so they merge only within one source: each equipped item
 * keeps its own row, stacks and timer, and melee and ranged flurry stay
 * separate on top of that. Timers and the wallbond radius keep their largest
 * value, since a longer window or a wider "near the wall" zone is not a
 * magnitude; the aegis cooldown is the exception and takes the shortest,
 * because every charge of the stack shares that one timer. Echo chance stops at
 * `SPELL_ECHO_CHANCE_CAP` and the execute window at 100%.
 */
export function mergeMechanics(all: readonly GearMechanic[]): GearMechanic[] {
  const out: GearMechanic[] = [];

  const thorns = byKind(all, "thorns");
  if (thorns.length) {
    out.push({ kind: "thorns", flat: sumOf(thorns, "flat") });
  }

  const aegis = byKind(all, "aegis");
  if (aegis.length) {
    out.push({
      kind: "aegis",
      cooldownMs: Math.min(...aegis.map((m) => m.cooldownMs)),
      charges: aegis.reduce((n, m) => n + (m.charges ?? 1), 0),
    });
  }

  const echo = byKind(all, "spellEcho");
  if (echo.length) {
    out.push({
      kind: "spellEcho",
      chancePct: Math.min(SPELL_ECHO_CHANCE_CAP, sumOf(echo, "chancePct")),
      powerPct: sumOf(echo, "powerPct"),
    });
  }

  const execute = byKind(all, "execute");
  if (execute.length) {
    out.push({
      kind: "execute",
      belowPct: Math.min(100, sumOf(execute, "belowPct")),
      bonusPct: sumOf(execute, "bonusPct"),
    });
  }

  const wallbond = byKind(all, "wallbond");
  if (wallbond.length) {
    out.push({
      kind: "wallbond",
      rangeWu: maxOf(wallbond, "rangeWu"),
      damagePct: sumOf(wallbond, "damagePct"),
    });
  }

  for (const [source, rows] of bySource(byKind(all, "momentum"))) {
    out.push({
      kind: "momentum",
      perStackPct: sumOf(rows, "perStackPct"),
      maxStacks: sumOf(rows, "maxStacks"),
      durationMs: maxOf(rows, "durationMs"),
      ...(source ? { source } : {}),
    });
  }

  for (const weapon of WEAPONS) {
    const rows = byKind(all, "flurry").filter((m) => m.weapon === weapon);
    for (const [source, group] of bySource(rows)) {
      out.push({
        kind: "flurry",
        weapon,
        perStackPct: sumOf(group, "perStackPct"),
        maxStacks: sumOf(group, "maxStacks"),
        durationMs: maxOf(group, "durationMs"),
        ...(source ? { source } : {}),
      });
    }
  }

  // Kill effects are instant, so every source adds up like thorns does.
  const killHeal = byKind(all, "killHeal");
  if (killHeal.length) {
    out.push({ kind: "killHeal", healPct: sumOf(killHeal, "healPct") });
  }

  const killRefund = byKind(all, "killRefund");
  if (killRefund.length) {
    out.push({ kind: "killRefund", ms: sumOf(killRefund, "ms") });
  }

  // Conditional damage folds by condition: identical rows add, different
  // conditions stay separate so each is tested against its own state.
  const conditional = byKind(all, "conditionDamage");
  if (conditional.length) {
    const groups = new Map<
      string,
      { condition: AffixCondition; damagePct: number }
    >();
    for (const row of conditional) {
      const key = conditionKey(row.condition);
      const group = groups.get(key);
      if (group) group.damagePct += row.damagePct;
      else {
        groups.set(key, {
          condition: row.condition,
          damagePct: row.damagePct,
        });
      }
    }
    for (const row of groups.values()) {
      out.push({ kind: "conditionDamage", ...row });
    }
  }

  return out;
}

/** Thorns retaliation: flat damage straight back to a melee attacker. */
export function applyThorns(
  attacker: Damageable | undefined,
  flat: number,
): void {
  if (!attacker?.alive || flat <= 0) return;
  applyDamage(attacker, playerThornsHit(flat, "impact"));
}

/**
 * Per-run state of the equipped gear mechanics: weapon-hit / kill stacks,
 * aegis and active-ability timers. Pure timestamps (`now` in ms) so it can be
 * unit-tested without Phaser; `gearRuntime` owns one instance.
 */
export class GearMechanicsRuntime {
  private mechanics: readonly GearMechanic[] = [];
  /** Flurry / momentum / rally stacks, fed by items and talents alike. */
  private buffs = new StackBuffs();
  /** Every active ability the gear grants, each with its own cooldown. */
  private actives: { def: ActiveAbilityDef; readyAt: number }[] = [];
  /** Buff ids fed by each combat event (talents' defs included). */
  private stacking: {
    meleeHit: string[];
    rangedHit: string[];
    kill: string[];
  } = { meleeHit: [], rangedHit: [], kill: [] };
  private now = 0;
  /** Aegis charges available right now. */
  private aegisCharges = 0;
  /** When the charge currently regenerating lands; `NEVER` when full. */
  private aegisRechargeAt = NEVER;
  private nearWall = false;
  private attackSpeedBonusPct = 0;

  /**
   * Replace the equipped mechanics and reset every timer (run start).
   * `extraBuffs` are the same stack behaviours coming from elsewhere (talents);
   * they carry their own ids, so a talent flurry and an item flurry keep
   * separate stacks and timers instead of pooling into one buff.
   */
  configure(
    mechanics: readonly GearMechanic[],
    actives: readonly ActiveAbilityDef[] | null,
    extraBuffs: readonly StackBuffDef[] = [],
  ): void {
    this.mechanics = mergeMechanics(mechanics);
    const defs: StackBuffDef[] = [...extraBuffs];
    for (const m of this.mechanics) {
      if (m.kind !== "flurry" && m.kind !== "momentum") continue;
      defs.push({
        id:
          m.kind === "flurry"
            ? flurryBuffId(m.weapon, m.source)
            : momentumBuffId(m.source),
        perStackPct: m.perStackPct,
        maxStacks: m.maxStacks,
        durationMs: m.durationMs,
        trigger:
          m.kind === "momentum"
            ? "kill"
            : m.weapon === "melee"
              ? "meleeHit"
              : "rangedHit",
      });
    }
    // Every configured buff says which event feeds it, so a talent's flurry or
    // momentum gains stacks next to the items' own instead of replacing them.
    this.stacking = { meleeHit: [], rangedHit: [], kill: [] };
    for (const def of defs) {
      if (def.trigger === undefined || def.trigger === "use") continue;
      this.stacking[def.trigger].push(def.id);
    }
    this.actives = [];
    for (const def of actives ?? []) {
      if (this.actives.some((a) => a.def.id === def.id)) continue;
      this.actives.push({ def, readyAt: 0 });
      defs.push({
        id: rallyBuffId(def.id),
        perStackPct: def.effect.attackSpeedPct,
        maxStacks: 1,
        durationMs: def.effect.durationMs,
        trigger: "use",
      });
    }
    this.buffs.configure(defs);
    this.now = 0;
    // A run starts with the whole shield up: the first `charges` hits are free.
    this.aegisCharges = this.find("aegis")?.charges ?? 0;
    this.aegisRechargeAt = NEVER;
    this.nearWall = false;
    this.attackSpeedBonusPct = 0;
  }

  private find<K extends GearMechanic["kind"]>(
    kind: K,
  ): Extract<GearMechanic, { kind: K }> | undefined {
    return this.mechanics.find(
      (m): m is Extract<GearMechanic, { kind: K }> => m.kind === kind,
    );
  }

  /** Attack speed (percent) from live flurry / momentum / rally stacks. */
  get attackSpeedBonus(): number {
    return this.attackSpeedBonusPct;
  }

  /** Wallbond radius in world units, or 0 when the gear has none. */
  get wallbondRangeWu(): number {
    return this.find("wallbond")?.rangeWu ?? 0;
  }

  /** Advance buff timers. Returns true when the attack-speed total changed. */
  tick(now: number): boolean {
    this.now = now;
    this.buffs.expire(now);
    this.refreshAegis(now);
    return this.updateBonus();
  }

  /**
   * A weapon hit landed: add a stack for that weapon's flurry, once per source
   * (every item and talent granting it keeps its own stack count and timer).
   */
  weaponHit(now: number, weapon: WeaponKind): boolean {
    this.now = now;
    const ids =
      weapon === "melee" ? this.stacking.meleeHit : this.stacking.rangedHit;
    let added = false;
    for (const id of ids) {
      if (this.buffs.add(id, now)) added = true;
    }
    return added ? this.updateBonus() : false;
  }

  /**
   * An enemy died: every momentum source gains a stack on its own timer, and
   * kill-triggered refunds shave the active cooldowns. The kill heal is read by
   * the caller through `killHealPct` (it needs the player to land).
   */
  enemyKilled(now: number): boolean {
    this.now = now;
    let added = false;
    for (const id of this.stacking.kill) {
      if (this.buffs.add(id, now)) added = true;
    }
    const refund = this.find("killRefund");
    if (refund && refund.ms > 0) {
      for (const state of this.actives) {
        state.readyAt = Math.max(now, state.readyAt - refund.ms);
      }
    }
    return added ? this.updateBonus() : false;
  }

  /** Percent of max HP a kill heals (0 = no kill-heal gear). */
  get killHealPct(): number {
    return this.find("killHeal")?.healPct ?? 0;
  }

  /** Live stacks of one buff (tests and the HUD can read it). */
  buffStacks(id: string, now: number): number {
    return this.buffs.stacks(id, now);
  }

  private updateBonus(): boolean {
    const next = this.buffs.totalPct(this.now);
    if (next === this.attackSpeedBonusPct) return false;
    this.attackSpeedBonusPct = next;
    return true;
  }

  /**
   * A hit landed on the player. Each aegis charge is spent on one hit and starts
   * regenerating the moment it is used; a regenerated charge comes back after
   * `cooldownMs` and, if the shield is still short, the next one starts charging
   * immediately. Nothing about being hit (or blocked) slows this down, so the
   * cycle is purely the authored timers. Thorns is returned for the caller to
   * apply — it fires even when the hit is blocked.
   */
  playerHit(now: number): PlayerHitOutcome {
    const aegis = this.find("aegis");
    this.refreshAegis(now);
    let blocked = false;
    if (aegis && this.aegisCharges > 0) {
      this.aegisCharges -= 1;
      blocked = true;
      // Spending the first missing charge starts the recharge right away.
      if (this.aegisRechargeAt === NEVER) {
        this.aegisRechargeAt = now + aegis.cooldownMs;
      }
    }
    return { blocked, thorns: this.find("thorns")?.flat ?? 0 };
  }

  /**
   * Regenerate every aegis charge whose timer has passed, back to back: each
   * charge needs `cooldownMs`, counting from the moment the previous one landed
   * (or from the moment it was spent, for the first). Called on hits and on the
   * frame tick, so charges come back while idle too.
   */
  private refreshAegis(now: number): void {
    const aegis = this.find("aegis");
    if (!aegis) return;
    const max = aegis.charges ?? 1;
    if (this.aegisCharges >= max) {
      this.aegisRechargeAt = NEVER;
      return;
    }
    if (this.aegisRechargeAt === NEVER) {
      this.aegisRechargeAt = now + aegis.cooldownMs;
      return;
    }
    if (now < this.aegisRechargeAt) return;
    // Catch up on whole cooldowns at once (a long frame / long idle), and keep the
    // leftover offset so the next charge is not delayed by the overshoot.
    const restored =
      1 + Math.floor((now - this.aegisRechargeAt) / aegis.cooldownMs);
    this.aegisCharges = Math.min(max, this.aegisCharges + restored);
    this.aegisRechargeAt =
      this.aegisCharges >= max
        ? NEVER
        : this.aegisRechargeAt + restored * aegis.cooldownMs;
  }

  /**
   * Damage multiplier for a hit the player deals (`execute`, `wallbond`,
   * conditional rows). `ctx` carries the live player HP; the target's HP and
   * the wall proximity come from the hit and this runtime.
   */
  damageDealtMult(
    target: Damageable,
    hit: DamageHit,
    ctx: ConditionContext = {},
  ): number {
    // A trap's numbers are its own: it never rides the player's execute,
    // wallbond or conditional multipliers. Thorns does, like every other hit
    // the player deals.
    if (target.team !== "enemy" || hit.cause === "structure") {
      return 1;
    }
    let mult = 1;
    const conditions: ConditionContext = {
      playerHpPct: ctx.playerHpPct,
      targetHpPct:
        target.maxHp > 0 ? (target.hp / target.maxHp) * 100 : ctx.targetHpPct,
      nearWall: ctx.nearWall ?? this.nearWall,
    };
    for (const m of this.mechanics) {
      if (m.kind !== "conditionDamage") continue;
      if (matchesCondition(m.condition, conditions)) {
        mult *= 1 + m.damagePct / 100;
      }
    }
    const bond = this.find("wallbond");
    if (this.nearWall && bond) mult *= 1 + bond.damagePct / 100;
    const execute = this.find("execute");
    if (
      execute &&
      target.maxHp > 0 &&
      target.hp / target.maxHp <= execute.belowPct / 100
    ) {
      mult *= 1 + execute.bonusPct / 100;
    }
    return mult;
  }

  setNearWall(near: boolean): void {
    this.nearWall = near;
  }

  /** Merged spell-echo chance and power from gear (null when none). */
  spellEchoStats(): { chancePct: number; powerPct: number } | null {
    const echo = this.find("spellEcho");
    return echo ? { chancePct: echo.chancePct, powerPct: echo.powerPct } : null;
  }

  /** Every active ability the gear grants, in equip order (deduplicated). */
  get activeAbilities(): readonly ActiveAbilityDef[] {
    return this.actives.map((a) => a.def);
  }

  /** Milliseconds until `abilityId` (the first active by default) is ready. */
  activeCooldownRemaining(now: number, abilityId?: string): number {
    const state = this.findActive(abilityId);
    return state ? Math.max(0, state.readyAt - now) : 0;
  }

  /** Make every active ability ready now (Stutter). */
  resetActiveCooldown(): void {
    for (const state of this.actives) state.readyAt = 0;
  }

  private findActive(
    abilityId?: string,
  ): { def: ActiveAbilityDef; readyAt: number } | undefined {
    return abilityId === undefined
      ? this.actives[0]
      : this.actives.find((a) => a.def.id === abilityId);
  }

  /**
   * Use one active ability (`abilityId`, or the first), healing `player` and
   * buffing attack speed. Each ability has its own cooldown.
   */
  useActive(
    now: number,
    player: Damageable,
    abilityId?: string,
  ): RallyResult | null {
    const state = this.findActive(abilityId);
    if (!state || now < state.readyAt) return null;
    const def = state.def;
    state.readyAt = now + def.cooldownMs;
    const e = def.effect;
    const healed = Math.max(
      0,
      Math.min(
        Math.round((player.maxHp * e.healPct) / 100),
        player.maxHp - player.hp,
      ),
    );
    if (healed > 0) {
      player.hp += healed;
      player.onHealed?.(healed);
    }
    this.now = now;
    this.buffs.add(rallyBuffId(def.id), now);
    this.updateBonus();
    return {
      healed,
      attackSpeedPct: e.attackSpeedPct,
      durationMs: e.durationMs,
    };
  }
}
