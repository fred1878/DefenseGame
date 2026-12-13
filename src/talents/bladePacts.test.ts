import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  allyWeaponHit,
  playerSpellHit,
  playerWeaponHit,
  type Damageable,
  type DamageType,
} from "../combat/rules/DamageSystem";
import { EnemySpellStatusMap } from "../combat/rules/enemySpellStatus";
import {
  noteTalentCrit,
  noteTalentEnemyKilled,
  talentCritChanceBonusPct,
  talentCritDamageBonusPct,
  talentDamageDealtMult,
  talentLifestealBonusPct,
  talentMeleeElementalRiderPct,
  talentWeaponDamageMult,
} from "../combat/rules/talentHooks";
import { emptyAbilities, type TalentAbilities } from "./talentAbilities";
import {
  meleeHastePct,
  noteMeleeHit,
  noteTalentMovement,
  resetTalentCombat,
  setTalentAbilities,
  setTalentPlayer,
  setTalentSceneHooks,
  talentLiveArmour,
  type TalentSceneHooks,
} from "./talentCombat";

function install(patch: Partial<TalentAbilities>): void {
  setTalentAbilities({ ...emptyAbilities(), ...patch });
}

type Bleed = { id: string; total: number; ms: number };

function sceneHooks(opts?: {
  rooted?: boolean;
  burning?: boolean;
  inReach?: boolean;
  bleeds?: Bleed[];
  status?: EnemySpellStatusMap;
}): TalentSceneHooks {
  return {
    controlStatus: () => ({
      rooted: opts?.rooted ?? false,
      stunned: false,
      slowed: false,
    }),
    spawnKeg: () => undefined,
    applyBurn: () => undefined,
    applyBleed: (id, total, ms) => {
      opts?.bleeds?.push({ id, total, ms });
      // What the scene does: a bleed on its own channel, alongside the burn.
      if (total > 0 && ms > 0) {
        opts?.status?.applyBleed(id, (total * 1000) / ms, ms, "bleed");
      }
    },
    isBurning: (id) => opts?.status?.isBurning(id) ?? opts?.burning ?? false,
    inMeleeRange: () => opts?.inReach ?? false,
    reflectHit: () => undefined,
    stunLine: () => undefined,
    coinFlip: () => undefined,
  };
}

const MELEE = playerWeaponHit(100, "slashing", "melee");
const SHOT = playerWeaponHit(100, "slashing", "projectile");
const SPELL = playerSpellHit(100, "fire", "blast");

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
  setTalentSceneHooks(null);
});

afterEach(() => {
  setTalentPlayer(null);
  setTalentSceneHooks(null);
  setTalentAbilities(emptyAbilities());
});

describe("Gambler's Edge", () => {
  it("pays its crit chance on melee weapon hits only", () => {
    install({ meleeCritChancePct: 4 });
    expect(talentCritChanceBonusPct("e", MELEE)).toBe(4);
    expect(talentCritChanceBonusPct("e", SHOT)).toBe(0);
    expect(talentCritChanceBonusPct("e")).toBe(0);
  });

  it("banks two crit damage stacks from melee kills and lets them lapse", () => {
    install({
      critDamageOnMeleeKill: { pctPerStack: 15, maxStacks: 2, ms: 6000 },
    });
    noteTalentEnemyKilled(1000, MELEE);
    expect(talentCritDamageBonusPct()).toBe(15);
    noteTalentEnemyKilled(2000, MELEE);
    expect(talentCritDamageBonusPct()).toBe(30);
    // A third kill is past the cap, and a shot kill never banks one.
    noteTalentEnemyKilled(3000, MELEE);
    noteTalentEnemyKilled(3100, SHOT);
    expect(talentCritDamageBonusPct()).toBe(30);
    // Six seconds after each kill its own stack lapses.
    noteTalentMovement(8001, false);
    expect(talentCritDamageBonusPct()).toBe(15);
    noteTalentMovement(9100, false);
    expect(talentCritDamageBonusPct()).toBe(0);
  });

  it("bleeds for half a melee crit over three seconds", () => {
    install({ meleeCritBleed: { pct: 50, ms: 3000 } });
    const bleeds: Bleed[] = [];
    setTalentSceneHooks(sceneHooks({ bleeds }));
    noteTalentCrit("e", "weapon", 10, 50, 200, "melee");
    expect(bleeds).toEqual([{ id: "e", total: 100, ms: 3000 }]);
    // Shots and spells crit too, but only the melee weapon bleeds.
    noteTalentCrit("e", "weapon", 10, 50, 200, "projectile");
    noteTalentCrit("e", "spell", 10, 50, 200, "blast");
    expect(bleeds).toHaveLength(1);
  });
});

describe("Gambler's Edge and Fury of Flames", () => {
  it("a bleed never takes the fire DoT's tick and turns off rank 1", () => {
    const status = new EnemySpellStatusMap();
    status.applyDot("e", 10, 3000, "fire", "combustion");
    install({
      meleeCritBleed: { pct: 50, ms: 3000 },
      meleeDamageVsBurningPct: 10,
    });
    const bleeds: Bleed[] = [];
    setTalentSceneHooks(sceneHooks({ status, bleeds }));
    expect(talentDamageDealtMult("e", MELEE)).toBeCloseTo(1.1);
    // A big melee crit bleeds for 100 dps against the burn's 10 dps.
    noteTalentCrit("e", "weapon", 10, 50, 600, "melee");
    expect(bleeds).toEqual([{ id: "e", total: 300, ms: 3000 }]);
    expect(status.isBurning("e")).toBe(true);
    expect(talentDamageDealtMult("e", MELEE)).toBeCloseTo(1.1);
    const types: DamageType[] = [];
    status.tick(250, (_id, _amount, type) => types.push(type));
    expect(types).toEqual(["fire", "slashing"]);
  });
});

describe("Second Cut", () => {
  it("hastes attack and move speed for one second after a melee hit", () => {
    install({
      meleeHaste: { attackSpeedPct: 3, moveSpeedPct: 6, ms: 1000 },
    });
    noteMeleeHit(1000);
    noteTalentMovement(1200, false);
    expect(meleeHastePct()).toEqual({
      attackSpeedPct: 3,
      moveSpeedPct: 6,
    });
    noteTalentMovement(2000, false);
    expect(meleeHastePct()).toEqual({
      attackSpeedPct: 0,
      moveSpeedPct: 0,
    });
  });

  it("adds melee damage against controlled enemies only", () => {
    install({ meleeDamageVsControlPct: 10 });
    setTalentSceneHooks(sceneHooks({ rooted: true }));
    expect(talentDamageDealtMult("e", MELEE)).toBeCloseTo(1.1);
    expect(talentDamageDealtMult("e", SPELL)).toBe(1);
    setTalentSceneHooks(sceneHooks());
    expect(talentDamageDealtMult("e", MELEE)).toBe(1);
  });
});

describe("Bone Guard", () => {
  it("pays 5 armour for each enemy inside 120 WU", () => {
    install({ armourPerEnemyInRange: { armour: 5, rangeWu: 120 } });
    let nearby = 0;
    setTalentSceneHooks({ ...sceneHooks(), enemiesInRange: () => nearby });
    expect(talentLiveArmour()).toBe(0);
    nearby = 2;
    expect(talentLiveArmour()).toBe(10);
  });

  it("banks weapon damage on ally kills with no stack limit", () => {
    install({ allyKillWeaponDamage: { pctPerKill: 3 } });
    expect(talentWeaponDamageMult()).toBe(1);
    const allyKill = allyWeaponHit(10, "impact", "melee");
    for (let i = 0; i < 5; i++) noteTalentEnemyKilled(1000 + i, allyKill);
    expect(talentWeaponDamageMult()).toBeCloseTo(1.15);
    // The player's own kills bank nothing.
    noteTalentEnemyKilled(2000, MELEE);
    expect(talentWeaponDamageMult()).toBeCloseTo(1.15);
  });

  it("heals every ally on a melee killing blow only", () => {
    install({ meleeKillHealAlliesPct: 20 });
    const healed: number[] = [];
    setTalentSceneHooks({
      ...sceneHooks(),
      healAllies: (pct) => healed.push(pct),
    });
    noteTalentEnemyKilled(1000, SHOT);
    expect(healed).toEqual([]);
    noteTalentEnemyKilled(1100, MELEE);
    expect(healed).toEqual([20]);
  });
});

describe("Sentinel", () => {
  it("pays armour and lifesteal as a share of max HP", () => {
    install({ armourFromMaxHpPct: 10, lifestealFromMaxHpPct: 1 });
    setTalentPlayer({
      hp: 100,
      maxHp: 100,
      alive: true,
    } as unknown as Damageable);
    expect(talentLiveArmour()).toBe(10);
    expect(talentLifestealBonusPct()).toBe(1);
  });
});

describe("Fury of Flames", () => {
  it("adds melee damage to burning enemies and spell damage in reach", () => {
    install({
      meleeDamageVsBurningPct: 10,
      spellDamageInMeleeRangePct: 25,
    });
    setTalentSceneHooks(sceneHooks({ burning: true, inReach: true }));
    expect(talentDamageDealtMult("e", MELEE)).toBeCloseTo(1.1);
    expect(talentDamageDealtMult("e", SPELL)).toBeCloseTo(1.25);
    setTalentSceneHooks(sceneHooks({ inReach: false }));
    expect(talentDamageDealtMult("e", SPELL)).toBe(1);
  });

  it("keeps the elemental rider off until it is learned", () => {
    expect(talentMeleeElementalRiderPct()).toBe(0);
  });
});
