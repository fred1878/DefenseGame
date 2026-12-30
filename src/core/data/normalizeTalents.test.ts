import { describe, expect, it } from "vitest";
import shipped from "../../../public/data/talents.json";
import { talentFixtureRaw } from "../../test/talentFixture";
import { ConfigLoadError } from "./configValidation";
import { normalizeTalents } from "./normalizeTalents";

type Raw = Record<string, unknown> & {
  config: Record<string, unknown>;
  trees: Array<
    Record<string, unknown> & { nodes: Array<Record<string, unknown>> }
  >;
  pacts: Array<Record<string, unknown>>;
};

function mutate(fn: (raw: Raw) => void): unknown {
  const raw = talentFixtureRaw() as unknown as Raw;
  fn(raw);
  return raw;
}

describe("normalizeTalents", () => {
  it("loads the shipped trees: seven trees, five stations, pick-one at III and V", () => {
    const cat = normalizeTalents(shipped);
    expect(cat.trees.map((t) => t.name)).toEqual([
      "Blade",
      "Destruction",
      "Bone Choir",
      "Kairos",
      "Wager",
      "Survivor",
      "Defender",
    ]);
    // Defender holds the ten ranged nodes until its own kit is written.
    expect(cat.trees.find((t) => t.id === "defender")?.nodes).toHaveLength(10);
    expect(cat.config.rowGates).toHaveLength(5);
    for (const tree of cat.trees.filter((t) => t.nodes.length > 0)) {
      expect(tree.attunement).toHaveLength(3);
      const stations = new Set(tree.nodes.map((n) => n.station));
      expect(stations).toEqual(new Set([1, 2, 3, 4, 5]));
      const pickOne = tree.nodes.filter((n) => n.group === `${tree.id}_3`);
      expect(pickOne).toHaveLength(2);
      expect(pickOne.every((n) => n.station === 3 && n.attunement === 2)).toBe(
        true,
      );
      const order = shipped.trees
        .find((t) => t.id === tree.id)!
        .nodes.map((n) => n.station);
      expect(order).toEqual([...order].sort((a, b) => a - b));
      const capstones = tree.nodes.filter((n) => n.station === 5);
      // A pick-one pair, plus Blade's solo capstone (Ironclad).
      expect(capstones.filter((n) => n.group === `${tree.id}_5`)).toHaveLength(
        2,
      );
      expect(capstones.length).toBeGreaterThanOrEqual(2);
      // Survivor's winds and Nine Lives also sit at station V (five nodes).
      expect(capstones.length).toBeLessThanOrEqual(5);
    }
    // One pact for every pair of the seven trees.
    expect(cat.pacts).toHaveLength(21);
    for (const pact of cat.pacts) expect(pact.ranks).toHaveLength(3);
  });

  it("allows a same-station chain but no dependency loop", () => {
    const same = talentFixtureRaw() as unknown as Raw;
    same.trees[0]!.nodes.find((n) => n.id === "a2y")!.requires = [
      { node: "a2x", minRank: 1 },
    ];
    expect(() => normalizeTalents(same)).not.toThrow();

    const loop = talentFixtureRaw() as unknown as Raw;
    loop.trees[0]!.nodes.find((n) => n.id === "a2x")!.requires = [
      { node: "a2y", minRank: 1 },
    ];
    loop.trees[0]!.nodes.find((n) => n.id === "a2y")!.requires = [
      { node: "a2x", minRank: 1 },
    ];
    expect(() => normalizeTalents(loop)).toThrow(/dependency cycle/);
  });

  it("defaults optional fields", () => {
    const cat = normalizeTalents(talentFixtureRaw());
    const b2 = cat.trees[1]!.nodes.find((n) => n.id === "b2")!;
    expect(b2.requires).toEqual([]);
    expect(b2.perRank).toEqual({ modifiers: [], procs: [] });
    expect(b2.group).toBeUndefined();
    expect(cat.trees[0]!.nodes.find((n) => n.id === "a2x")!.group).toBe("a2");
  });

  it.each([
    [
      "bad station",
      (r: Raw) => {
        r.trees[0]!.nodes[0]!.station = 0;
      },
      /station/,
    ],
    [
      "duplicate id",
      (r: Raw) => {
        r.trees[1]!.nodes[0]!.id = "a1";
      },
      /Duplicate talent id a1/,
    ],
    [
      "unknown parent",
      (r: Raw) => {
        r.trees[0]!.nodes[1]!.requires = [{ node: "zzz", minRank: 1 }];
      },
      /requires unknown zzz/,
    ],
    [
      "parent below the child",
      (r: Raw) => {
        r.trees[0]!.nodes[0]!.requires = [{ node: "a3", minRank: 1 }];
      },
      /below station/,
    ],
    [
      "parent in another tree",
      (r: Raw) => {
        r.trees[0]!.nodes[1]!.requires = [{ node: "b1", minRank: 1 }];
      },
      /another tree/,
    ],
    [
      "wrong attunement count",
      (r: Raw) => {
        (r.trees[0]!.attunement as unknown[]).pop();
      },
      /attunement tiers/,
    ],
    [
      "station past the ladder",
      (r: Raw) => {
        r.trees[0]!.nodes[3]!.station = 9;
      },
      /rowGates lists/,
    ],
    [
      "duplicate pact pair",
      (r: Raw) => {
        r.pacts.push({ ...(r.pacts[0] as object) });
      },
      /pact/i,
    ],
    [
      "pact with too few ranks",
      (r: Raw) => {
        r.pacts[0]!.ranks = [];
      },
      /pactGates lists 3/,
    ],
    [
      "pact rank that drops a bonus from the rank below",
      (r: Raw) => {
        r.pacts[0]!.ranks = [
          { modifiers: [{ stat: "armour", value: 4 }] },
          {
            modifiers: [
              { stat: "armour", value: 4 },
              { stat: "maxHp", value: 8 },
            ],
          },
          { modifiers: [{ stat: "maxHp", value: 8 }] },
        ];
      },
      /rank 3 drops armour 4 \(modifier\) from rank 2/,
    ],
    [
      "pact rank that drops one copy of a repeated bonus",
      (r: Raw) => {
        r.pacts[0]!.ranks = [
          { modifiers: [{ stat: "armour", value: 4 }] },
          {
            modifiers: [
              { stat: "armour", value: 4 },
              { stat: "armour", value: 4 },
            ],
          },
          { modifiers: [{ stat: "armour", value: 4 }] },
        ];
      },
      /rank 3 drops armour 4 \(modifier\) from rank 2/,
    ],
    [
      "negative config",
      (r: Raw) => {
        r.config.startingPoints = -1;
      },
      /config.startingPoints/,
    ],
    [
      "bad modifier stat",
      (r: Raw) => {
        r.trees[0]!.nodes[0]!.perRank = {
          modifiers: [{ stat: "luck", value: 1 }],
        };
      },
      /perRank.modifiers\[0\].stat/,
    ],
  ])("rejects %s", (_name, fn, err) => {
    expect(() => normalizeTalents(mutate(fn))).toThrow(err);
  });
});

describe("normalizeTalents structural guards", () => {
  it.each([
    [
      "gates that are not strictly increasing",
      (r: Raw) => {
        r.config.rowGates = [0, 4, 2];
      },
    ],
    [
      "an empty gate list",
      (r: Raw) => {
        r.config.rowGates = [];
      },
    ],
    [
      "a pact that names a single tree",
      (r: Raw) => {
        r.pacts[0]!.trees = ["a"];
      },
    ],
    [
      "a pact naming an unknown tree",
      (r: Raw) => {
        r.pacts[0]!.trees = ["a", "gone"];
      },
    ],
    [
      "a pact pairing a tree with itself",
      (r: Raw) => {
        r.pacts[0]!.trees = ["a", "a"];
      },
    ],
    [
      "a duplicate pact pair",
      (r: Raw) => {
        r.pacts.push({ ...r.pacts[0], id: "p2" });
      },
    ],
    [
      "a pick-one group spanning two stations",
      (r: Raw) => {
        r.trees[0]!.nodes[3]!.group = "a2";
      },
    ],
    [
      "an empty tree list",
      (r: Raw) => {
        r.trees = [];
      },
    ],
  ])("rejects %s", (_name, fn) => {
    expect(() => normalizeTalents(mutate(fn))).toThrow(ConfigLoadError);
  });

  it("accepts a stack that repeats its bonuses and appends a second copy", () => {
    const cat = normalizeTalents(
      mutate((r: Raw) => {
        r.pacts[0]!.ranks = [
          { modifiers: [{ stat: "armour", value: 4 }] },
          {
            modifiers: [
              { stat: "armour", value: 4 },
              { stat: "armour", value: 4 },
            ],
          },
          {
            modifiers: [
              { stat: "armour", value: 4 },
              { stat: "armour", value: 4 },
              { stat: "armour", value: 4 },
            ],
          },
        ];
      }),
    );
    expect(cat.pacts[0]!.ranks[2]!.modifiers).toHaveLength(3);
  });

  it("accepts a rank whose entries were written in another order", () => {
    const cat = normalizeTalents(
      mutate((r: Raw) => {
        r.pacts[0]!.ranks = [
          {
            modifiers: [
              { stat: "armour", value: 4 },
              { stat: "maxHp", value: 8 },
            ],
          },
          {
            modifiers: [
              { stat: "maxHp", value: 8 },
              { stat: "armour", value: 4 },
              { stat: "damagePct", value: 5 },
            ],
          },
          {
            modifiers: [
              { stat: "damagePct", value: 5 },
              { stat: "maxHp", value: 8 },
              { stat: "armour", value: 4 },
            ],
          },
        ];
      }),
    );
    expect(cat.pacts[0]!.ranks).toHaveLength(3);
  });

  it("treats an absent attunement entry as an empty effect", () => {
    const cat = normalizeTalents(
      mutate((r: Raw) => {
        const tree = r.trees[0] as unknown as { attunement: unknown[] };
        tree.attunement[0] = undefined;
      }),
    );
    expect(cat.trees[0]!.attunement[0]).toEqual({ modifiers: [], procs: [] });
  });
});
