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
  it("tracks stun duration independently from root", () => {
    const m = new EnemySpellStatusMap();
    m.applyStun("e1", 800);
    expect(m.isStunned("e1")).toBe(true);
    expect(m.isRooted("e1")).toBe(false);
    m.tick(900);
    expect(m.isStunned("e1")).toBe(false);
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

  it("credits DOT ticks to whoever applied the strongest DOT", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 2000, "fire", "combustion");
    m.applyDot("e1", 8, 3000, "fire", "proc");
    const sources: (string | undefined)[] = [];
    m.tick(250, (_id, _amount, _flavor, source) => sources.push(source));
    m.applyDot("e1", 30, 2000, "fire", "flamestrike");
    m.tick(250, (_id, _amount, _flavor, source) => sources.push(source));
    expect(sources).toEqual(["combustion", "flamestrike"]);
    const onDamaged = vi.fn();
    m.applyDotTickToDamageable("e1", {
      id: "e1",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
      onDamaged,
    });
    expect(onDamaged).toHaveBeenCalledWith(
      7.5,
      expect.objectContaining({
        type: "fire",
        cause: "spell",
        sourceId: "flamestrike",
      }),
    );
  });

  it("keeps the winning DOT's type and cause when a weaker one lands", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 2000, "fire", "flamestrike", "spell");
    // A weaker physical proc DoT must not retype the fire ticks to impact
    // (which would pay lifesteal instead of spell vamp) or take their credit,
    // though its longer window still extends the burn.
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
    expect(ticks.length).toBeGreaterThan(0);
    for (const tick of ticks) {
      expect(tick.amount).toBe(5);
      expect(tick.damageType).toBe("fire");
      expect(tick.source).toBe("flamestrike");
      expect(tick.cause).toBe("spell");
    }
  });

  it("hands the ticks to a stronger DOT, type and cause included", () => {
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
  it("applies one stored DOT tick and no-ops without a DOT", () => {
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
