import { weaponFlatDamage } from "./talentCombatCritRolls";
import { emptyAbilities } from "./talentAbilities";
import { setTalentAbilities } from "./talentCombatInstall";
import { describe, expect, it } from "vitest";
import { getTalentCatalog } from "./talentCatalog";
import { canLearn, learnTalent } from "./talentLearning";
import { normalizeSaveTalents } from "./talentNormalize";
import { pointsAvailable, pointsSpent } from "./talentRanks";

const cat = getTalentCatalog();
const blade = {
  sharpened_edge: 3,
  footwork: 2,
  thick_skin: 1,
  heavy_swing: 2,
  bloodletting: 2,
  blood_fury: 2,
};
const survivor = {
  ...blade,
  thick_hide: 3,
  second_wind: 1,
  endure: 2,
  iron_stomach: 2,
  grit: 3,
  third_wind: 1,
  fourth_wind: 1,
};
const bonechoir = {
  sharpened_edge: 3,
  grave_touch: 2,
  ossuary: 2,
  choir_initiate: 1,
  grave_gift: 1,
  cold_hands: 2,
  marrow_gift: 2,
  spirit_caller: 1,
  gravecall: 1,
  dirge: 1,
  chorus_master: 2,
  rite_of_bones: 3,
};

const repair = (ranks: Record<string, number>) =>
  normalizeSaveTalents({ earned: 40, ranks }, cat, 0);
const sum = (ranks: Record<string, number>) =>
  Object.values(ranks).reduce((a, b) => a + b, 0);

describe("save repair after talent reworks", () => {
  it.each([1, 2, 3, 4, 5])(
    "keeps Weapon Mastery at rank 2 or below when loading old rank %i",
    (rank) => {
      const t = repair({ ...blade, weapon_mastery: rank });
      const kept = Math.min(rank, 2);
      expect(t.ranks).toEqual({ ...blade, weapon_mastery: kept });
      expect(t.earned).toBe(40);
      expect(pointsSpent(t)).toBe(sum(blade) + kept);
      expect(pointsAvailable(t)).toBe(40 - sum(blade) - kept);
    },
  );

  it.each([4, 5])("clamps and refunds old Bone Wall rank %i", (rank) => {
    const t = repair({ ...bonechoir, bone_wall: rank });
    expect(t.ranks).toEqual({ ...bonechoir, bone_wall: 3 });
    expect(pointsAvailable(t)).toBe(40 - sum(bonechoir) - 3);
  });

  it("keeps Last Stand from a save holding both Survivor choices and refunds Bulwark Stance and its follow-up", () => {
    const t = repair({
      ...survivor,
      last_stand: 1,
      bulwark_stance: 2,
      shieldwall: 1,
      regrowth: 1,
    });
    expect(t.ranks).toEqual({ ...survivor, last_stand: 1, regrowth: 1 });
    expect(pointsAvailable(t)).toBe(40 - sum(survivor) - 2);
    expect(normalizeSaveTalents(t, cat, 0)).toEqual(t);
  });

  it("keeps a save that only took Bulwark Stance", () => {
    const saved = { ...survivor, bulwark_stance: 2, shieldwall: 1 };
    expect(repair(saved).ranks).toEqual(saved);
  });

  it("makes the Survivor station 3 choices exclusive and leaves Fourth Wind open", () => {
    for (const [chosen, other] of [
      ["last_stand", "bulwark_stance"],
      ["bulwark_stance", "last_stand"],
    ] as const) {
      let t = {
        earned: 40,
        ranks: { ...survivor } as Record<string, number>,
      };
      delete t.ranks.fourth_wind;
      t = learnTalent(cat, t, chosen);
      expect(t.ranks[chosen]).toBe(1);
      expect(canLearn(cat, t, other)).toBe(false);
      expect(canLearn(cat, t, "fourth_wind")).toBe(true);
    }

    const unattuned = {
      earned: 40,
      ranks: {
        sharpened_edge: 3,
        footwork: 2,
        thick_skin: 1,
        heavy_swing: 2,
        bloodletting: 2,
        blood_fury: 2,
        thick_hide: 3,
      },
    };
    expect(canLearn(cat, unattuned, "last_stand")).toBe(false);
    expect(canLearn(cat, unattuned, "bulwark_stance")).toBe(false);
  });
});

describe("Sharp Edge weapon damage", () => {
  it("adds flat weapon damage for each full step of crit chance", () => {
    setTalentAbilities({
      ...emptyAbilities(),
      critWeaponDamage: { damage: 2, perCritPct: 8 },
    });
    try {
      expect(weaponFlatDamage(20)).toBe(4);
      expect(weaponFlatDamage(-5)).toBe(0);
    } finally {
      setTalentAbilities(emptyAbilities());
    }
  });
});
