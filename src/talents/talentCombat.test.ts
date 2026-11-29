import { beforeEach, describe, expect, it } from "vitest";
import { talentSpellEcho } from "../combat/rules/talentHooks";
import { emptyAbilities, type TalentAbilities } from "./talentLogic";
import {
  crushingBlowKnockbackMul,
  lifestealMultiplier,
  meleeHitMultiplier,
  noteMeleeHit,
  notePlayerHit,
  noteTalentKill,
  resetTalentCombat,
  setTalentAbilities,
  setTalentPlayer,
  sweepingStrikeChance,
  talentStackBuffDefs,
  wideArcStacks,
} from "./talentCombat";

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

const always = () => 0.99;
const never = () => 1;

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
});

describe("wide arc stacks", () => {
  const wideArc = { pctPerStack: 5, maxStacks: 4, ms: 4000 };

  it("adds nothing without the talent", () => {
    noteMeleeHit(0);
    expect(wideArcStacks(100)).toBe(0);
    expect(meleeHitMultiplier(100, never)).toBe(1);
  });

  it("banks one stack per hit, capped, and expires by time", () => {
    install({ wideArc });
    noteMeleeHit(0);
    noteMeleeHit(100);
    expect(wideArcStacks(200)).toBe(2);
    expect(meleeHitMultiplier(200, never)).toBeCloseTo(1.1);
    for (let t = 300; t <= 900; t += 100) noteMeleeHit(t);
    expect(wideArcStacks(950)).toBe(4);
    expect(meleeHitMultiplier(950, never)).toBeCloseTo(1.2);
    // All four are still alive at 3.5 s (oldest hit 3.2 s ago), gone by 5 s.
    expect(wideArcStacks(3500)).toBe(4);
    expect(wideArcStacks(5000)).toBe(0);
  });
});

describe("heavy blows", () => {
  it("multiplies the hit when the roll lands", () => {
    install({ heavyBlow: { chancePct: 100, multiplier: 1.7 } });
    expect(meleeHitMultiplier(0, always)).toBeCloseTo(1.7);
  });

  it("leaves the hit alone when the roll misses", () => {
    install({ heavyBlow: { chancePct: 30, multiplier: 1.7 } });
    expect(meleeHitMultiplier(0, () => 0.5)).toBe(1);
    expect(meleeHitMultiplier(0, () => 0.1)).toBeCloseTo(1.7);
  });
});

describe("stack buff defs", () => {
  it("hands flurry and momentum to the shared stack runtime", () => {
    expect(talentStackBuffDefs(emptyAbilities())).toEqual([]);
    expect(
      talentStackBuffDefs({
        ...emptyAbilities(),
        flurry: { pctPerStack: 2, maxStacks: 5, ms: 4000 },
        momentum: { pctPerStack: 3, maxStacks: 5, ms: 6000 },
      }),
    ).toEqual([
      // Blade's flurry is melee only: it feeds the melee flurry buff.
      { id: "flurryMelee", perStackPct: 2, maxStacks: 5, durationMs: 4000 },
      { id: "momentum", perStackPct: 3, maxStacks: 5, durationMs: 6000 },
    ]);
  });
});

describe("crushing blow", () => {
  const heavyBlow = { chancePct: 100, multiplier: 1.7 };

  it("doubles the push of a heavy blow, and of nothing else", () => {
    install({ heavyBlow });
    meleeHitMultiplier(0, always);
    // Heavy blow learned, Crushing Blow not: the push is unchanged.
    expect(crushingBlowKnockbackMul()).toBe(1);
    install({ heavyBlow, crushingBlow: { knockbackPct: 100 } });
    meleeHitMultiplier(0, always);
    expect(crushingBlowKnockbackMul()).toBeCloseTo(2);
    meleeHitMultiplier(0, never);
    expect(crushingBlowKnockbackMul()).toBe(1);
  });
});

describe("bloodthirst", () => {
  const player = () => ({
    id: "player",
    hp: 60,
    maxHp: 100,
    alive: true,
    team: "player" as const,
  });

  it("adds current and max HP on a kill, and caps the heal", () => {
    const p = player();
    setTalentPlayer(p);
    noteTalentKill(0);
    expect(p.maxHp).toBe(100);
    install({ bloodthirst: { hpPerKill: 3 } });
    noteTalentKill(0);
    expect(p.maxHp).toBe(103);
    expect(p.hp).toBe(63);
    p.hp = p.maxHp;
    noteTalentKill(0);
    expect(p.maxHp).toBe(106);
    expect(p.hp).toBe(106);
    setTalentPlayer(null);
  });
});

describe("riposte", () => {
  const riposte = { windowMs: 500, cooldownMs: 2000, stunMs: 500 };

  it("answers a hit taken with one stun inside the window", () => {
    install({ riposte, riposteWardMs: 500 });
    notePlayerHit(0);
    expect(noteMeleeHit(200)).toEqual({ riposteStunMs: 500, wardMs: 500 });
    // The window is spent until the cooldown opens a new one.
    expect(noteMeleeHit(300)).toEqual({ riposteStunMs: 0, wardMs: 0 });
  });

  it("ignores hits landed after the window closes", () => {
    install({ riposte });
    notePlayerHit(0);
    expect(noteMeleeHit(600).riposteStunMs).toBe(0);
  });

  it("cannot be re-armed until the cooldown from the hit runs out", () => {
    install({ riposte });
    notePlayerHit(0);
    noteMeleeHit(100);
    notePlayerHit(1500);
    expect(noteMeleeHit(1600).riposteStunMs).toBe(0);
    notePlayerHit(2100);
    expect(noteMeleeHit(2200).riposteStunMs).toBe(500);
  });
});

describe("spell echo", () => {
  it("reports the chance and power the gear runtime rolls", () => {
    expect(talentSpellEcho()).toBeNull();
    install({ spellEcho: { chancePct: 20, powerPct: 50, chain: false } });
    expect(talentSpellEcho()).toEqual({
      chancePct: 20,
      powerPct: 50,
      chain: false,
    });
  });
});

describe("sweeping strikes", () => {
  it("reports the chance the build has", () => {
    expect(sweepingStrikeChance()).toBe(0);
    install({ sweeping: { chancePct: 45 } });
    expect(sweepingStrikeChance()).toBe(45);
  });
});

describe("hang on", () => {
  it("scales lifesteal with missing health up to the cap", () => {
    expect(lifestealMultiplier(1, 100)).toBe(1);
    install({ hangOn: { maxMultiplier: 2 } });
    expect(lifestealMultiplier(100, 100)).toBe(1);
    expect(lifestealMultiplier(50, 100)).toBeCloseTo(1.5);
    expect(lifestealMultiplier(1, 100)).toBeCloseTo(1.99);
  });

  it("stays flat with a broken max HP", () => {
    install({ hangOn: { maxMultiplier: 2 } });
    expect(lifestealMultiplier(0, 0)).toBe(1);
  });
});

describe("runtime reset", () => {
  it("clears banked stacks when the talents change", () => {
    install({ wideArc: { pctPerStack: 5, maxStacks: 4, ms: 4000 } });
    noteMeleeHit(0);
    expect(wideArcStacks(0)).toBe(1);
    setTalentAbilities({
      ...emptyAbilities(),
      wideArc: { pctPerStack: 5, maxStacks: 4, ms: 4000 },
    });
    expect(wideArcStacks(0)).toBe(0);
  });
});
