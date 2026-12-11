import { describe, expect, it } from "vitest";
import { PlayerStatusMap } from "./playerDebuffs";

describe("PlayerStatusMap", () => {
  it("grievous cuts heals and expires", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "grievous", ms: 1000, healReceivedPct: 50 }]);
    expect(s.healingMult()).toBe(0.5);
    s.tick(1000);
    expect(s.healingMult()).toBe(1);
  });

  it("chilled and dazed use the strongest slow", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "chilled", ms: 2000, slowPct: 20 }]);
    s.applyDebuffs([{ kind: "dazed", ms: 2000, slowPct: 35 }]);
    expect(s.moveSpeedMult()).toBeCloseTo(0.65);
  });

  it("weakened cuts weapon damage dealt", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "weakened", ms: 3000, damageDealtPct: 25 }]);
    expect(s.weaponDamageMult()).toBe(0.75);
  });

  it("silence blocks until the timer ends", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "silence", ms: 500 }]);
    expect(s.isSilenced()).toBe(true);
    s.tick(500);
    expect(s.isSilenced()).toBe(false);
  });

  it("refreshes duration without lowering an existing stronger debuff", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "grievous", ms: 5000, healReceivedPct: 50 }]);
    s.applyDebuffs([{ kind: "grievous", ms: 8000, healReceivedPct: 30 }]);
    expect(s.healingMult()).toBe(0.5);
    expect(s.grievousRemaining()).toBe(8000);
    expect(s.grievousActive()).toBe(true);
  });

  it("caps move slow at eighty percent and exposes remaining timers", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "chilled", ms: 4000, slowPct: 90 }]);
    expect(s.moveSpeedMult()).toBe(0.2);
    expect(s.chilledRemaining()).toBe(4000);
    expect(s.chilledActive()).toBe(true);
    s.tick(2000);
    expect(s.chilledRemaining()).toBe(2000);
    s.tick(2000);
    expect(s.chilledActive()).toBe(false);
    expect(s.moveSpeedMult()).toBe(1);
  });

  it("tracks dazed and weakened HUD state", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([
      { kind: "dazed", ms: 3000, slowPct: 10 },
      { kind: "weakened", ms: 2500, damageDealtPct: 40 },
    ]);
    expect(s.dazedActive()).toBe(true);
    expect(s.weakenedActive()).toBe(true);
    expect(s.dazedRemaining()).toBe(3000);
    expect(s.weakenedRemaining()).toBe(2500);
    expect(s.weaponDamageMult()).toBe(0.6);
    s.tick(2500);
    expect(s.weakenedActive()).toBe(false);
    expect(s.weaponDamageMult()).toBe(1);
  });

  it("extends silence without shortening", () => {
    const s = new PlayerStatusMap();
    s.applyDebuffs([{ kind: "silence", ms: 1000 }]);
    s.applyDebuffs([{ kind: "silence", ms: 500 }]);
    expect(s.silenceRemaining()).toBe(1000);
  });
});
