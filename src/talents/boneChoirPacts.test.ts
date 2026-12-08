import { describe, expect, it } from "vitest";
import shipped from "../../public/data/talents.json";
import { normalizeTalents } from "../core/data/normalizeTalents";
import {
  emptyAbilities,
  talentAbilities,
  talentBonus,
  type TalentAbilities,
} from "./talentLogic";
import type { TalentCatalog, TalentPactDef } from "./talentTypes";

type ShippedRaw = {
  trees: Array<{ attunement: unknown[]; nodes: Array<{ perRank: unknown }> }>;
};

/**
 * The shipped catalog with every node and attunement passive emptied: spend in
 * a tree still earns pact ranks, but only the pact arms anything, so a rank's
 * effect reads on its own. Unlike the fixture ranks, these tests pin the
 * Bone Choir pacts as they actually ship.
 */
function pactCatalog(): TalentCatalog {
  const raw = structuredClone(shipped) as unknown as ShippedRaw;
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
  if (!pact) throw new Error(`talents.json has no pact named ${name}`);
  return pact;
}

function firstNodeIn(treeId: string): string {
  const tree = CATALOG.trees.find((t) => t.id === treeId);
  if (!tree?.nodes[0]) throw new Error(`talents.json has no tree ${treeId}`);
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

/** The modifiers and abilities a pact rank arms on the shipped data. */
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

describe("shipped Grave Hour", () => {
  const pact = pactNamed("Grave Hour");

  it("is still the Bone Choir–Kairos pact", () => {
    expect(pact.id).toBe("grave_hour");
    expect(pact.trees).toEqual(["bonechoir", "kairos"]);
  });

  it("arms cooldowns, frost, then the allies' slow aura", () => {
    expect(armedAt(pact, 1)).toEqual({
      modifiers: [{ stat: "cooldownPct", value: 4 }],
      abilities: {},
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [
        { stat: "cooldownPct", value: 4 },
        { stat: "elementDamagePct", element: "frost", value: 12 },
      ],
      abilities: {},
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [
        { stat: "cooldownPct", value: 4 },
        { stat: "elementDamagePct", element: "frost", value: 12 },
        { stat: "cooldownPct", value: 5 },
        { stat: "spellPowerPct", value: 6 },
      ],
      abilities: { allySlowAura: { radiusWu: 70, slowPct: 40 } },
    });
  });
});

describe("shipped Roll the Bones", () => {
  const pact = pactNamed("Roll the Bones");

  it("keeps the Bone Choir–Wager pairing", () => {
    expect(pact.id).toBe("grave_gamble");
    expect(pact.trees).toEqual(["bonechoir", "wager"]);
  });

  it("arms crit and shadow, then heads spell vamp, then ally crit", () => {
    const crit = [
      { stat: "critChancePct", value: 1 },
      { stat: "critDamagePct", value: 1 },
      { stat: "elementDamagePct", element: "shadow", value: 5 },
    ];
    expect(armedAt(pact, 1)).toEqual({ modifiers: crit, abilities: {} });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: crit,
      abilities: { coinHeadsSpellVampPct: 4 },
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: crit,
      abilities: {
        coinHeadsSpellVampPct: 4,
        allyCrit: { chancePct: 20, damagePct: 30 },
      },
    });
  });
});

describe("shipped Undying", () => {
  const pact = pactNamed("Undying");

  it("is still the Bone Choir–Survivor pact", () => {
    expect(pact.id).toBe("undying_choir");
    expect(pact.trees).toEqual(["bonechoir", "survivor"]);
  });

  it("arms max HP, then low-health spell vamp, then max HP per ally", () => {
    expect(armedAt(pact, 1)).toEqual({
      modifiers: [{ stat: "maxHp", value: 10 }],
      abilities: {},
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [{ stat: "maxHp", value: 10 }],
      abilities: {
        lowHpSpellVamp: { maxPct: 4, fromHpPct: 50 },
      },
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [{ stat: "maxHp", value: 10 }],
      abilities: {
        lowHpSpellVamp: { maxPct: 4, fromHpPct: 50 },
        summonedMaxHp: { pctPerAlly: 5 },
      },
    });
  });
});
