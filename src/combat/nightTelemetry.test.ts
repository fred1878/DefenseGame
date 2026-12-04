import { describe, expect, it } from "vitest";
import {
  allyWeaponHit,
  enemyHit,
  playerProcHit,
  playerSpellHit,
  playerTalentHit,
  playerWeaponHit,
  structureHit,
  worldHit,
} from "./rules/DamageSystem";
import { dealtSourceOf, NightTelemetry, takenSourceOf } from "./nightTelemetry";

describe("dealtSourceOf", () => {
  it("credits player weapons, spells and talents", () => {
    expect(dealtSourceOf(playerWeaponHit(1, "impact", "melee"))).toBe("weapon");
    expect(dealtSourceOf(playerSpellHit(1, "fire", "projectile"))).toBe(
      "spells",
    );
    expect(dealtSourceOf(playerTalentHit(1, "lightning", "instant"))).toBe(
      "spells",
    );
  });

  it("keeps gear procs and world hazards out of the weapon row", () => {
    expect(dealtSourceOf(playerProcHit(1, "fire", "dot"))).toBe("other");
    expect(dealtSourceOf(worldHit(1, "impact", "instant"))).toBe("other");
  });

  it("credits the owner over the cause: allies and structures", () => {
    expect(dealtSourceOf(allyWeaponHit(1, "impact", "melee"))).toBe("allies");
    expect(dealtSourceOf(structureHit(1, "impact", "projectile"))).toBe(
      "structures",
    );
  });
});

describe("takenSourceOf", () => {
  it("sorts deliveries into melee, ranged and lingering", () => {
    expect(takenSourceOf("melee")).toBe("melee");
    expect(takenSourceOf("projectile")).toBe("ranged");
    expect(takenSourceOf("blast")).toBe("ranged");
    expect(takenSourceOf("instant")).toBe("ranged");
    expect(takenSourceOf("dot")).toBe("lingering");
    expect(takenSourceOf("lingerTick")).toBe("lingering");
    expect(takenSourceOf("channelTick")).toBe("lingering");
    expect(takenSourceOf("channelAoeTick")).toBe("lingering");
  });
});

describe("NightTelemetry", () => {
  it("adds dealt damage by source and skips empty hits", () => {
    const t = new NightTelemetry();
    t.recordDealt(playerWeaponHit(10, "impact", "melee"), 10);
    t.recordDealt(playerWeaponHit(5, "impact", "melee"), 5);
    t.recordDealt(playerSpellHit(7, "fire", "projectile"), 7);
    t.recordDealt(playerSpellHit(9, "fire", "projectile"), 0);
    t.recordDealt(playerSpellHit(9, "fire", "projectile"), Number.NaN);
    expect(t.snapshot().dealt).toEqual({ weapon: 15, spells: 7 });
  });

  it("adds damage taken by delivery and counts kills by source", () => {
    const t = new NightTelemetry();
    t.recordTaken(enemyHit(3, "impact", "weapon", "melee"), 3);
    t.recordTaken(enemyHit(4, "piercing", "weapon", "projectile"), 4);
    t.recordTaken(enemyHit(5, "fire", "spell", "dot"), 5);
    t.recordKill(playerWeaponHit(1, "impact", "melee"));
    t.recordKill(playerSpellHit(1, "fire", "projectile"));
    t.recordKill(allyWeaponHit(1, "impact", "melee"));
    expect(t.snapshot()).toEqual({
      dealt: {},
      taken: { melee: 3, ranged: 4, lingering: 5 },
      kills: { weapon: 1, spells: 1, allies: 1 },
      spellSchools: {},
      landed: {},
      mitigation: {
        incoming: 0,
        landed: 0,
        dodged: 0,
        healed: 0,
        lifesteal: 0,
      },
    });
  });

  it("tracks where damage landed and what the hero's defences did", () => {
    const t = new NightTelemetry();
    t.recordLanded("allies", 120);
    t.recordLanded("structures", 400);
    t.recordLanded("structures", 50);
    t.recordLanded("wall", 30);
    t.recordLanded("wall", 0);
    t.recordMitigated(200, 120);
    t.recordMitigated(100, 100);
    t.recordDodge();
    t.recordDodge();
    t.recordHealed(90);
    t.recordLifesteal(40);
    t.recordLifesteal(0);
    const snap = t.snapshot();
    expect(snap.landed).toEqual({ allies: 120, structures: 450, wall: 30 });
    expect(snap.mitigation).toEqual({
      incoming: 300,
      landed: 220,
      dodged: 2,
      healed: 90,
      lifesteal: 40,
    });
  });

  it("splits player spell damage by school", () => {
    const t = new NightTelemetry();
    t.recordDealt(playerSpellHit(7000, "fire", "blast"), 7000);
    t.recordDealt(playerTalentHit(610, "lightning", "instant"), 610);
    t.recordDealt(playerSpellHit(40, "frost", "dot"), 40);
    // Weapon, proc and structure hits are not spells.
    t.recordDealt(playerWeaponHit(90, "impact", "melee"), 90);
    t.recordDealt(playerProcHit(30, "fire", "dot"), 30);
    t.recordDealt(structureHit(50, "impact", "projectile"), 50);
    expect(t.snapshot().spellSchools).toEqual({
      fire: 7000,
      frost: 40,
      lightning: 610,
    });
    // The school rows add up to the report's "spells" row.
    expect(t.snapshot().dealt.spells).toBe(7650);
  });

  it("snapshots a copy and reset clears the tallies", () => {
    const t = new NightTelemetry();
    t.recordDealt(playerWeaponHit(10, "impact", "melee"), 10);
    const snap = t.snapshot();
    t.recordDealt(playerWeaponHit(10, "impact", "melee"), 10);
    expect(snap.dealt).toEqual({ weapon: 10 });
    expect(t.snapshot().dealt).toEqual({ weapon: 20 });
    t.reset();
    expect(t.snapshot()).toEqual({
      dealt: {},
      taken: {},
      kills: {},
      spellSchools: {},
      landed: {},
      mitigation: {
        incoming: 0,
        landed: 0,
        dodged: 0,
        healed: 0,
        lifesteal: 0,
      },
    });
  });
});
