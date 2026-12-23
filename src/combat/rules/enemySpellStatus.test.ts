import { afterEach, describe, expect, it, vi } from "vitest";
import { setTalentHooks } from "./talentHooks";
import {
  applyDamage,
  playerSpellHit,
  type DamageCause,
  type Damageable,
  type DamageType,
} from "./DamageSystem";
import { EnemySpellStatusMap } from "./enemySpellStatus";
import { useTuning } from "../../test/tuningFixture";

// 250 ms DoT ticks: the arithmetic below is written for that, not the shipped value.
useTuning("gameplay", { combat: { dotTickMs: 250 } });

describe("EnemySpellStatusMap", () => {
  it("raises damage taken while a curse holds and drops it after", () => {
    const m = new EnemySpellStatusMap();
    expect(m.curseDamageTakenMult("e1")).toBe(1);
    expect(m.isCursed("e1")).toBe(false);
    m.applyCurse("e1", 25, 1000);
    expect(m.isCursed("e1")).toBe(true);
    expect(m.curseDamageTakenMult("e1")).toBeCloseTo(1.25);
    m.tick(1000);
    expect(m.curseDamageTakenMult("e1")).toBe(1);
  });

  it("keeps the strongest curse and the longest timer", () => {
    const m = new EnemySpellStatusMap();
    m.applyCurse("e1", 25, 1000);
    m.applyCurse("e1", 10, 5000);
    expect(m.curseDamageTakenMult("e1")).toBeCloseTo(1.25);
    m.tick(2000);
    expect(m.curseDamageTakenMult("e1")).toBeCloseTo(1.25);
    m.tick(3000);
    expect(m.curseDamageTakenMult("e1")).toBe(1);
  });

  it("keeps the strongest brittle and the longest timer", () => {
    const m = new EnemySpellStatusMap();
    m.applyBrittle("e1", 10, 1000);
    m.applyBrittle("e1", 5, 5000);
    expect(m.brittleDamageTakenMult("e1", "fire")).toBeCloseTo(1.1);
    m.tick(2000);
    expect(m.brittleDamageTakenMult("e1", "fire")).toBeCloseTo(1.1);
    m.tick(3000);
    expect(m.brittleDamageTakenMult("e1", "fire")).toBe(1);
  });

  it("raises non-frost damage while brittle holds and ignores frost hits", () => {
    const m = new EnemySpellStatusMap();
    expect(m.brittleDamageTakenMult("e1", "fire")).toBe(1);
    m.applyBrittle("e1", 10, 1000);
    expect(m.isBrittle("e1")).toBe(true);
    expect(m.brittleDamageTakenMult("e1", "frost")).toBe(1);
    expect(m.brittleDamageTakenMult("e1", "fire")).toBeCloseTo(1.1);
    m.tick(1000);
    expect(m.brittleDamageTakenMult("e1", "fire")).toBe(1);
  });

  it("tracks stun duration independently from root", () => {
    const m = new EnemySpellStatusMap();
    m.applyStun("e1", 800);
    expect(m.isStunned("e1")).toBe(true);
    expect(m.isRooted("e1")).toBe(false);
    m.tick(900);
    expect(m.isStunned("e1")).toBe(false);
  });

  it("reports the stun time left, and zero once it ends", () => {
    const m = new EnemySpellStatusMap();
    m.applyStun("e1", 800);
    expect(m.stunRemainingMs("e1")).toBeGreaterThan(0);
    m.tick(900);
    expect(m.stunRemainingMs("e1")).toBe(0);
    expect(m.stunRemainingMs("nobody")).toBe(0);
  });

  it("reports the states a thermal shock reacts to", () => {
    const m = new EnemySpellStatusMap();
    // No status: neither state.
    expect(m.isChilled("e1")).toBe(false);
    expect(m.isBurning("e1")).toBe(false);
    // A live slow or a root is chilled; either one is enough.
    m.applySlow("e1", 0.4, 1000);
    expect(m.isChilled("e1")).toBe(true);
    m.applyRoot("e2", 500);
    expect(m.isChilled("e2")).toBe(true);
    // Only a fire DoT burns; another element's DoT does not.
    m.applyDot("e1", 20, 2000, "fire");
    expect(m.isBurning("e1")).toBe(true);
    m.applyDot("e3", 20, 2000, "frost");
    expect(m.isBurning("e3")).toBe(false);
  });

  it("extends stun when re-applied", () => {
    const m = new EnemySpellStatusMap();
    m.applyStun("e1", 500);
    m.applyStun("e1", 700);
    m.tick(600);
    expect(m.isStunned("e1")).toBe(true);
    m.tick(200);
    expect(m.isStunned("e1")).toBe(false);
  });

  it("applies slow multiplier while slow is active", () => {
    const m = new EnemySpellStatusMap();
    m.applySlow("e1", 0.4, 1000);
    expect(m.moveSpeedMultiplier("e1")).toBeCloseTo(0.6);
    m.tick(500);
    expect(m.moveSpeedMultiplier("e1")).toBeCloseTo(0.6);
    m.tick(600);
    expect(m.moveSpeedMultiplier("e1")).toBe(1);
  });

  it("fires onDamaged once per DOT tick with stored type", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 2000, "fire");
    const onDamaged = vi.fn();
    const damageable: Damageable = {
      id: "e1",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
      onDamaged,
    };
    m.tick(250, (enemyId, amount, damageType) => {
      expect(enemyId).toBe("e1");
      applyDamage(damageable, playerSpellHit(amount, damageType, "dot"));
    });
    expect(onDamaged).toHaveBeenCalledTimes(1);
    expect(onDamaged).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ type: "fire", cause: "spell" }),
    );
  });

  it("stacks one DOT per source and credits each tick to it", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 2000, "fire", "combustion");
    m.applyDot("e1", 8, 3000, "fire", "proc");
    const ticks: Array<{ amount: number; source: string | undefined }> = [];
    m.tick(250, (_id, amount, _flavor, source) =>
      ticks.push({ amount, source }),
    );
    expect(ticks).toEqual([
      { amount: 5, source: "combustion" },
      { amount: 2, source: "proc" },
    ]);
    // A third source stacks again instead of replacing the other two.
    m.applyDot("e1", 30, 2000, "fire", "flamestrike");
    ticks.length = 0;
    m.tick(250, (_id, amount, _flavor, source) =>
      ticks.push({ amount, source }),
    );
    expect(ticks).toEqual([
      { amount: 5, source: "combustion" },
      { amount: 2, source: "proc" },
      { amount: 7.5, source: "flamestrike" },
    ]);
    const onDamaged = vi.fn();
    m.applyDotTickToDamageable("e1", {
      id: "e1",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
      onDamaged,
    });
    expect(onDamaged).toHaveBeenCalledTimes(3);
    expect(onDamaged).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ type: "fire", sourceId: "combustion" }),
    );
  });

  it("refreshes one spell's own DOT instead of stacking it with itself", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 1000, "fire", "fire_bolt");
    m.applyDot("e1", 20, 2000, "fire", "fire_bolt");
    const ticks: number[] = [];
    m.tick(250, (_id, amount) => ticks.push(amount));
    expect(ticks).toEqual([5]);
    // The recast extended the window instead of adding a second instance.
    m.tick(1000, () => undefined);
    expect(m.isBurning("e1")).toBe(true);
    m.tick(1000, () => undefined);
    expect(m.isBurning("e1")).toBe(false);
  });

  it("stacks a weaker proc DOT beside the spell's burn, each on its own tick", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 2000, "fire", "flamestrike", "spell");
    m.applyDot("e1", 5, 4000, "impact", "proc", "proc");
    const ticks: Array<{
      amount: number;
      damageType: DamageType;
      source: string | undefined;
      cause: DamageCause | undefined;
    }> = [];
    m.tick(250, (_id, amount, damageType, source, cause) => {
      ticks.push({ amount, damageType, source, cause });
    });
    expect(ticks).toEqual([
      {
        amount: 5,
        damageType: "fire",
        source: "flamestrike",
        cause: "spell",
      },
      { amount: 1.25, damageType: "impact", source: "proc", cause: "proc" },
    ]);
  });

  it("keeps a stronger proc DOT beside the spell's burn, not in place of it", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 4000, "fire", "flamestrike", "spell");
    m.applyDot("e1", 30, 2000, "impact", "proc", "proc");
    const ticks: Array<{
      damageType: DamageType;
      source: string | undefined;
      cause: DamageCause | undefined;
    }> = [];
    m.tick(250, (_id, _amount, damageType, source, cause) => {
      ticks.push({ damageType, source, cause });
    });
    expect(ticks).toEqual([
      { damageType: "fire", source: "flamestrike", cause: "spell" },
      { damageType: "impact", source: "proc", cause: "proc" },
    ]);
  });

  it("clears a finished DOT after the last tick", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 200, "fire");
    const hits: number[] = [];
    m.tick(250, (_id, amount) => {
      hits.push(amount);
    });
    expect(hits.length).toBeGreaterThan(0);
    expect(m.moveSpeedMultiplier("e1")).toBe(1);
  });
});

describe("bleeds", () => {
  type Tick = {
    amount: number;
    damageType: DamageType;
    source: string | undefined;
    cause: DamageCause | undefined;
  };

  function collect(m: EnemySpellStatusMap, deltaMs: number): Tick[] {
    const ticks: Tick[] = [];
    m.tick(deltaMs, (_id, amount, damageType, source, cause) => {
      ticks.push({ amount, damageType, source, cause });
    });
    return ticks;
  }

  it("ticks beside a fire DOT instead of replacing it", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 2000, "fire", "flamestrike", "spell");
    // Far stronger DPS: on the shared elemental slot this used to take the
    // tick, retype it slashing, and silently end the burn.
    m.applyBleed("e1", 60, 1000, "gamblers_edge_bleed");
    expect(m.isBurning("e1")).toBe(true);
    expect(collect(m, 250)).toEqual([
      {
        amount: 5,
        damageType: "fire",
        source: "flamestrike",
        cause: "spell",
      },
      {
        amount: 15,
        damageType: "slashing",
        source: "gamblers_edge_bleed",
        cause: "talent",
      },
    ]);
    // The burn outlives the short bleed, still fire and still credited to it.
    m.tick(1000, () => undefined);
    expect(m.isBurning("e1")).toBe(true);
  });

  it("ends on its own window while the burn keeps ticking", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 4, 4000, "fire", "combustion");
    m.applyBleed("e1", 100, 250, "gamblers_edge_bleed");
    expect(collect(m, 250).map((t) => t.damageType)).toEqual([
      "fire",
      "slashing",
    ]);
    expect(collect(m, 250).map((t) => t.damageType)).toEqual(["fire"]);
    expect(m.isBurning("e1")).toBe(true);
  });

  it("never reads as burning on its own", () => {
    const m = new EnemySpellStatusMap();
    m.applyBleed("e1", 50, 1000, "gamblers_edge_bleed");
    expect(m.isBurning("e1")).toBe(false);
    expect(collect(m, 250)).toEqual([
      {
        amount: 12.5,
        damageType: "slashing",
        source: "gamblers_edge_bleed",
        cause: "talent",
      },
    ]);
    expect(m.isBurning("e1")).toBe(false);
  });

  it("ignores a bleed with no damage or no window", () => {
    const m = new EnemySpellStatusMap();
    m.applyBleed("e1", 0, 1000, "gamblers_edge_bleed");
    m.applyBleed("e1", 50, 0, "gamblers_edge_bleed");
    expect(collect(m, 250)).toEqual([]);
  });

  it("keeps the strongest bleed and the source that owns it", () => {
    const m = new EnemySpellStatusMap();
    m.applyBleed("e1", 40, 1000, "first");
    // A weaker bleed adds nothing and cannot take the channel's credit.
    m.applyBleed("e1", 10, 1000, "weaker");
    expect(collect(m, 250)).toEqual([
      { amount: 10, damageType: "slashing", source: "first", cause: "talent" },
    ]);
    // An equal or stronger one replaces the source, still on the bleed channel.
    m.applyBleed("e1", 60, 1000, "stronger");
    expect(collect(m, 250)).toEqual([
      {
        amount: 15,
        damageType: "slashing",
        source: "stronger",
        cause: "talent",
      },
    ]);
  });
});

describe("applyDotTickToDamageable", () => {
  it("applies one tick of each stored DOT and no-ops without one", () => {
    const m = new EnemySpellStatusMap();
    const onDamaged = vi.fn();
    const damageable: Damageable = {
      id: "e1",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
      onDamaged,
    };
    m.applyDotTickToDamageable("e1", damageable);
    expect(onDamaged).not.toHaveBeenCalled();

    m.applyDot("e1", 20, 2000, "fire");
    m.applyDotTickToDamageable("e1", damageable);
    expect(onDamaged).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ type: "fire", cause: "spell" }),
    );
    expect(damageable.hp).toBe(95);

    // A second source ticks on its own, beside the first.
    m.applyDot("e1", 10, 2000, "frost", "ice_bolt");
    m.applyDotTickToDamageable("e1", damageable);
    expect(onDamaged).toHaveBeenCalledTimes(3);
    expect(damageable.hp).toBeCloseTo(87.5);
  });
});

describe("applySlow and the slow-strength talents", () => {
  afterEach(() => setTalentHooks(null));

  it("scales hero slows but leaves raw (structure) slows alone", () => {
    setTalentHooks({ slowStrengthMult: () => 1.5 });
    const m = new EnemySpellStatusMap();
    m.applySlow("hero", 0.2, 1000);
    m.applySlow("tar", 0.2, 1000, { raw: true });
    expect(m.moveSpeedMultiplier("hero")).toBeCloseTo(0.7);
    expect(m.moveSpeedMultiplier("tar")).toBeCloseTo(0.8);
  });
});
