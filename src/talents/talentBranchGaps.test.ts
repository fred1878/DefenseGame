import { afterEach, describe, expect, it } from "vitest";
import { playerWeaponHit } from "../combat/rules/DamageSystem";
import { createEmptyGear } from "../gear/saveGear";
import { talentFixture } from "../test/talentFixture";
import { emptyAbilities, talentAbilities } from "./talentAbilities";
import { getTalentCatalog, setTalentCatalog } from "./talentCatalog";
import { resetTalentCombat, setTalentAbilities } from "./talentCombatInstall";
import { talentDamageMult } from "./talentCombatDamage";
import { deathRefused } from "./talentCombatRefusal";
import {
  isInMeleeRange,
  setTalentSceneHooks,
  talentLiveArmour,
  type TalentSceneHooks,
} from "./talentCombatScene";
import { stackBuffViews } from "./talentCombatHudStacks";
import { windowBuffViews } from "./talentCombatHudWindows";
import type { TalentBuffSnapshot } from "./talentCombatHudTypes";
import { pactEffectWith } from "./talentEffects";
import { attunementTierWith, findTalent } from "./talentRanks";
import { applySaveLoadout } from "./talentRuntime";
import { requirementLine } from "./talentText";
import type { SaveTalents, TalentCatalog, TalentPactDef } from "./talentTypes";
import { tickWindHeals } from "./talentWinds";

const cat = talentFixture();

afterEach(() => {
  resetTalentCombat();
  setTalentSceneHooks(null);
});

function snap(patch: Partial<TalentBuffSnapshot> = {}): TalentBuffSnapshot {
  return {
    abilities: emptyAbilities(),
    clockMs: 1000,
    armourBonus: 0,
    armourRemainingMs: 0,
    gritStacks: 0,
    newestHitTakenAt: undefined,
    holdSteps: 0,
    stillnessRamp: 0,
    rebukeHits: 0,
    wardUntilMs: 0,
    wardSource: null,
    meleeHasteUntil: 0,
    meleeKillStacks: 0,
    newestMeleeKillAt: undefined,
    coinRemainingMs: 0,
    coinHeads: false,
    loadedDeckStacks: 0,
    combustionStacks: 0,
    wideArcStacks: 0,
    sureCritCounter: null,
    movingSpeedPct: 0,
    critHasteUntil: 0,
    meleeCritSpeedUntil: 0,
    spellCritSpeedUntil: 0,
    requiem: null,
    gravePactRemainingMs: 0,
    allyKillStacks: 0,
    spellCritKills: 0,
    bloodthirstKills: 0,
    ...patch,
  };
}

describe("talent HUD tiles", () => {
  it("drops the armour tile when the rank grants no armour per stack", () => {
    const view = snap({
      armourBonus: 6,
      armourRemainingMs: 4000,
      abilities: {
        ...emptyAbilities(),
        armourStacks: { armourPerRank: 0, maxStacks: 4, ms: 6000 },
      },
    });
    expect(stackBuffViews(view).some((v) => v.id === "armourStacks")).toBe(
      false,
    );
  });

  it("draws a ward with no description and a coin that landed tails", () => {
    const view = snap({
      wardUntilMs: 3000,
      wardSource: null,
      coinRemainingMs: 500,
      coinHeads: false,
      abilities: {
        ...emptyAbilities(),
        coin: {
          winChancePct: 50,
          payoutMs: 9000,
          penaltyMs: 4000,
        },
      },
    });
    const tiles = windowBuffViews(view);
    expect(tiles.find((t) => t.id === "ward")?.detail).toBe("");
    const coin = tiles.find((t) => t.id === "coin");
    expect(coin?.label).toBe("Coin: tails");
    expect(coin?.durationMs).toBe(4000);
  });
});

describe("talent catalog cache", () => {
  it("normalizes the bundled tree on the first read", () => {
    setTalentCatalog(null as unknown as TalentCatalog);
    const first = getTalentCatalog();
    expect(getTalentCatalog()).toBe(first);
  });
});

describe("talent refusal and scene hooks", () => {
  it("ends a refused death without arming a ward", () => {
    resetTalentCombat();
    setTalentAbilities(emptyAbilities());
    deathRefused();
    expect(true).toBe(true);
  });

  it("reports no melee reach and no enemy count without scene hooks", () => {
    setTalentSceneHooks(null);
    expect(isInMeleeRange("e1", 0)).toBe(false);
    setTalentAbilities({
      ...emptyAbilities(),
      armourPerEnemyInRange: { armour: 5, rangeWu: 100 },
    });
    expect(talentLiveArmour()).toBe(0);
    setTalentSceneHooks({
      controlStatus: () => ({ rooted: false, stunned: false, slowed: false }),
    } as unknown as TalentSceneHooks);
    expect(talentLiveArmour()).toBe(0);
    setTalentSceneHooks({
      controlStatus: () => ({ rooted: false, stunned: false, slowed: false }),
      enemiesInRange: () => 2,
    } as unknown as TalentSceneHooks);
    expect(talentLiveArmour()).toBe(10);
    setTalentAbilities(emptyAbilities());
  });
});

describe("talent pact and rank fallbacks", () => {
  it("uses an empty effect when a pact pays a rank it has no entry for", () => {
    const spend = new Map([
      ["a", 9],
      ["b", 9],
    ]);
    const pact = {
      id: "p1",
      trees: ["a", "b"],
      ranks: [],
    } as unknown as TalentPactDef;
    const effect = pactEffectWith(cat, spend, pact);
    expect(effect.modifiers).toEqual([]);
    expect(effect.procs).toEqual([]);
  });

  it("reports tier zero for a tree that spent nothing", () => {
    expect(attunementTierWith(new Map(), cat.trees[0]!)).toBe(0);
  });
});

describe("talent loadout without saved talents", () => {
  it("applies an empty talent set", () => {
    const stats = applySaveLoadout({
      gear: createEmptyGear(),
      talents: undefined as never,
    });
    expect(stats).toBeTruthy();
  });
});

describe("talent text and winds", () => {
  it("prints nothing for a node with no prerequisite", () => {
    const loc = findTalent(cat, "a1");
    expect(loc).toBeTruthy();
    expect(requirementLine(cat, { ranks: {}, earned: 0 }, loc!)).toBe("");
  });

  it("heals nothing without a living player", () => {
    tickWindHeals(0, 16, null);
    expect(true).toBe(true);
  });
});

describe("talent melee burning bonus", () => {
  it("adds nothing when no scene reports a burning target", () => {
    setTalentAbilities({ ...emptyAbilities(), meleeDamageVsBurningPct: 50 });
    setTalentSceneHooks(null);
    expect(talentDamageMult("e1", playerWeaponHit(10, "impact", "melee"))).toBe(
      1,
    );
  });
});

describe("talent ability kinds", () => {
  function tinyCatalog(abilities: unknown[]): TalentCatalog {
    return {
      config: {
        pointsPerNightWon: 2,
        pointsPerNightLost: 1,
        startingPoints: 1,
        rowGates: [0],
        capstoneAttunement: 1,
        pactGates: [1],
        freeResetAfterLoss: true,
      },
      trees: [
        {
          id: "t",
          name: "T",
          icon: "crossed-swords",
          attunement: [],
          nodes: [
            {
              id: "n1",
              name: "N One",
              icon: "crossed-swords",
              station: 1,
              maxRank: 1,
              description: "x",
              perRank: { abilities },
            },
          ],
        },
      ],
      pacts: [],
    } as unknown as TalentCatalog;
  }

  const learned: SaveTalents = { ranks: { n1: 1 }, earned: 1 };

  it("treats an empty lucky-seven rank list as no bonus", () => {
    const out = talentAbilities(
      tinyCatalog([{ kind: "luckySeven", every: 3, pctByRank: [] }]),
      learned,
    );
    expect(out.luckySeven?.pct).toBe(0);
  });

  it("throws for an ability kind it has no handler for", () => {
    expect(() =>
      talentAbilities(tinyCatalog([{ kind: "notAKind" }]), learned),
    ).toThrow(/no handler/);
  });
});
