import { applyDamage, type Damageable } from "../combat/rules/DamageSystem";
import type { ActiveAbilityDef, GearMechanic } from "./gearTypes";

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

type BuffId = "flurry" | "momentum" | "rally";

type TimedBuff = {
  id: BuffId;
  perStackPct: number;
  maxStacks: number;
  durationMs: number;
  stacks: number;
  expiresAt: number;
};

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
 * Fold the mechanics of every equipped item into one list. Values stack: two
 * items with the same mechanic add their numbers together (thorns, echo
 * chance and power, execute window and bonus, wallbond damage, flurry /
 * momentum per-stack and stacks, aegis charges). Timers and the wallbond radius
 * keep their largest value, since a longer window or a wider "near the wall"
 * zone is not a magnitude; the aegis cooldown is the exception and takes the
 * shortest, because every charge of the stack shares that one timer. Echo
 * chance and execute window stop at 100%.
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
      chancePct: Math.min(100, sumOf(echo, "chancePct")),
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

  for (const kind of ["momentum", "flurry"] as const) {
    const rows = byKind(all, kind);
    if (rows.length === 0) continue;
    out.push({
      kind,
      perStackPct: sumOf(rows, "perStackPct"),
      maxStacks: sumOf(rows, "maxStacks"),
      durationMs: maxOf(rows, "durationMs"),
    });
  }

  return out;
}

/** Thorns retaliation: flat damage straight back to a melee attacker. */
export function applyThorns(
  attacker: Damageable | undefined,
  flat: number,
): void {
  if (!attacker?.alive || flat <= 0) return;
  applyDamage(attacker, flat, "physical", "thorns");
}

/**
 * Per-run state of the equipped gear mechanics: weapon-hit / kill stacks,
 * aegis and active-ability timers. Pure timestamps (`now` in ms) so it can be
 * unit-tested without Phaser; `gearRuntime` owns one instance.
 */
export class GearMechanicsRuntime {
  private mechanics: readonly GearMechanic[] = [];
  private buffDefs: TimedBuff[] = [];
  private buffs: TimedBuff[] = [];
  private active: ActiveAbilityDef | null = null;
  private activeReadyAt = 0;
  /** Aegis charges available right now. */
  private aegisCharges = 0;
  /** When the charge currently regenerating lands; `NEVER` when full. */
  private aegisRechargeAt = NEVER;
  private nearWall = false;
  private attackSpeedBonusPct = 0;

  /** Replace the equipped mechanics and reset every timer (run start). */
  configure(
    mechanics: readonly GearMechanic[],
    active: ActiveAbilityDef | null,
  ): void {
    this.mechanics = mergeMechanics(mechanics);
    this.buffDefs = [];
    for (const kind of ["flurry", "momentum"] as const) {
      const m = this.find(kind);
      if (!m) continue;
      this.buffDefs.push({
        id: kind,
        perStackPct: m.perStackPct,
        maxStacks: m.maxStacks,
        durationMs: m.durationMs,
        stacks: 0,
        expiresAt: 0,
      });
    }
    this.buffs = [];
    this.active = active;
    this.activeReadyAt = 0;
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
    this.refreshAegis(now);
    this.prune(now);
    return this.updateBonus();
  }

  /** A weapon (melee or ranged) hit: add a flurry stack. */
  weaponHit(now: number): boolean {
    return this.addStack("flurry", now);
  }

  /** An enemy died from player damage: add a momentum stack. */
  enemyKilled(now: number): boolean {
    return this.addStack("momentum", now);
  }

  private addStack(id: BuffId, now: number): boolean {
    const def = this.buffDefs.find((b) => b.id === id);
    if (!def) return false;
    this.prune(now);
    const live = this.buffs.find((b) => b.id === id);
    if (live) {
      live.stacks = Math.min(live.maxStacks, live.stacks + 1);
      live.expiresAt = now + live.durationMs;
    } else {
      this.buffs.push({
        ...def,
        stacks: 1,
        expiresAt: now + def.durationMs,
      });
    }
    return this.updateBonus();
  }

  private prune(now: number): void {
    if (this.buffs.length === 0) return;
    this.buffs = this.buffs.filter((b) => now < b.expiresAt);
  }

  private updateBonus(): boolean {
    const next = this.buffs.reduce((n, b) => n + b.stacks * b.perStackPct, 0);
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

  /** Damage multiplier for a hit the player deals (`execute`, `wallbond`). */
  damageDealtMult(target: Damageable, source?: string): number {
    if (
      target.team !== "enemy" ||
      source === "thorns" ||
      source === "structure"
    ) {
      return 1;
    }
    let mult = 1;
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

  /** Power percent for a spell echo this cast, or 0 for no echo. */
  spellEchoPowerPct(rng: () => number): number {
    const echo = this.find("spellEcho");
    if (!echo || echo.chancePct <= 0) return 0;
    return rng() * 100 < echo.chancePct ? echo.powerPct : 0;
  }

  get activeAbility(): ActiveAbilityDef | null {
    return this.active;
  }

  activeCooldownRemaining(now: number): number {
    return Math.max(0, this.activeReadyAt - now);
  }

  /** Use the equipped active ability, healing `player` and buffing attack speed. */
  useActive(now: number, player: Damageable): RallyResult | null {
    const def = this.active;
    if (!def || now < this.activeReadyAt) return null;
    this.activeReadyAt = now + def.cooldownMs;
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
    this.buffs = this.buffs.filter((b) => b.id !== "rally");
    this.buffs.push({
      id: "rally",
      perStackPct: e.attackSpeedPct,
      maxStacks: 1,
      durationMs: e.durationMs,
      stacks: 1,
      expiresAt: now + e.durationMs,
    });
    this.updateBonus();
    return {
      healed,
      attackSpeedPct: e.attackSpeedPct,
      durationMs: e.durationMs,
    };
  }
}
