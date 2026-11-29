import { normalizeTalents } from "../core/data/normalizeTalents";
import type { TalentCatalog } from "../talents/talentTypes";

/**
 * Small inline `talents.json` for unit tests (not the shipped trees).
 *
 * Alpha: a1 (station I) → pick-one a2x / a2y (station II) → a3 (station III).
 * Beta: b1 (station I) and b2 (station II, no chain).
 */
export function talentFixtureRaw(): Record<string, unknown> {
  return {
    config: {
      pointsPerNightWon: 2,
      pointsPerNightLost: 1,
      startingPoints: 1,
      rowGates: [0, 2, 4],
      treeCap: 4,
      capstoneAttunement: 2,
      pactGates: [1, 2, 3],
      freeResetAfterLoss: true,
    },
    trees: [
      {
        id: "a",
        name: "Alpha",
        icon: "sword",
        attunement: [
          { modifiers: [{ stat: "armour", value: 2 }] },
          { modifiers: [{ stat: "maxHp", value: 4 }] },
          { modifiers: [{ stat: "damagePct", value: 3 }] },
        ],
        nodes: [
          {
            id: "a1",
            name: "A One",
            icon: "sword",
            station: 1,
            maxRank: 2,
            description: "Hit harder.",
            perRank: { modifiers: [{ stat: "meleeDamage", value: 3 }] },
          },
          {
            id: "a2x",
            name: "A Two X",
            icon: "wind",
            station: 2,
            group: "a2",
            maxRank: 1,
            requires: [{ node: "a1", minRank: 1 }],
            description: "Faster.",
            perRank: { modifiers: [{ stat: "cooldownPct", value: 10 }] },
          },
          {
            id: "a2y",
            name: "A Two Y",
            icon: "shield",
            station: 2,
            group: "a2",
            maxRank: 1,
            requires: [{ node: "a1", minRank: 1 }],
            description: "Stun.",
            perRank: {
              procs: [{ kind: "stun", chancePct: 10, ms: 300 }],
            },
          },
          {
            id: "a3",
            name: "A Three",
            icon: "star",
            station: 3,
            maxRank: 2,
            description: "Tough.",
            perRank: {
              modifiers: [
                { stat: "maxHp", value: 5 },
                { stat: "spellCooldownPct", spell: "meteor", value: 5 },
              ],
            },
          },
        ],
      },
      {
        id: "b",
        name: "Beta",
        icon: "bow",
        attunement: [
          { modifiers: [{ stat: "rangedDamage", value: 1 }] },
          { modifiers: [{ stat: "attackSpeedPct", value: 2 }] },
          { modifiers: [{ stat: "damagePct", value: 2 }] },
        ],
        nodes: [
          {
            id: "b1",
            name: "B One",
            icon: "bow",
            station: 1,
            maxRank: 2,
            description: "Fire!",
            perRank: {
              modifiers: [
                { stat: "elementDamagePct", element: "fire", value: 10 },
                { stat: "spellDamagePct", spell: "meteor", value: 5 },
              ],
            },
          },
          {
            id: "b2",
            name: "B Two",
            icon: "target",
            station: 2,
            maxRank: 1,
            description: "No chain listed.",
            perRank: {},
          },
        ],
      },
    ],
    pacts: [
      {
        id: "p1",
        name: "Pact One",
        icon: "link",
        trees: ["a", "b"],
        ranks: [
          { modifiers: [{ stat: "attackSpeedPct", value: 4 }] },
          { modifiers: [{ stat: "damagePct", value: 4 }] },
          {
            modifiers: [
              { stat: "damagePct", value: 6 },
              { stat: "attackSpeedPct", value: 8 },
            ],
          },
        ],
      },
    ],
  };
}

export function talentFixture(): TalentCatalog {
  return normalizeTalents(talentFixtureRaw());
}
