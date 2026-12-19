import { describe, expect, it } from "vitest";
import fixture from "../test/fixtures/pact-ranks.json";
import { normalizeTalents } from "../core/data/normalizeTalents";
import { talentBonus } from "./talentEffects";
import {
  emptyAbilities,
  talentAbilities,
  type TalentAbilities,
} from "./talentAbilities";
import type { TalentCatalog, TalentPactDef } from "./talentTypes";

type FixtureRaw = {
  trees: Array<{ attunement: unknown[]; nodes: Array<{ perRank: unknown }> }>;
};

/**
 * An inline `talents.json` (`src/test/fixtures/pact-ranks.json`): five trees
 * with one node each and the four Destruction pacts, copied as they were
 * written. It is a fixture, not the shipped file, so a later balance change to
 * `public/data/talents.json` does not break these tests.
 *
 * Every node and attunement passive is emptied: spend in a tree still earns
 * pact ranks, but only the pact arms anything, so a rank's effect reads on
 * its own.
 */
function pactCatalog(): TalentCatalog {
  const raw = structuredClone(fixture) as unknown as FixtureRaw;
  for (const tree of raw.trees) {
    tree.attunement = [{}, {}, {}];
    for (const node of tree.nodes) {
      node.perRank = { modifiers: [], procs: [], abilities: [] };
    }
  }
  return normalizeTalents(raw);
}

const CATALOG = pactCatalog();

function pactNamed(name: string): TalentPactDef {
  const pact = CATALOG.pacts.find((p) => p.name === name);
  if (!pact) throw new Error(`the fixture has no pact named ${name}`);
  return pact;
}

function firstNodeIn(treeId: string): string {
  const tree = CATALOG.trees.find((t) => t.id === treeId);
  if (!tree?.nodes[0]) throw new Error(`the fixture has no tree ${treeId}`);
  return tree.nodes[0].id;
}

/** Abilities a rank changed from their off state. */
function armedAbilities(abilities: TalentAbilities): Record<string, unknown> {
  const base = emptyAbilities() as unknown as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(abilities).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(base[key]),
    ),
  );
}

/** The modifiers and abilities a pact rank arms on the fixture. */
function armedAt(pact: TalentPactDef, rank: number) {
  const gate = CATALOG.config.pactGates[rank - 1]!;
  const [treeA, treeB] = pact.trees;
  const talents = {
    ranks: { [firstNodeIn(treeA)]: gate, [firstNodeIn(treeB)]: gate },
    earned: gate * 2,
  };
  return {
    modifiers: talentBonus(CATALOG, talents).modifiers,
    abilities: armedAbilities(talentAbilities(CATALOG, talents)),
  };
}

const FIRE_SHADOW = [
  { stat: "elementDamagePct", element: "fire", value: 12 },
  { stat: "elementDamagePct", element: "shadow", value: 12 },
];

describe("Burning Effigy", () => {
  const pact = pactNamed("Burning Effigy");

  it("is still the Destruction–Bone Choir pact", () => {
    expect(pact.id).toBe("grave_fire");
    expect(pact.trees).toEqual(["destruction", "bonechoir"]);
  });

  it("arms fire and shadow damage, then spell vamp, then the burn", () => {
    expect(armedAt(pact, 1)).toEqual({
      modifiers: FIRE_SHADOW,
      abilities: {},
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [...FIRE_SHADOW, { stat: "spellVampPct", value: 2 }],
      abilities: {},
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [...FIRE_SHADOW, { stat: "spellVampPct", value: 2 }],
      abilities: {
        elementSpellBurn: {
          burnPct: 20,
          burnMs: 3000,
          explodePct: 50,
          radiusWu: 90,
        },
      },
    });
  });
});

describe("Warlock", () => {
  const pact = pactNamed("Warlock");

  it("is still the Destruction–Kairos pact", () => {
    expect(pact.id).toBe("bullet_time");
    expect(pact.trees).toEqual(["destruction", "kairos"]);
  });

  it("arms spell power, then DoT damage, then control duration", () => {
    expect(armedAt(pact, 1)).toEqual({
      modifiers: [{ stat: "spellPowerPct", value: 6 }],
      abilities: {},
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [
        { stat: "spellPowerPct", value: 6 },
        { stat: "dotDamagePct", value: 20 },
      ],
      abilities: {},
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [
        { stat: "spellPowerPct", value: 6 },
        { stat: "dotDamagePct", value: 20 },
        { stat: "cooldownPct", value: 8 },
      ],
      abilities: { controlDurationPct: 20 },
    });
  });
});

describe("Reckless Spellweaving", () => {
  const pact = pactNamed("Reckless Spellweaving");

  it("is still the Destruction–Wager pact", () => {
    expect(pact.id).toBe("long_odds");
    expect(pact.trees).toEqual(["destruction", "wager"]);
  });

  it("arms spell crit, then the free Fire Nova, then crit damage per kill", () => {
    expect(armedAt(pact, 1)).toEqual({
      modifiers: [],
      abilities: { spellCritChancePct: 4, spellCritDamagePct: 10 },
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [],
      abilities: {
        spellCritChancePct: 4,
        spellCritDamagePct: 10,
        coinHeadsFreeSpell: { spellId: "fire_nova" },
      },
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [],
      abilities: {
        spellCritChancePct: 4,
        spellCritDamagePct: 10,
        spellCritDamagePerKillPct: 1,
        coinHeadsFreeSpell: { spellId: "fire_nova" },
      },
    });
  });
});

describe("Last Ember", () => {
  const pact = pactNamed("Last Ember");

  it("is still the Destruction–Survivor pact", () => {
    expect(pact.id).toBe("last_ember");
    expect(pact.trees).toEqual(["destruction", "survivor"]);
  });

  it("arms HP and bombs, then armour, spell power and the free burst", () => {
    expect(armedAt(pact, 1)).toEqual({
      modifiers: [
        { stat: "maxHp", value: 9 },
        { stat: "bombDamagePct", value: 25 },
      ],
      abilities: {},
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [
        { stat: "maxHp", value: 9 },
        { stat: "bombDamagePct", value: 25 },
        { stat: "armour", value: 3 },
        { stat: "spellPowerPct", value: 5 },
      ],
      abilities: {
        lowHpFreeCasts: {
          hpPct: 25,
          spellId: "chain_lightning",
          casts: 3,
          intervalMs: 200,
        },
      },
    });
    // Rank 3 repeats rank 2 and adds its own HP and spell power.
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [
        { stat: "maxHp", value: 9 },
        { stat: "bombDamagePct", value: 25 },
        { stat: "armour", value: 3 },
        { stat: "spellPowerPct", value: 5 },
        { stat: "maxHp", value: 10 },
        { stat: "spellPowerPct", value: 6 },
      ],
      abilities: {
        lowHpFreeCasts: {
          hpPct: 25,
          spellId: "chain_lightning",
          casts: 3,
          intervalMs: 200,
        },
      },
    });
  });
});
