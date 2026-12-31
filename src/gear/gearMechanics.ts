import {
  applyDamage,
  playerThornsHit,
  type DamageHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import {
  STACK_BUFF_LOOKS,
  StackBuffs,
  type LiveStackBuff,
  type StackBuffDef,
} from "../combat/rules/stackBuffs";
import {
  conditionKey,
  matchesCondition,
  type ConditionContext,
} from "./affixConditions";
import type { DamageType } from "../combat/rules/DamageSystem";
import type {
  ActiveAbilityDef,
  AffixCondition,
  GearEffectHost,
  GearMechanic,
  ThermalShockElement,
  WeaponKind,
} from "./gearTypes";

/** Result of a hit on the player after aegis / thorns are applied. */
export type PlayerHitOutcome = {
  /** The hit is ignored (aegis). */
  blocked: boolean;
  /** Flat damage to deal back to a melee attacker (0 = no thorns). */
  thorns: number;
};

/** Live state of the gear mechanics the HUD strip reports. */
export type GearHudWindows = {
  /** Aegis charges, with `rechargeMs` 0 while the shield is full. */
  aegis: {
    charges: number;
    maxCharges: number;
    cooldownMs: number;
    rechargeMs: number;
  } | null;
  /** Banked riposte charges while their counter window is open. */
  riposte: {
    charges: number;
    maxCharges: number;
    bonusPct: number;
    remainingMs: number;
    durationMs: number;
  } | null;
  /** A timed thermal-shock damage window, when one is open. */
  thermalShock: {
    bonusPct: number;
    remainingMs: number;
    durationMs: number;
  } | null;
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

const minOf = <T>(rows: readonly T[], key: keyof T): number =>
  Math.min(...rows.map((r) => Number(r[key])));

const sumOf = <T>(rows: readonly T[], key: keyof T): number =>
  rows.reduce((n, r) => n + Number(r[key]), 0);

/** Thermal shock rows add per element: fire and frost reactions stay separate. */
function mergeThermalShock(all: readonly GearMechanic[]): GearMechanic[] {
  type Row = {
    damageType: ThermalShockElement;
    bonusPct: number;
    stunMs: number;
    cooldownMs: number;
    buffMs?: number;
  };
  const groups = new Map<ThermalShockElement, Row>();
  /** Longest window wins; a row without one keeps the other row's window. */
  const longest = (a?: number, b?: number): number | undefined => {
    if (a === undefined) return b;
    if (b === undefined) return a;
    return Math.max(a, b);
  };
  for (const m of byKind(all, "thermalShock")) {
    const row = groups.get(m.damageType);
    if (row) {
      row.bonusPct += m.bonusPct;
      row.stunMs = Math.max(row.stunMs, m.stunMs);
      row.cooldownMs = Math.min(row.cooldownMs, m.cooldownMs);
      const window = longest(row.buffMs, m.buffMs);
      if (window !== undefined) row.buffMs = window;
    } else {
      groups.set(m.damageType, {
        damageType: m.damageType,
        bonusPct: m.bonusPct,
        stunMs: m.stunMs,
        cooldownMs: m.cooldownMs,
        ...(m.buffMs === undefined ? {} : { buffMs: m.buffMs }),
      });
    }
  }
  return [...groups.values()].map((row) => ({
    kind: "thermalShock" as const,
    ...row,
  }));
}

/** Stormchain rows add per damage type; fastest meter, widest reach, most jumps. */
function mergeStormchain(all: readonly GearMechanic[]): GearMechanic[] {
  const rows = byKind(all, "stormchain");
  const types = new Set(rows.map((m) => m.damageType));
  return [...types].map((damageType) => {
    const group = rows.filter((m) => m.damageType === damageType);
    return {
      kind: "stormchain" as const,
      damageType,
      damage: sumOf(group, "damage"),
      everyHits: minOf(group, "everyHits"),
      jumps: maxOf(group, "jumps"),
      rangeWu: maxOf(group, "rangeWu"),
    };
  });
}

/** Riposte rows pool charges and bonus; the longest window wins. */
function mergeRiposte(all: readonly GearMechanic[]): GearMechanic[] {
  const rows = byKind(all, "riposte");
  if (rows.length === 0) return [];
  return [
    {
      kind: "riposte",
      charges: sumOf(rows, "charges"),
      bonusPct: sumOf(rows, "bonusPct"),
      durationMs: maxOf(rows, "durationMs"),
    },
  ];
}

/** Soulflare rows add their blast per element; shortest cooldown, widest radius. */
function mergeSoulflare(all: readonly GearMechanic[]): GearMechanic[] {
  const rows = byKind(all, "soulflare");
  const types = new Set(rows.map((m) => m.damageType));
  return [...types].map((damageType: DamageType) => {
    const group = rows.filter((m) => m.damageType === damageType);
    return {
      kind: "soulflare" as const,
      damageType,
      damagePctMaxHp: sumOf(group, "damagePctMaxHp"),
      radiusWu: maxOf(group, "radiusWu"),
      cooldownMs: minOf(group, "cooldownMs"),
    };
  });
}

/** Arc-aura rows add damage per element; fastest pulse, widest reach. */
function mergeArcAura(all: readonly GearMechanic[]): GearMechanic[] {
  const rows = byKind(all, "arcAura");
  const types = new Set(rows.map((m) => m.damageType));
  return [...types].map((damageType: DamageType) => {
    const group = rows.filter((m) => m.damageType === damageType);
    return {
      kind: "arcAura" as const,
      damageType,
      damage: sumOf(group, "damage"),
      intervalMs: minOf(group, "intervalMs"),
      radiusWu: maxOf(group, "radiusWu"),
    };
  });
}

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

  // Reaction / trigger mechanics are one merged row per element.
  out.push(
    ...mergeThermalShock(all),
    ...mergeStormchain(all),
    ...mergeRiposte(all),
    ...mergeSoulflare(all),
    ...mergeArcAura(all),
  );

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
  /** Scene surface for the reaction / trigger mechanics (null in tests). */
  private host: GearEffectHost | null = null;
  /** Weapon hits counted toward the next stormchain arc. */
  private weaponHitCount = 0;
  /** Banked riposte charges and when the window they opened closes. */
  private riposteCharges = 0;
  private riposteEndsAt = 0;
  /** Next arc-aura pulse. */
  private auraNextAt = 0;
  /** When the next soulflare detonation is allowed. */
  private soulflareReadyAt = 0;
  /** Per-enemy cooldown of a thermal-shock reaction. */
  private thermalReadyAt = new Map<string, number>();
  /** Extra damage a fire reaction's window holds, and when that window ends. */
  private thermalBuffPct = 0;
  private thermalBuffEndsAt = 0;
  private thermalBuffDurationMs = 0;

  /** Give the reaction mechanics a scene to read and act on (survives configure). */
  setEffectHost(host: GearEffectHost | null): void {
    this.host = host;
  }

  /** The scene surface the reaction mechanics use, if one is installed. */
  get effectHost(): GearEffectHost | null {
    return this.host;
  }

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
        look:
          m.kind === "momentum"
            ? STACK_BUFF_LOOKS.momentum
            : STACK_BUFF_LOOKS.flurry,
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
        look: { ...STACK_BUFF_LOOKS.rally, label: def.name },
      });
    }
    this.buffs.configure(defs);
    this.now = 0;
    // A run starts with the whole shield up: the first `charges` hits are free.
    this.aegisCharges = this.find("aegis")?.charges ?? 0;
    this.aegisRechargeAt = NEVER;
    this.nearWall = false;
    this.attackSpeedBonusPct = 0;
    this.weaponHitCount = 0;
    this.riposteCharges = 0;
    this.riposteEndsAt = 0;
    this.auraNextAt = 0;
    this.soulflareReadyAt = 0;
    this.thermalReadyAt.clear();
    this.thermalBuffPct = 0;
    this.thermalBuffEndsAt = 0;
    this.thermalBuffDurationMs = 0;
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
    this.pulseArcAura(now);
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
    // Every id here came from the same defs `configure` installed, so `add`
    // always takes it.
    for (const id of ids) this.buffs.add(id, now);
    return ids.length > 0 ? this.updateBonus() : false;
  }

  /**
   * Count this weapon hit toward the stormchain meter. Returns the arc to
   * resolve when the meter fills, then starts counting again from zero.
   */
  consumeStormchain(now: number): {
    damage: number;
    jumps: number;
    rangeWu: number;
    damageType: DamageType;
  } | null {
    const chain = this.find("stormchain");
    if (!chain) return null;
    this.now = now;
    this.weaponHitCount += 1;
    if (this.weaponHitCount < chain.everyHits) return null;
    this.weaponHitCount = 0;
    return {
      damage: chain.damage,
      jumps: chain.jumps,
      rangeWu: chain.rangeWu,
      damageType: chain.damageType,
    };
  }

  /**
   * Consume the kill-detonation window if it is ready, returning the blast the
   * caller should land at the victim's position. One kill per cooldown.
   */
  consumeSoulflare(now: number): {
    damagePctMaxHp: number;
    radiusWu: number;
    damageType: DamageType;
  } | null {
    const flare = this.find("soulflare");
    if (!flare || now < this.soulflareReadyAt) return null;
    this.soulflareReadyAt = now + flare.cooldownMs;
    return {
      damagePctMaxHp: flare.damagePctMaxHp,
      radiusWu: flare.radiusWu,
      damageType: flare.damageType,
    };
  }

  /** Damage every enemy around the player when the aura's interval elapses. */
  private pulseArcAura(now: number): void {
    const aura = this.find("arcAura");
    if (!aura || !this.host) return;
    if (this.auraNextAt === 0) {
      this.auraNextAt = now + aura.intervalMs;
      return;
    }
    if (now < this.auraNextAt) return;
    this.auraNextAt = now + aura.intervalMs;
    const pos = this.host.playerPosition();
    if (!pos) return;
    const ids = this.host.enemiesNear(
      pos.x,
      pos.y,
      aura.radiusWu,
      Number.POSITIVE_INFINITY,
    );
    for (const id of ids)
      this.host.damageEnemy(id, aura.damage, aura.damageType);
    // Feedback is unconditional: an idle pulse still shows its reach.
    this.host.showAuraPulse(pos.x, pos.y, aura.radiusWu, aura.damageType);
  }

  /**
   * An enemy died: every momentum source gains a stack on its own timer, and
   * kill-triggered refunds shave the active cooldowns. The kill heal is read by
   * the caller through `killHealPct` (it needs the player to land).
   */
  enemyKilled(now: number): boolean {
    this.now = now;
    for (const id of this.stacking.kill) this.buffs.add(id, now);
    const refund = this.find("killRefund");
    if (refund && refund.ms > 0) {
      for (const state of this.actives) {
        state.readyAt = Math.max(now, state.readyAt - refund.ms);
      }
    }
    return this.stacking.kill.length > 0 ? this.updateBonus() : false;
  }

  /** Percent of max HP a kill heals (0 = no kill-heal gear). */
  get killHealPct(): number {
    return this.find("killHeal")?.healPct ?? 0;
  }

  /** Live stacks of one buff (tests and the HUD can read it). */
  buffStacks(id: string, now: number): number {
    return this.buffs.stacks(id, now);
  }

  /** Every live stack buff (flurry, momentum, rally) for the HUD. */
  liveStackBuffs(now: number): LiveStackBuff[] {
    return this.buffs.liveBuffs(now);
  }

  /** Configured stack-buff defs (look, trigger, values), in installed order. */
  stackBuffDefs(): StackBuffDef[] {
    return this.buffs.allDefs();
  }

  /** Live aegis, riposte and thermal-shock state for the HUD strip. */
  hudWindows(now: number): GearHudWindows {
    this.refreshAegis(now);
    const aegis = this.find("aegis");
    let aegisWindow: GearHudWindows["aegis"] = null;
    if (aegis) {
      // `mergeMechanics` always fills the charge count.
      const maxCharges = aegis.charges!;
      aegisWindow = {
        charges: this.aegisCharges,
        maxCharges,
        cooldownMs: aegis.cooldownMs,
        rechargeMs:
          this.aegisCharges < maxCharges
            ? Math.max(0, this.aegisRechargeAt - now)
            : 0,
      };
    }
    const riposte = this.find("riposte");
    const riposteWindow =
      riposte && this.riposteCharges > 0 && now <= this.riposteEndsAt
        ? {
            charges: this.riposteCharges,
            maxCharges: riposte.charges,
            bonusPct: riposte.bonusPct,
            remainingMs: this.riposteEndsAt - now,
            durationMs: riposte.durationMs,
          }
        : null;
    const thermalWindow =
      this.thermalBuffEndsAt > now && this.thermalBuffPct > 0
        ? {
            bonusPct: this.thermalBuffPct,
            remainingMs: this.thermalBuffEndsAt - now,
            durationMs: this.thermalBuffDurationMs,
          }
        : null;
    return {
      aegis: aegisWindow,
      riposte: riposteWindow,
      thermalShock: thermalWindow,
    };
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
    this.now = now;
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
    // Riposte banks a counter-attack window on a hit taken (blocked counts).
    const riposte = this.find("riposte");
    if (riposte) {
      this.riposteCharges = Math.min(riposte.charges, this.riposteCharges + 1);
      this.riposteEndsAt = now + riposte.durationMs;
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
    // `mergeMechanics` always fills the charge count.
    const max = aegis.charges!;
    if (this.aegisCharges >= max) {
      this.aegisRechargeAt = NEVER;
      return;
    }
    // A missing charge always has its timer running (`playerHit` starts it).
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
    mult *= this.reactionMult(target, hit);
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

  /**
   * The two hit-time reactions: thermal shock (a hit into the opposite element
   * state) and riposte (a weapon hit spending a banked counter). Both only
   * ever touch a hit the player dealt to an enemy. A thermal-shock row with a
   * `buffMs` window holds its `bonusPct` on every hit for that long instead of
   * boosting only the reacting hit: for fire that hit is usually a small DoT
   * tick, so the number would otherwise go almost nowhere.
   */
  private reactionMult(target: Damageable, hit: DamageHit): number {
    let mult =
      this.now < this.thermalBuffEndsAt ? 1 + this.thermalBuffPct / 100 : 1;
    const host = this.host;
    for (const m of byKind(this.mechanics, "thermalShock")) {
      if (!host || hit.cause === "thorns") continue;
      if (hit.type !== m.damageType) continue;
      if ((this.thermalReadyAt.get(target.id) ?? 0) > this.now) continue;
      const reacts =
        m.damageType === "fire"
          ? host.isChilled(target.id)
          : host.isBurning(target.id);
      if (!reacts) continue;
      host.applyStun(target.id, m.stunMs);
      this.thermalReadyAt.set(target.id, this.now + m.cooldownMs);
      if (m.buffMs === undefined) {
        mult *= 1 + m.bonusPct / 100;
      } else {
        this.thermalBuffPct = m.bonusPct;
        this.thermalBuffDurationMs = m.buffMs;
        this.thermalBuffEndsAt = this.now + m.buffMs;
      }
    }
    const riposte = this.find("riposte");
    if (
      riposte &&
      hit.cause === "weapon" &&
      this.riposteCharges > 0 &&
      this.now <= this.riposteEndsAt
    ) {
      this.riposteCharges -= 1;
      mult *= 1 + riposte.bonusPct / 100;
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
