import { beforeEach, describe, expect, it } from "vitest";
import type { Damageable } from "../combat/rules/DamageSystem";
import { talentIncomingDamageMult } from "../combat/rules/talentHooks";
import { emptyAbilities, type TalentAbilities } from "./talentAbilities";
import {
  noteTalentKill,
  noteTalentMovement,
  resetTalentCombat,
  setTalentAbilities,
  setTalentPlayer,
  setTalentSceneHooks,
} from "./talentCombat";
import {
  chorusAttackSpeedPct,
  deathlessCastBolts,
  deathlessShadowformDurationMs,
  drainGravePactHeal,
  lowHpSpellVampPct,
  noteAllyDeath,
  noteAllyHit,
  noteAllyKillingBlow,
  requiemSpellVampPct,
  resetAllyTalentState,
  reviveCharge,
  spendReviveCharge,
  summonMaxHpBonus,
  summonedMaxHpPct,
} from "./talentBoneChoir";

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

const REVIVE = { kills: 50, allyKillsCount: 2, reductionPerRank: 5 };

beforeEach(() => {
  resetTalentCombat();
  // The choir's charge, pact and Requiem windows outlive resetTalentCombat
  // (a night clears them through resetAllyTalentState).
  resetAllyTalentState();
  setTalentAbilities(emptyAbilities());
  setTalentSceneHooks(null);
  setTalentPlayer(null);
});

describe("Gravecall's revive charge", () => {
  it("reports nothing to bank when the node is not learned", () => {
    noteTalentKill(0);
    noteAllyKillingBlow();
    expect(reviveCharge()).toEqual({
      learned: false,
      kills: 0,
      required: 0,
    });
  });

  it("counts every death, and an ally's blow for `allyKillsCount`", () => {
    install({ zombieRevive: REVIVE });
    noteTalentKill(0);
    noteAllyKillingBlow();
    // 1 kill + 2 for the ally's killing blow.
    expect(reviveCharge()).toEqual({ learned: true, kills: 3, required: 45 });
  });

  it("banks at most the requirement, and spends it all at once", () => {
    install({ zombieRevive: REVIVE });
    for (let i = 0; i < 40; i++) noteTalentKill(i);
    expect(reviveCharge().kills).toBe(40);
    noteAllyKillingBlow();
    noteAllyKillingBlow();
    // 44 banked, the 45th caps the charge.
    expect(reviveCharge().kills).toBe(44);
    noteTalentKill(0);
    expect(reviveCharge().kills).toBe(45);
    spendReviveCharge();
    expect(reviveCharge().kills).toBe(0);
  });

  it("never asks for fewer than five kills", () => {
    install({
      zombieRevive: { kills: 4, allyKillsCount: 1, reductionPerRank: 5 },
    });
    expect(reviveCharge().required).toBe(5);
  });

  it("an ally's blow counts once when `allyKillsCount` is missing", () => {
    install({
      zombieRevive: { kills: 20, allyKillsCount: 0, reductionPerRank: 0 },
    });
    noteAllyKillingBlow();
    expect(reviveCharge().kills).toBe(0);
  });
});

describe("Requiem's spell vamp", () => {
  const requiem = { pct: 5, ms: 2000 };

  it("adds nothing without the node", () => {
    noteAllyHit("a1");
    expect(requiemSpellVampPct()).toBe(0);
  });

  it("adds one window per ally and drops lapsed ones", () => {
    install({ allySpellVamp: requiem });
    noteTalentMovement(0, false);
    noteAllyHit("a1");
    noteAllyHit("a2");
    expect(requiemSpellVampPct()).toBeCloseTo(10);
    noteTalentMovement(1500, false);
    expect(requiemSpellVampPct()).toBeCloseTo(10);
    // Both windows closed at 2 s.
    noteTalentMovement(2001, false);
    expect(requiemSpellVampPct()).toBe(0);
  });

  it("refreshes the same ally's window instead of stacking it", () => {
    install({ allySpellVamp: requiem });
    noteTalentMovement(0, false);
    noteAllyHit("a1");
    noteTalentMovement(1500, false);
    noteAllyHit("a1");
    expect(requiemSpellVampPct()).toBeCloseTo(5);
    noteTalentMovement(3000, false);
    expect(requiemSpellVampPct()).toBeCloseTo(5);
  });
});

describe("the choir's flat bonuses", () => {
  it("grants attack speed per living ally, never negative", () => {
    expect(chorusAttackSpeedPct(3)).toBe(0);
    install({ chorusSpeed: { pctPerAlly: 4 } });
    expect(chorusAttackSpeedPct(3)).toBe(12);
    expect(chorusAttackSpeedPct(-2)).toBe(0);
  });

  it("grants Choir Initiate's max HP", () => {
    expect(summonMaxHpBonus()).toBe(0);
    install({ summonMaxHp: 6 });
    expect(summonMaxHpBonus()).toBe(6);
  });

  it("adds Undying's max HP per ally currently summoned", () => {
    expect(summonedMaxHpPct()).toBe(0);
    install({ summonedMaxHp: { pctPerAlly: 5 } });
    expect(summonedMaxHpPct()).toBe(5);
  });

  it("scales Undying's spell vamp as health falls below half", () => {
    expect(lowHpSpellVampPct(25, 100)).toBe(0);
    install({ lowHpSpellVamp: { maxPct: 4, fromHpPct: 50 } });
    expect(lowHpSpellVampPct(100, 100)).toBe(0);
    expect(lowHpSpellVampPct(50, 100)).toBe(0);
    expect(lowHpSpellVampPct(25, 100)).toBeCloseTo(2);
    expect(lowHpSpellVampPct(0, 100)).toBeCloseTo(4);
  });
});

describe("Deathless", () => {
  const deathless = {
    durationMs: 50_000,
    spellDamagePct: 20,
    shadowDamagePct: 100,
    boltPowerPct: 100,
  };

  it("keeps the spell's own Shadowform length when not learned", () => {
    expect(deathlessShadowformDurationMs(8000)).toBe(8000);
    expect(deathlessCastBolts()).toBeNull();
  });

  it("lengthens Shadowform and adds the twin bolts", () => {
    install({ deathlessShadowform: deathless });
    expect(deathlessShadowformDurationMs(8000)).toBe(50_000);
    expect(deathlessCastBolts()).toEqual({ powerPct: 100 });
  });
});

describe("Grave Pact", () => {
  const pact = { healPct: 50, ms: 4000, damageTakenMult: 0.5 };

  const player = (hp: number, maxHp: number): Damageable => ({
    id: "player",
    team: "player",
    hp,
    maxHp,
    alive: true,
  });

  it("does nothing without the node", () => {
    noteAllyDeath(100);
    expect(drainGravePactHeal(16)).toBe(0);
    expect(talentIncomingDamageMult()).toBe(1);
  });

  it("halves damage taken while the window is open", () => {
    install({ gravePact: pact });
    expect(talentIncomingDamageMult()).toBe(1);
    noteTalentMovement(0, false);
    noteAllyDeath(100);
    expect(talentIncomingDamageMult()).toBeCloseTo(0.5);
    noteTalentMovement(4000, false);
    expect(talentIncomingDamageMult()).toBe(1);
  });

  it("hands the heal back in whole numbers over the window", () => {
    install({ gravePact: pact });
    noteTalentMovement(0, false);
    noteAllyDeath(100); // owes 50 HP
    // First quarter of the remaining window, 16 ms in: 10 HP, whole numbers.
    noteTalentMovement(0, false);
    expect(drainGravePactHeal(1000)).toBe(10);
    // 40 owed of 50 left, a quarter of the window gone: 10 more.
    noteTalentMovement(1000, false);
    expect(drainGravePactHeal(1000)).toBe(10);
    // 27 owed; a 16 ms step only pays a fraction, so nothing whole yet.
    noteTalentMovement(2000, false);
    expect(drainGravePactHeal(16)).toBe(0);
  });

  it("drops the debt once the window has lapsed", () => {
    install({ gravePact: pact });
    noteTalentMovement(0, false);
    noteAllyDeath(100);
    noteTalentMovement(5000, false);
    expect(drainGravePactHeal(16)).toBe(0);
    // The debt is gone, not merely paused.
    noteTalentMovement(5001, false);
    expect(drainGravePactHeal(16)).toBe(0);
  });

  it("takes the larger debt when a second ally dies inside the window", () => {
    install({ gravePact: pact });
    noteTalentMovement(0, false);
    noteAllyDeath(200); // owes 100 HP
    expect(drainGravePactHeal(4000)).toBe(50);
    noteAllyDeath(100); // owes 50, less than the 100 already paid
    expect(drainGravePactHeal(16)).toBe(0);
  });

  it("heals the player through the scene's per-frame drain", () => {
    install({ gravePact: pact });
    const p = player(20, 100);
    setTalentPlayer(p);
    noteTalentMovement(0, false);
    noteAllyDeath(100);
    p.hp += drainGravePactHeal(1000);
    expect(p.hp).toBe(30);
  });
});

describe("resetAllyTalentState", () => {
  it("clears the charge, the pact and every Requiem window", () => {
    install({
      zombieRevive: REVIVE,
      gravePact: { healPct: 50, ms: 4000, damageTakenMult: 0.5 },
      allySpellVamp: { pct: 5, ms: 2000 },
    });
    noteTalentMovement(0, false);
    noteTalentKill(0);
    noteAllyDeath(100);
    noteAllyHit("a1");
    expect(reviveCharge().kills).toBe(1);
    expect(requiemSpellVampPct()).toBeCloseTo(5);

    resetAllyTalentState();

    expect(reviveCharge().kills).toBe(0);
    expect(requiemSpellVampPct()).toBe(0);
    expect(drainGravePactHeal(1000)).toBe(0);
  });
});
