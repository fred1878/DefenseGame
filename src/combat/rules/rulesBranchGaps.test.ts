import { afterEach, describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import {
  clearSpellVampSink,
  setSpellVampSink,
  applySpellVampFromHit,
} from "./spellVamp";
import { dotDamageMult, setDotDamageMult } from "./dotDamage";
import { EnemySpellStatusMap, dotDamageHit } from "./enemySpellStatus";
import { enemyAfflictionTooltipDetail } from "./enemySpellStatusTooltipCopy";
import { frostArmorBuffRemainingMs, frostArmorShellActive } from "./frostArmor";
import {
  frostArmorHudCharges,
  resetFrostArmorRuntime,
  setFrostArmorClock,
  syncFrostArmorFromRun,
} from "./frostArmorRuntime";
import { PlayerStatusMap, type EnemyOnHitPlayerDebuff } from "./playerDebuffs";
import { setPlayerStatusMap } from "./playerStatusRuntime";
import { pickNearestEnemyForAoEReach } from "./spellAutoCastReach";
import { SpellCastController } from "./SpellCastController";
import { spellBlastRadiusWu, spellConeRangeWu } from "./spellRadius";
import { mergeStackBuffDefs } from "./stackBuffs";

afterEach(() => {
  setPlayerStatusMap(null);
  clearSpellVampSink();
  setDotDamageMult(1);
  resetFrostArmorRuntime();
});

function spell(patch: Partial<SpellDefinition>): SpellDefinition {
  return {
    id: "test_spell",
    name: "Test",
    shortLabel: "Test",
    mechanicType: "blast",
    castableInDefense: true,
    implementationPhase: 0,
    cooldownMs: 1000,
    channelMs: 0,
    ...patch,
  } as SpellDefinition;
}

describe("PlayerStatusMap branches", () => {
  it("ignores a debuff kind it does not know", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "unknown" } as unknown as EnemyOnHitPlayerDebuff]);
    expect(s.healingMult()).toBe(1);
    expect(s.moveSpeedMult()).toBe(1);
    expect(s.weaponDamageMult()).toBe(1);
    expect(s.isSilenced()).toBe(false);
  });

  it("records the first strength of every debuff from a clean state", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([
      { kind: "grievous", ms: 1000, healReceivedPct: 40 },
      { kind: "chilled", ms: 1000, slowPct: 30 },
      { kind: "dazed", ms: 1000, slowPct: 10 },
      { kind: "weakened", ms: 1000, damageDealtPct: 20 },
    ]);
    expect(s.grievousHealReceivedPct()).toBe(40);
    expect(s.chilledSlowPct()).toBe(30);
    expect(s.dazedSlowPct()).toBe(10);
    expect(s.weakenedDamageDealtPct()).toBe(20);
  });

  it("keeps the stronger value when a debuff lands again while active", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "chilled", ms: 2000, slowPct: 30 }]);
    s.applyDebuffs([{ kind: "chilled", ms: 2000, slowPct: 10 }]);
    s.applyDebuffs([{ kind: "dazed", ms: 2000, slowPct: 40 }]);
    s.applyDebuffs([{ kind: "dazed", ms: 2000, slowPct: 15 }]);
    s.applyDebuffs([{ kind: "weakened", ms: 2000, damageDealtPct: 35 }]);
    s.applyDebuffs([{ kind: "weakened", ms: 2000, damageDealtPct: 5 }]);
    expect(s.chilledSlowPct()).toBe(30);
    expect(s.dazedSlowPct()).toBe(40);
    expect(s.weakenedDamageDealtPct()).toBe(35);
  });

  it("keeps a debuff's strength while its timer still runs", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([
      { kind: "grievous", ms: 3000, healReceivedPct: 50 },
      { kind: "weakened", ms: 3000, damageDealtPct: 20 },
    ]);
    s.tick(1000);
    expect(s.grievousHealReceivedPct()).toBe(50);
    expect(s.weakenedDamageDealtPct()).toBe(20);
  });

  it("reports zero for each debuff that is not active", () => {
    const s = new PlayerStatusMap();
    expect(s.grievousHealReceivedPct()).toBe(0);
    expect(s.chilledSlowPct()).toBe(0);
    expect(s.dazedSlowPct()).toBe(0);
    expect(s.weakenedDamageDealtPct()).toBe(0);
  });
});

describe("EnemySpellStatusMap branches", () => {
  it("ignores a DoT, bleed or curse with no strength or no duration", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 0, 1000, "fire");
    m.applyDot("e1", 5, 0, "fire");
    m.applyBleed("e1", 0, 1000);
    m.applyBleed("e1", 5, 0);
    m.applyCurse("e1", 0, 1000);
    m.applyCurse("e1", 10, 0);
    m.applyBrittle("e1", 0, 1000);
    m.applyBrittle("e1", 10, 0);
    expect(m.isBurning("e1")).toBe(false);
    expect(m.bleedDps("e1")).toBe(0);
    expect(m.isCursed("e1")).toBe(false);
    expect(m.isBrittle("e1")).toBe(false);
  });

  it("keeps the strongest DoT on a channel and reports the strongest burn", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 20, 2000, "fire", "combustion");
    m.applyDot("e1", 8, 3000, "fire", "combustion");
    m.applyDot("e1", 6, 2500, "fire", "proc");
    expect(m.fireDotHud("e1")).toEqual({ dps: 20, remainingMs: 3000 });
  });

  it("reports zero for a status an enemy does not have", () => {
    const m = new EnemySpellStatusMap();
    expect(m.slowFraction("nobody")).toBe(0);
    expect(m.cursePct("nobody")).toBe(0);
    expect(m.brittlePct("nobody")).toBe(0);
    expect(m.bleedDps("nobody")).toBe(0);
  });

  it("keeps the cause of a proc, talent or spell DoT tick", () => {
    expect(dotDamageHit(5, "fire", "combustion", "proc").cause).toBe("proc");
    expect(dotDamageHit(5, "fire", "kindling", "talent").cause).toBe("talent");
    expect(dotDamageHit(5, "fire", "kite", "spell").cause).toBe("spell");
  });
});

describe("enemy affliction copy branches", () => {
  it("prints a fractional slow and a zero burn", () => {
    const status = new EnemySpellStatusMap();
    status.applySlow("e1", 0.125, 4000);
    const slow = enemyAfflictionTooltipDetail("slowed", "e1", status);
    expect(slow.segments.some((s) => s.text === "12.5%")).toBe(true);
    const burn = enemyAfflictionTooltipDetail("burning", "e1", status);
    expect(burn.segments.some((s) => s.text === "0")).toBe(true);
  });
});

describe("frost armor timing branches", () => {
  it("reports no time left once the shell ends", () => {
    expect(frostArmorBuffRemainingMs(1000, 1000)).toBe(0);
    expect(frostArmorBuffRemainingMs(1000, 400)).toBe(600);
    expect(frostArmorShellActive(1000, 0, 500)).toBe(false);
  });

  it("reports no HUD charges once the shell ends", () => {
    resetFrostArmorRuntime();
    setFrostArmorClock(30_000);
    syncFrostArmorFromRun({
      endsAt: 10_000,
      chargesLeft: 3,
      absorbPerCharge: 8,
    });
    expect(frostArmorHudCharges()).toBe(0);
  });
});

describe("spell radius branches", () => {
  it("treats a missing authored radius as zero", () => {
    expect(spellBlastRadiusWu(spell({}))).toBe(0);
    expect(spellConeRangeWu(spell({}))).toBe(0);
  });
});

describe("stack buff merge branches", () => {
  it("leaves the trigger unset when neither source has one", () => {
    const merged = mergeStackBuffDefs([
      { id: "flurry", perStackPct: 5, maxStacks: 3, durationMs: 1000 },
      { id: "flurry", perStackPct: 2, maxStacks: 1, durationMs: 500 },
    ])[0]!;
    expect(merged.trigger).toBeUndefined();
    expect("trigger" in merged).toBe(false);
  });

  it("keeps the trigger when one of the two sources has it", () => {
    const merged = mergeStackBuffDefs([
      { id: "flurry", perStackPct: 5, maxStacks: 3, durationMs: 1000 },
      {
        id: "flurry",
        perStackPct: 2,
        maxStacks: 1,
        durationMs: 500,
        trigger: "meleeHit",
      },
    ])[0]!;
    expect(merged.trigger).toBe("meleeHit");
  });
});

describe("spell vamp branches", () => {
  it("holds fractional healing until it reaches a whole point", () => {
    const heals: number[] = [];
    setSpellVampSink({
      ratePct: () => 50,
      heal: (amount) => {
        heals.push(amount);
      },
    });
    applySpellVampFromHit(1);
    expect(heals).toEqual([]);
    applySpellVampFromHit(3);
    expect(heals).toEqual([2]);
  });
});

describe("dot damage multiplier branches", () => {
  it("falls back to one for a value that is not a positive number", () => {
    setDotDamageMult(Number.NaN);
    expect(dotDamageMult()).toBe(1);
    setDotDamageMult(0);
    expect(dotDamageMult()).toBe(1);
    setDotDamageMult(2.5);
    expect(dotDamageMult()).toBe(2.5);
  });
});

describe("area auto-cast reach branches", () => {
  const enemy = (id: string, x: number) => ({
    id,
    x,
    y: 0,
    radius: 10,
    alive: true,
  });

  it("falls back to the nearest enemy when the focus is out of reach", () => {
    const picked = pickNearestEnemyForAoEReach(
      0,
      0,
      "far",
      [enemy("far", 900), enemy("near", 60)],
      100,
    );
    expect(picked).toEqual({ id: "near", x: 60, y: 0 });
  });

  it("keeps an in-reach focus and returns null with no enemy in reach", () => {
    expect(
      pickNearestEnemyForAoEReach(
        0,
        0,
        "focus",
        [enemy("focus", 50), enemy("near", 80)],
        100,
      ),
    ).toEqual({ id: "focus", x: 50, y: 0 });
    expect(
      pickNearestEnemyForAoEReach(0, 0, null, [enemy("far", 900)], 100),
    ).toBeNull();
  });
});

describe("SpellCastController branches", () => {
  it("does nothing when asked to cut cooldowns by no time", () => {
    const c = new SpellCastController();
    c.reduceCooldowns(0);
    c.reduceCooldowns(500);
    expect(c.getCooldownRemaining("fire_bolt")).toBe(0);
  });

  it("refuses a cast while the player is silenced", () => {
    const status = new PlayerStatusMap();
    status.applyDebuffs([{ kind: "silence", ms: 1000 }]);
    setPlayerStatusMap(status);
    const c = new SpellCastController();
    expect(c.tryBeginCast("fire_bolt")).toBe(false);
    expect(c.isChanneling()).toBe(false);
  });
});
