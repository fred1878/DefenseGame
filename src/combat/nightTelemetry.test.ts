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
    expect(t.snapshot()).toMatchObject({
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

  it("tracks casts, spawns, structure kinds, the wall floor and the clock", () => {
    const t = new NightTelemetry();
    t.begin(1000);
    t.registerStructures([
      { uid: "s1", id: "arrow_turret", label: "Arrow turret" },
    ]);
    t.recordSpawn("grunt", "Grunt", 0);
    t.recordSpawn("grunt", "Grunt", 0);
    t.recordSpawn("bruiser", "Bruiser", 1);
    t.recordEnemyKill("grunt");
    t.recordCast(
      { id: "fire_bolt", name: "Fire Bolt", damageType: "fire" } as never,
      "manual",
    );
    t.recordSpellInterrupt();
    t.recordDealt(
      playerSpellHit(100, "fire", "projectile", { sourceId: "fire_bolt" }),
      100,
      true,
      "Grunt",
    );
    t.recordDealt(
      structureHit(50, "impact", "projectile", { sourceId: "s1" }),
      50,
    );
    t.recordStructureTaken("arrow_turret", 40);
    t.recordStructureLost("arrow_turret", 61000);
    t.recordWall(50, 100, 30000);
    t.recordWall(40, 100, 32000);
    t.recordWall(70, 100, 34000);
    t.recordAllyRaised();
    t.recordAllyLost();
    t.recordBodyRescue();
    t.recordWraithRetarget();
    t.end(61000);

    const s = t.snapshot();
    expect(s.spells?.fire_bolt).toMatchObject({
      name: "Fire Bolt",
      school: "fire",
      casts: 1,
      hits: 1,
      crits: 1,
      damage: 100,
    });
    expect(s.enemies?.grunt).toMatchObject({ spawned: 2, slain: 1 });
    expect(s.waves?.map((w) => w.spawned)).toEqual([2, 1]);
    expect(s.structures?.arrow_turret).toMatchObject({
      label: "Arrow turret",
      dealt: 50,
      taken: 40,
      lost: 1,
    });
    expect(s.wallLow).toBe(40);
    expect(s.wallLowAtMs).toBe(32000);
    expect(s.moments?.map((m) => m.text)).toEqual([
      "Arrow turret fell",
      "Wall bottomed at 40 HP",
    ]);
    expect(s.spellsCast).toBe(1);
    expect(s.manualCasts).toBe(1);
    expect(s.spellsInterrupted).toBe(1);
    expect(s.allies).toMatchObject({
      raised: 1,
      lost: 1,
      rescues: 1,
      retargets: 1,
    });
    expect(s.biggestHit).toEqual({ amount: 100, label: "Fire Bolt · Grunt" });
    expect(s.elapsedMs).toBe(60000);
  });

  it("ignores unknown kinds and keeps only the latest breach lines", () => {
    const t = new NightTelemetry();
    t.recordEnemyKill("never_spawned");
    t.recordStructureTaken("never_built", 40);
    t.recordStructureLost("never_built", 1000);
    t.recordSpawn("grunt", "Grunt", null);
    t.recordWall(80, 0, 1000);
    t.recordWall(Number.NaN, 100, 2000);
    t.recordTaken(enemyHit(1, "impact", "weapon", "melee"), 0);
    t.recordMitigated(0, 0);
    t.recordHealed(0);
    t.recordLifesteal(Number.NaN);
    expect(t.snapshot().elapsedMs).toBe(0);
    t.recordCast(
      { id: "frost_nova", name: "Frost Nova", damageType: undefined } as never,
      "auto",
    );
    t.recordCast(
      { id: "frost_nova", name: "Frost Nova", damageType: "frost" } as never,
      "auto",
    );
    t.recordDealt(allyWeaponHit(25, "impact", "melee"), 25);
    t.recordDealt(
      structureHit(30, "impact", "projectile", { sourceId: "unknown" }),
      30,
    );
    t.registerStructures([{ uid: "p1", id: "palisade", label: "Palisades" }]);
    for (let i = 0; i < 8; i++) t.recordStructureLost("palisade", 1000 + i);

    const s = t.snapshot();
    expect(s.waves).toEqual([]);
    expect(s.wallLow).toBe(80);
    expect(s.allies?.damage).toBe(25);
    expect(s.structures?.unknown).toBeUndefined();
    expect(s.structures?.palisade?.lost).toBe(8);
    expect(s.moments).toHaveLength(6);
    expect(s.autoCasts).toBe(2);
    expect(s.spells?.frost_nova?.school).toBe("frost");
  });

  it("tracks buff uptime and stack-seconds from live samples", () => {
    const t = new NightTelemetry();
    // Sampling before the clock starts seeds the sample time only.
    t.sampleBuffs(500, [{ id: "ward", label: "Ward" }]);
    t.begin(1000);
    t.sampleBuffs(1000, [
      { id: "ward", label: "Ward", stacks: 1 },
      { id: "flurry", label: "Flurry", stacks: 2 },
    ]);
    expect(t.snapshot().buffs?.ward).toMatchObject({
      liveMs: 0,
      stackMs: 0,
      peakStacks: 1,
    });
    t.sampleBuffs(2000, [
      { id: "ward", label: "Ward", stacks: 3 },
      { id: "flurry", label: "Flurry" },
    ]);
    // The same timestamp again adds no time.
    t.sampleBuffs(2000, [
      { id: "ward", label: "Ward", stacks: 3 },
      { id: "flurry", label: "Flurry" },
    ]);
    t.sampleBuffs(3000, [
      { id: "ward", label: "Ward", stacks: 1 },
      { id: "flurry", label: "Flurry", stacks: 1 },
    ]);
    expect(t.snapshot().buffs?.ward).toMatchObject({
      liveMs: 2000,
      stackMs: 4000,
      peakStacks: 3,
    });
    // Night end flushes the final interval and clears the live sample.
    t.end(3500);
    expect(t.snapshot().buffs?.ward).toEqual({
      id: "ward",
      label: "Ward",
      liveMs: 2500,
      stackMs: 4500,
      peakStacks: 3,
    });
    expect(t.snapshot().buffs?.flurry).toEqual({
      id: "flurry",
      label: "Flurry",
      liveMs: 2500,
      stackMs: 2500,
      peakStacks: 2,
    });

    // A snapshot keeps its own copy after later samples.
    const snap = t.snapshot();
    t.sampleBuffs(4000, [{ id: "ward", label: "Ward", stacks: 2 }]);
    expect(snap.buffs?.ward?.liveMs).toBe(2500);
    t.sampleBuffs(4500, [{ id: "ward", label: "Ward", stacks: 2 }]);
    expect(t.snapshot().buffs?.ward?.liveMs).toBe(3000);

    // Ending before the clock started does nothing, and reset clears buffs.
    const fresh = new NightTelemetry();
    fresh.end(500);
    expect(fresh.snapshot().buffs).toEqual({});
    t.reset();
    expect(t.snapshot().buffs).toEqual({});
  });

  it("snapshots a copy and reset clears the tallies", () => {
    const t = new NightTelemetry();
    t.recordDealt(playerWeaponHit(10, "impact", "melee"), 10);
    const snap = t.snapshot();
    t.recordDealt(playerWeaponHit(10, "impact", "melee"), 10);
    expect(snap.dealt).toEqual({ weapon: 10 });
    expect(t.snapshot().dealt).toEqual({ weapon: 20 });
    t.reset();
    expect(t.snapshot()).toMatchObject({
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
