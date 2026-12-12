import { describe, expect, it } from "vitest";
import { normalizeTalents } from "../core/data/normalizeTalents";
import { talentBonus } from "./talentEffects";
import {
  emptyAbilities,
  talentAbilities,
  type TalentAbilities,
} from "./talentAbilities";
import type { TalentCatalog, TalentPactDef } from "./talentTypes";

// The pact ranks this file reads, written here rather than taken from the
// shipped data, so a balance change never fails this test.
const COOLDOWN = { stat: "cooldownPct", value: 3 };
const SECOND_COOLDOWN = { stat: "cooldownPct", value: 4 };
const FROST = { stat: "elementDamagePct", element: "frost", value: 8 };
const VAMP = { stat: "spellVampPct", value: 2 };
const SLOW_RADIUS_WU = 50;
const SLOW_PCT = 25;
const CRIT_CHANCE = { stat: "critChancePct", value: 2 };
const CRIT_DAMAGE = { stat: "critDamagePct", value: 3 };
const SHADOW = { stat: "elementDamagePct", element: "shadow", value: 6 };
const COIN_VAMP_PCT = 3;
const ALLY_CRIT_CHANCE_PCT = 15;
const ALLY_CRIT_DAMAGE_PCT = 20;
const MAX_HP = { stat: "maxHp", value: 7 };
const LOW_HP_VAMP_PCT = 3;
const LOW_HP_FROM_PCT = 45;
const SUMMON_HP_PCT_PER_ALLY = 4;

/** One empty station-I node: only a pact arms anything. */
function treeRow(id: string, name: string) {
  return {
    id,
    name,
    icon: "skull",
    attunement: [{}, {}, {}],
    nodes: [
      {
        id: `${id}_node`,
        name: `${name} Node`,
        icon: "skull",
        station: 1,
        maxRank: 1,
        description: "Fixture node.",
        perRank: {},
      },
    ],
  };
}

/** A small catalog with the three Bone Choir pacts written inline. */
function fixtureCatalog(): TalentCatalog {
  return normalizeTalents({
    config: {
      pointsPerNightWon: 2,
      pointsPerNightLost: 1,
      startingPoints: 0,
      rowGates: [0],
      capstoneAttunement: 2,
      pactGates: [2, 4, 6],
      freeResetAfterLoss: true,
    },
    trees: [
      treeRow("bonechoir", "Bone Choir"),
      treeRow("kairos", "Kairos"),
      treeRow("wager", "Wager"),
      treeRow("survivor", "Survivor"),
    ],
    pacts: [
      {
        id: "grave_hour",
        name: "Grave Hour",
        icon: "refresh",
        trees: ["bonechoir", "kairos"],
        ranks: [
          { modifiers: [COOLDOWN] },
          { modifiers: [COOLDOWN, FROST] },
          {
            modifiers: [COOLDOWN, FROST, SECOND_COOLDOWN, VAMP],
            abilities: [
              {
                kind: "allySlowAura",
                radiusWu: SLOW_RADIUS_WU,
                slowPct: SLOW_PCT,
              },
            ],
          },
        ],
      },
      {
        id: "grave_gamble",
        name: "Roll the Bones",
        icon: "star",
        trees: ["bonechoir", "wager"],
        ranks: [
          { modifiers: [CRIT_CHANCE, CRIT_DAMAGE, SHADOW] },
          {
            modifiers: [CRIT_CHANCE, CRIT_DAMAGE, SHADOW],
            abilities: [{ kind: "coinHeadsSpellVamp", pct: COIN_VAMP_PCT }],
          },
          {
            modifiers: [CRIT_CHANCE, CRIT_DAMAGE, SHADOW],
            abilities: [
              { kind: "coinHeadsSpellVamp", pct: COIN_VAMP_PCT },
              {
                kind: "allyCrit",
                chancePct: ALLY_CRIT_CHANCE_PCT,
                damagePct: ALLY_CRIT_DAMAGE_PCT,
              },
            ],
          },
        ],
      },
      {
        id: "undying_choir",
        name: "Undying",
        icon: "sparkles",
        trees: ["bonechoir", "survivor"],
        ranks: [
          { modifiers: [MAX_HP] },
          {
            modifiers: [MAX_HP],
            abilities: [
              {
                kind: "lowHpSpellVamp",
                maxPct: LOW_HP_VAMP_PCT,
                fromHpPct: LOW_HP_FROM_PCT,
              },
            ],
          },
          {
            modifiers: [MAX_HP],
            abilities: [
              {
                kind: "lowHpSpellVamp",
                maxPct: LOW_HP_VAMP_PCT,
                fromHpPct: LOW_HP_FROM_PCT,
              },
              { kind: "summonedMaxHp", pctPerAlly: SUMMON_HP_PCT_PER_ALLY },
            ],
          },
        ],
      },
    ],
  });
}

const CATALOG = fixtureCatalog();

function pactNamed(name: string): TalentPactDef {
  const pact = CATALOG.pacts.find((p) => p.name === name);
  if (!pact) throw new Error(`fixture has no pact named ${name}`);
  return pact;
}

function firstNodeIn(treeId: string): string {
  const tree = CATALOG.trees.find((t) => t.id === treeId);
  if (!tree?.nodes[0]) throw new Error(`fixture has no tree ${treeId}`);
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

/** The modifiers and abilities a pact rank arms. */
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

describe("Grave Hour", () => {
  const pact = pactNamed("Grave Hour");

  it("is the Bone Choir–Kairos pact", () => {
    expect(pact.id).toBe("grave_hour");
    expect(pact.trees).toEqual(["bonechoir", "kairos"]);
  });

  it("arms cooldowns, frost, then the allies' slow aura", () => {
    expect(armedAt(pact, 1)).toEqual({
      modifiers: [COOLDOWN],
      abilities: {},
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [COOLDOWN, FROST],
      abilities: {},
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [COOLDOWN, FROST, SECOND_COOLDOWN, VAMP],
      abilities: {
        allySlowAura: { radiusWu: SLOW_RADIUS_WU, slowPct: SLOW_PCT },
      },
    });
  });
});

describe("Roll the Bones", () => {
  const pact = pactNamed("Roll the Bones");

  it("keeps the Bone Choir–Wager pairing", () => {
    expect(pact.id).toBe("grave_gamble");
    expect(pact.trees).toEqual(["bonechoir", "wager"]);
  });

  it("arms crit and shadow, then heads spell vamp, then ally crit", () => {
    const crit = [CRIT_CHANCE, CRIT_DAMAGE, SHADOW];
    expect(armedAt(pact, 1)).toEqual({ modifiers: crit, abilities: {} });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: crit,
      abilities: { coinHeadsSpellVampPct: COIN_VAMP_PCT },
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: crit,
      abilities: {
        coinHeadsSpellVampPct: COIN_VAMP_PCT,
        allyCrit: {
          chancePct: ALLY_CRIT_CHANCE_PCT,
          damagePct: ALLY_CRIT_DAMAGE_PCT,
        },
      },
    });
  });
});

describe("Undying", () => {
  const pact = pactNamed("Undying");

  it("is the Bone Choir–Survivor pact", () => {
    expect(pact.id).toBe("undying_choir");
    expect(pact.trees).toEqual(["bonechoir", "survivor"]);
  });

  it("arms max HP, then low-health spell vamp, then max HP per ally", () => {
    expect(armedAt(pact, 1)).toEqual({
      modifiers: [MAX_HP],
      abilities: {},
    });
    expect(armedAt(pact, 2)).toEqual({
      modifiers: [MAX_HP],
      abilities: {
        lowHpSpellVamp: {
          maxPct: LOW_HP_VAMP_PCT,
          fromHpPct: LOW_HP_FROM_PCT,
        },
      },
    });
    expect(armedAt(pact, 3)).toEqual({
      modifiers: [MAX_HP],
      abilities: {
        lowHpSpellVamp: {
          maxPct: LOW_HP_VAMP_PCT,
          fromHpPct: LOW_HP_FROM_PCT,
        },
        summonedMaxHp: { pctPerAlly: SUMMON_HP_PCT_PER_ALLY },
      },
    });
  });
});
