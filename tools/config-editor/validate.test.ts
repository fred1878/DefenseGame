/**
 * `windows.CONFIG_VALIDATE` is what stops Config Studio committing a document
 * boot cannot load, and `npm run check:data` runs the same file over the
 * checked-in JSON. The talent rules mirror `normalizeTalents`
 * (`src/core/data/normalizeTalents.ts`): one attunement row per tree, unique
 * node ids, chains that point down their own tree and never loop, pick-one
 * groups inside one station, the pact pairings, and pact ranks that repeat the
 * bonuses of the rank below them.
 *
 * The fixture is deliberately small and independent of `public/data`, so a
 * failure names the rule rather than a shipped value; the last test then runs
 * the same rules over the shipped file to catch a rule that is stricter than
 * boot.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isWholeBandParam } from "../../src/gear/gearTypes";

type Issue = { file: string; path: string; message: string };
type Validator = {
  validate: (file: string, doc: unknown, ctx?: object) => Issue[];
  validateAll: (docs: Record<string, unknown>, ctx?: object) => Issue[];
  isWholeBandParam: (key: string) => boolean;
};

const VALIDATOR_PATH = path.join(
  process.cwd(),
  "tools/config-editor/public/validate.js",
);

const validator = (() => {
  new Function(fs.readFileSync(VALIDATOR_PATH, "utf8"))();
  return (
    window as unknown as { CONFIG_VALIDATE: Validator }
  ).CONFIG_VALIDATE;
})();

type Modifier = {
  stat: string;
  value: number;
  element?: string;
  class?: string;
  spell?: string;
  school?: string;
};
type Proc = {
  kind: string;
  chancePct?: number;
  ms?: number;
  dps?: number;
  slowPct?: number;
  damageType?: string;
};
type Ability = { kind: string; [key: string]: unknown };
type Effect = {
  modifiers?: Modifier[];
  procs?: Proc[];
  abilities?: Ability[];
};
type Node = {
  id: string;
  name: string;
  icon: string;
  station: number;
  maxRank: number;
  description: string;
  group?: string;
  attunement?: number;
  requires?: { node: string; minRank: number }[];
  perRank?: Effect;
};
type Tree = {
  id: string;
  name: string;
  icon: string;
  nodes: Node[];
  attunement: Effect[];
};
type Pact = {
  id: string;
  name: string;
  icon: string;
  trees: string[];
  ranks: Effect[];
};
type Raw = {
  config: Record<string, unknown>;
  trees: Tree[];
  pacts: Pact[];
};

/** A tier is a fresh object per tree, so a mutation cannot leak between them. */
const tier = () => ({ modifiers: [{ stat: "armour", value: 1 }] });

/** The smallest document `normalizeTalents` accepts: two trees, one pact pair. */
function fixture(): Raw {
  return {
    config: {
      pointsPerNightWon: 2,
      pointsPerNightLost: 0,
      startingPoints: 2,
      rowGates: [0, 3, 6],
      capstoneAttunement: 2,
      pactGates: [4, 8],
      freeResetAfterLoss: true,
    },
    trees: [
      {
        id: "a",
        name: "A",
        icon: "a-icon",
        attunement: [tier(), tier(), tier()],
        nodes: [
          {
            id: "a1",
            name: "A one",
            icon: "a1-icon",
            station: 1,
            maxRank: 2,
            description: "The first node.",
            perRank: { modifiers: [{ stat: "armour", value: 1 }] },
          },
          {
            id: "a2",
            name: "A two",
            icon: "a2-icon",
            station: 2,
            maxRank: 2,
            description: "The second node.",
          },
        ],
      },
      {
        id: "b",
        name: "B",
        icon: "b-icon",
        attunement: [tier(), tier(), tier()],
        nodes: [
          {
            id: "b1",
            name: "B one",
            icon: "b1-icon",
            station: 1,
            maxRank: 1,
            description: "Another tree's node.",
          },
        ],
      },
    ],
    pacts: [
      {
        id: "p1",
        name: "A and B",
        icon: "pact-icon",
        trees: ["a", "b"],
        ranks: [{}, {}],
      },
    ],
  };
}

const issuesFor = (raw: Raw): Issue[] =>
  validator
    .validateAll({ "talents.json": raw }, {})
    .filter((issue) => issue.file === "talents.json");

function issuesAfter(mutate: (raw: Raw) => void): Issue[] {
  const raw = fixture();
  mutate(raw);
  return issuesFor(raw);
}

const REJECTS: {
  name: string;
  mutate: (raw: Raw) => void;
  path: string;
  message: RegExp;
}[] = [
  {
    name: "a prerequisite from no tree at all",
    mutate: (raw) => {
      raw.trees[0].nodes[1].requires = [{ node: "zzz", minRank: 1 }];
    },
    path: "trees.0.nodes.1.requires.0.node",
    message: /not a node in talents\.json/,
  },
  {
    name: "a prerequisite from another tree",
    mutate: (raw) => {
      raw.trees[0].nodes[1].requires = [{ node: "b1", minRank: 1 }];
    },
    path: "trees.0.nodes.1.requires.0.node",
    message: /in tree b, not a/,
  },
  {
    name: "a prerequisite at a later station",
    mutate: (raw) => {
      raw.trees[0].nodes[0].requires = [{ node: "a2", minRank: 1 }];
    },
    path: "trees.0.nodes.0.requires.0.node",
    message: /later station/,
  },
  {
    name: "a prerequisite rank below one",
    mutate: (raw) => {
      raw.trees[0].nodes[1].requires = [{ node: "a1", minRank: 0 }];
    },
    path: "trees.0.nodes.1.requires.0.minRank",
    message: /1 or more/,
  },
  {
    name: "a duplicate node id in another tree",
    mutate: (raw) => {
      raw.trees[1].nodes[0].id = "a1";
    },
    path: "trees.1.nodes.0.id",
    message: /duplicate talent id/,
  },
  {
    name: "a tree with two attunement tiers",
    mutate: (raw) => {
      raw.trees[0].attunement.pop();
    },
    path: "trees.0.attunement",
    message: /boot expects 3/,
  },
  {
    name: "a node past the last station gate",
    mutate: (raw) => {
      raw.trees[0].nodes[0].station = 9;
    },
    path: "trees.0.nodes.0.station",
    message: /past the last station/,
  },
  {
    name: "station gates that do not ascend",
    mutate: (raw) => {
      raw.config.rowGates = [0, 4, 2];
    },
    path: "config.rowGates.2",
    message: /above the rung before it/,
  },
  {
    name: "a pick-one group spanning two stations",
    mutate: (raw) => {
      raw.trees[0].nodes[0].group = "g";
      raw.trees[0].nodes[1].group = "g";
    },
    path: "trees.0.nodes.1.group",
    message: /also sits at station 1/,
  },
  {
    name: "a pact with too few ranks",
    mutate: (raw) => {
      raw.pacts[0].ranks = [];
    },
    path: "pacts.0.ranks",
    message: /config\.pactGates lists 2/,
  },
  {
    name: "a pact rank that drops a bonus from the rank below",
    mutate: (raw) => {
      raw.pacts[0].ranks = [
        { modifiers: [{ stat: "armour", value: 4 }] },
        { modifiers: [{ stat: "maxHp", value: 8 }] },
      ];
    },
    path: "pacts.0.ranks.1",
    message: /drops armour 4 \(modifier\) from rank 1/,
  },
  {
    name: "a pact pairing a tree with itself",
    mutate: (raw) => {
      raw.pacts[0].trees = ["a", "a"];
    },
    path: "pacts.0.trees",
    message: /pairs a tree with itself/,
  },
  {
    name: "a second pact for the same pair",
    mutate: (raw) => {
      raw.pacts.push({ ...raw.pacts[0], id: "p2" });
    },
    path: "pacts.1.trees",
    message: /duplicate pact for a\+b/,
  },
  {
    name: "an ability kind boot does not know",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = { abilities: [{ kind: "warpDrive" }] };
    },
    path: "trees.0.nodes.0.perRank.abilities.0.kind",
    message: /not an ability boot knows/,
  },
  {
    name: "an ability missing a field its kind reads",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = {
        abilities: [{ kind: "riposte", windowMs: 400, cooldownMs: 900 }],
      };
    },
    path: "trees.0.nodes.0.perRank.abilities.0.stunMs",
    message: /required by boot/,
  },
  {
    name: "an ability duration of zero",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = {
        abilities: [{ kind: "riposteWard", invulnMs: 0 }],
      };
    },
    path: "trees.0.nodes.0.perRank.abilities.0.invulnMs",
    message: /1 or more/,
  },
  {
    name: "a negative ability multiplier",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = {
        abilities: [{ kind: "hangOn", maxMultiplier: -1 }],
      };
    },
    path: "trees.0.nodes.0.perRank.abilities.0.maxMultiplier",
    message: /0 or more/,
  },
  {
    name: "a modifier stat boot cannot resolve",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = { modifiers: [{ stat: "fireDamage", value: 2 }] };
    },
    path: "trees.0.nodes.0.perRank.modifiers.0.stat",
    message: /not a stat boot knows/,
  },
  {
    name: "an element modifier without its element",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = {
        modifiers: [{ stat: "elementDamagePct", value: 5 }],
      };
    },
    path: "trees.0.nodes.0.perRank.modifiers.0.element",
    message: /required when stat is elementDamagePct/,
  },
  {
    name: "a proc kind boot does not resolve",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = {
        procs: [{ kind: "burn", chancePct: 10, ms: 2000 }],
      };
    },
    path: "trees.0.nodes.0.perRank.procs.0.kind",
    message: /must be one of dot, slow, stun/,
  },
  {
    name: "a per-rank value list with nothing in it",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = {
        abilities: [{ kind: "luckySeven", every: 7, pctByRank: [] }],
      };
    },
    path: "trees.0.nodes.0.perRank.abilities.0.pctByRank",
    message: /at least one number/,
  },
  {
    name: "a per-rank value list that misses a rank the node sells",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = {
        abilities: [{ kind: "luckySeven", every: 7, pctByRank: [50, 100, 777] }],
      };
    },
    path: "trees.0.nodes.0.perRank.abilities.0.pctByRank",
    message: /lists 3 values but the node sells 2 ranks/,
  },
  {
    name: "an effect row that is not an object",
    mutate: (raw) => {
      raw.trees[0].nodes[0].perRank = { abilities: [5] as unknown as Ability[] };
    },
    path: "trees.0.nodes.0.perRank.abilities.0",
    message: /must be an object/,
  },
  {
    name: "a tier ability boot does not know",
    mutate: (raw) => {
      raw.trees[0].attunement[0] = { abilities: [{ kind: "warpDrive" }] };
    },
    path: "trees.0.attunement.0.abilities.0.kind",
    message: /not an ability boot knows/,
  },
];

describe("Config Studio talent validation", () => {
  it("accepts the minimal fixture", () => {
    expect(issuesFor(fixture())).toEqual([]);
  });

  it.each(REJECTS)("rejects $name", ({ mutate, path: expected, message }) => {
    const issues = issuesAfter(mutate);
    const hit = issues.find((issue) => issue.path === expected);

    expect(hit?.message).toMatch(message);
  });

  it("rejects a dependency loop inside one station", () => {
    const issues = issuesAfter((raw) => {
      raw.trees[0].nodes[0].station = 1;
      raw.trees[0].nodes[1].station = 1;
      raw.trees[0].nodes[0].requires = [{ node: "a2", minRank: 1 }];
      raw.trees[0].nodes[1].requires = [{ node: "a1", minRank: 1 }];
    });

    expect(issues.some((issue) => /dependency cycle/.test(issue.message))).toBe(
      true,
    );
  });

  it("finds nothing in the shipped talents.json", () => {
    const shipped = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "public/data/talents.json"),
        "utf8",
      ),
    ) as Raw;

    expect(issuesFor(shipped)).toEqual([]);
  });
});

type AffixRaw = {
  affixes: Record<
    string,
    {
      tiers: { minItemLevel: number; min: number; max: number }[];
      effect: Record<string, unknown>;
    }
  >;
};

/** One affix per effect shape, small enough that a failure names the rule. */
function affixFixture(): AffixRaw {
  return {
    affixes: {
      haste: {
        tiers: [{ minItemLevel: 1, min: 10, max: 16 }],
        effect: {
          stat: "attackSpeedPct",
          ramp: {
            source: "consecutiveHit",
            perStack: { min: 2, max: 3 },
            maxStacks: { min: 4, max: 6 },
            decayMs: { min: 1500, max: 2000 },
          },
        },
      },
      embers: {
        tiers: [{ minItemLevel: 1, min: 20, max: 40 }],
        effect: { proc: "dot", damageType: "fire", chancePct: 25, ms: 2500 },
      },
    },
  };
}

const affixIssues = (raw: AffixRaw): Issue[] =>
  validator
    .validateAll({ "items.json": raw }, {})
    .filter((issue) => issue.file === "items.json");

function affixIssuesAfter(mutate: (raw: AffixRaw) => void): Issue[] {
  const raw = affixFixture();
  mutate(raw);
  return affixIssues(raw);
}

describe("Config Studio affix band validation", () => {
  it("accepts fractional ends on a value param", () => {
    const issues = affixIssuesAfter((raw) => {
      const ramp = raw.affixes.haste.effect.ramp as {
        perStack: { min: number; max: number };
      };
      ramp.perStack = { min: 2.5, max: 3.5 };
    });

    expect(issues).toEqual([]);
  });

  it("rejects a fractional end on a count param", () => {
    const issues = affixIssuesAfter((raw) => {
      const ramp = raw.affixes.haste.effect.ramp as {
        maxStacks: { min: number; max: number };
      };
      ramp.maxStacks.max = 6.5;
    });

    expect(
      issues.find(
        (issue) => issue.path === "affixes.haste.effect.ramp.maxStacks.max",
      )?.message,
    ).toMatch(/whole number/);
  });

  it("rejects a fractional millisecond window", () => {
    const issues = affixIssuesAfter((raw) => {
      (raw.affixes.embers.effect as { ms: number }).ms = 1500.5;
    });

    expect(
      issues.find((issue) => issue.path === "affixes.embers.effect.ms")
        ?.message,
    ).toMatch(/whole number/);
  });

  it("accepts a tier whose min is above its max, as boot does", () => {
    const issues = affixIssuesAfter((raw) => {
      raw.affixes.haste.tiers[0] = { minItemLevel: 1, min: 16, max: 10 };
    });

    expect(issues).toEqual([]);
  });

  it("rejects a band whose min is above its max", () => {
    const issues = affixIssuesAfter((raw) => {
      const ramp = raw.affixes.haste.effect.ramp as {
        perStack: { min: number; max: number };
      };
      ramp.perStack = { min: 4, max: 2 };
    });

    expect(
      issues.find(
        (issue) => issue.path === "affixes.haste.effect.ramp.perStack",
      )?.message,
    ).toMatch(/min must be <= max/);
  });

  it("keeps a percentage param inside 0–100", () => {
    const issues = affixIssuesAfter((raw) => {
      (raw.affixes.embers.effect as { chancePct: number }).chancePct = 120;
    });

    expect(
      issues.find((issue) => issue.path === "affixes.embers.effect.chancePct")
        ?.message,
    ).toMatch(/0–100/);
  });

  it("finds nothing in the shipped items.json", () => {
    const shipped = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "public/data/items.json"),
        "utf8",
      ),
    ) as AffixRaw;

    expect(affixIssues(shipped)).toEqual([]);
  });

  it("keeps the editor's whole-number key set in step with boot", () => {
    for (const key of [
      "ms",
      "maxStacks",
      "durationMs",
      "rider.args.ms",
      "rider.args.n",
      "ramp.maxStacks",
      "ramp.decayMs",
      "perStack",
      "chancePct",
      "belowPct",
      "rangeWu",
      "value",
      "rider.value",
      "rider.args.pct",
      "rider.args.wu",
      "ramp.perStack",
    ]) {
      expect(validator.isWholeBandParam(key), key).toBe(isWholeBandParam(key));
    }
  });
});

describe("Config Studio loot table validation", () => {
  type RollBand = { fromLevel: number; minRolls: number; maxRolls: number };
  type LootTable = {
    minRolls: number;
    maxRolls: number;
    rollsByLevel: RollBand[];
    firstRollRarityMul: Record<string, number>;
    minItemLevelOffset: number;
    maxItemLevelOffset: number;
    rarityByLevel: { fromLevel: number; weights: Record<string, number> }[];
  };

  /** A table shaped like the shipped `nightWon`, so each test edits one rule. */
  const table = (): LootTable => ({
    minRolls: 2,
    maxRolls: 3,
    rollsByLevel: [
      { fromLevel: 1, minRolls: 2, maxRolls: 3 },
      { fromLevel: 6, minRolls: 3, maxRolls: 5 },
    ],
    firstRollRarityMul: { common: 0.5, epic: 3 },
    minItemLevelOffset: -1,
    maxItemLevelOffset: 0,
    rarityByLevel: [{ fromLevel: 1, weights: { common: 80, magic: 20 } }],
  });

  const lootDoc = (edit: (t: LootTable) => void = () => {}) => {
    const nightWon = table();
    edit(nightWon);
    return {
      inventoryCapacity: 40,
      sellBackPct: 30,
      lostNightGoldPct: 40,
      tables: { nightWon },
    };
  };

  /** Loot issues only: the shipped documents carry other files' rules too. */
  const lootIssues = (doc: unknown, items?: unknown) =>
    validator
      .validateAll({
        "loot.json": doc,
        ...(items ? { "items.json": items } : {}),
      })
      .filter((issue) => issue.file === "loot.json");

  it("finds nothing in the shipped loot.json", () => {
    const shipped = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "public/data/loot.json"),
        "utf8",
      ),
    );

    expect(lootIssues(shipped)).toEqual([]);
  });

  it("accepts a table that ramps by level", () => {
    expect(lootIssues(lootDoc())).toEqual([]);
  });

  it("rejects an empty rollsByLevel list", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        t.rollsByLevel = [];
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.rollsByLevel");
    expect(issues[0]?.message).toMatch(/non-empty/);
  });

  it("rejects a band whose max sits below its min", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        t.rollsByLevel[1]!.minRolls = 5;
        t.rollsByLevel[1]!.maxRolls = 4;
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.rollsByLevel.1.maxRolls");
    expect(issues[0]?.message).toMatch(/minRolls/);
  });

  it("rejects bands out of fromLevel order", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        t.rollsByLevel = [
          { fromLevel: 6, minRolls: 3, maxRolls: 5 },
          { fromLevel: 1, minRolls: 2, maxRolls: 3 },
        ];
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.rollsByLevel.1.fromLevel");
  });

  it("rejects a table that keeps both rollsByLevel and rollWeights", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        (t as LootTable & { rollWeights?: number[] }).rollWeights = [1, 1];
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon");
    expect(issues[0]?.message).toMatch(/both rollsByLevel and rollWeights/);
  });

  it("rejects a table whose maxRolls sits below its minRolls", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        t.minRolls = 4;
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.maxRolls");
    expect(issues[0]?.message).toMatch(/minRolls/);
  });

  it("rejects a rollWeights list that does not match minRolls..maxRolls", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        delete (t as Partial<LootTable>).rollsByLevel;
        (t as LootTable & { rollWeights?: number[] }).rollWeights = [60];
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.rollWeights");
    expect(issues[0]?.message).toMatch(/2 weights \(minRolls\.\.maxRolls\)/);
  });

  it("accepts a rollWeights list with one weight per count", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        delete (t as Partial<LootTable>).rollsByLevel;
        (t as LootTable & { rollWeights?: number[] }).rollWeights = [60, 40];
      }),
    );

    expect(issues).toEqual([]);
  });

  it("rejects a negative rollWeight", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        delete (t as Partial<LootTable>).rollsByLevel;
        (t as LootTable & { rollWeights?: number[] }).rollWeights = [60, -1];
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.rollWeights.1");
    expect(issues[0]?.message).toMatch(/0 or more/);
  });

  it("rejects a band number written as a string", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        t.rollsByLevel[0]!.minRolls = "2" as unknown as number;
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.rollsByLevel.0.minRolls");
    expect(issues[0]?.message).toMatch(/a number/);
  });

  it("rejects a rollWeight written as a string", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        delete (t as Partial<LootTable>).rollsByLevel;
        (t as LootTable & { rollWeights?: unknown[] }).rollWeights = [
          60,
          "40",
        ];
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.rollWeights.1");
    expect(issues[0]?.message).toMatch(/a number/);
  });

  it("rejects a table with no minRolls or maxRolls", () => {
    for (const key of ["minRolls", "maxRolls"] as const) {
      const issues = lootIssues(
        lootDoc((t) => {
          delete (t as Partial<LootTable>)[key];
        }),
      );

      expect(issues[0]?.path, key).toBe(`tables.nightWon.${key}`);
      expect(issues[0]?.message, key).toMatch(/required/);
    }
  });

  it("rejects a table count written as a string", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        t.maxRolls = "3" as unknown as number;
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.maxRolls");
    expect(issues[0]?.message).toMatch(/a number/);
  });

  it("rejects a band missing one of its numbers", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        delete (t.rollsByLevel[0] as Partial<RollBand>).fromLevel;
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.rollsByLevel.0.fromLevel");
    expect(issues[0]?.message).toMatch(/required/);
  });

  it("rejects a negative first-item multiplier", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        t.firstRollRarityMul.common = -1;
      }),
    );

    expect(issues[0]?.path).toBe("tables.nightWon.firstRollRarityMul.common");
    expect(issues[0]?.message).toMatch(/0 or more/);
  });

  it("rejects a first-item rarity the game does not know", () => {
    const issues = lootIssues(
      lootDoc((t) => {
        t.firstRollRarityMul = { common: 1, mythic: 2 };
      }),
      { rarities: { common: {}, magic: {} }, bases: {}, uniques: {} },
    );

    expect(issues[0]?.path).toBe("tables.nightWon.firstRollRarityMul.mythic");
    expect(issues[0]?.message).toMatch(/unknown rarity/);
  });
});

describe("Config Studio enemy onHitPlayer validation", () => {
  const enemyIssues = (onHitPlayer: unknown) =>
    validator
      .validate(
        "enemies.json",
        {
          bruiser: {
            hp: 100,
            speedWu: 2,
            damage: 10,
            bodyRadiusWu: 1,
            weight: 1,
            challengeRating: 1,
            behavior: "bruiser",
            textureKey: "bruiser",
            damageType: "physical",
            combat: { melee: { onHitPlayer } },
          },
        },
        {},
      )
      .filter((issue) => issue.path.includes("onHitPlayer"));

  it("accepts the debuff shapes boot parses", () => {
    expect(
      enemyIssues([
        { kind: "grievous", ms: 1000, healReceivedPct: 40 },
        { kind: "chilled", ms: 800, slowPct: 25 },
        { kind: "silence", ms: 500 },
      ]),
    ).toEqual([]);
  });

  it("rejects an unknown debuff kind", () => {
    const issues = enemyIssues([{ kind: "poison", ms: 500 }]);
    expect(issues[0]?.path).toBe("bruiser.combat.melee.onHitPlayer[0].kind");
    expect(issues[0]?.message).toMatch(/must be one of/);
  });

  it("rejects grievous without healReceivedPct", () => {
    const issues = enemyIssues([{ kind: "grievous", ms: 1000 }]);
    expect(issues[0]?.path).toBe(
      "bruiser.combat.melee.onHitPlayer[0].healReceivedPct",
    );
    expect(issues[0]?.message).toMatch(/required/);
  });

  it("finds nothing wrong in shipped onHitPlayer rows", () => {
    const shipped = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "public/data/enemies.json"),
        "utf8",
      ),
    );
    const issues = validator
      .validate("enemies.json", shipped, {})
      .filter((issue) => issue.path.includes("onHitPlayer"));
    expect(issues).toEqual([]);
  });
});

describe("Config Studio shops trader spread validation", () => {
  const shopIssues = (trader: Record<string, unknown>) =>
    validator.validate("shops.json", { trader }, {});

  it("accepts a full typeWeights object", () => {
    expect(
      shopIssues({
        typeWeights: { weapons: 25, armour: 60, jewellery: 15 },
      }),
    ).toEqual([]);
  });

  it("rejects typeWeights that omit a category", () => {
    const issues = shopIssues({
      typeWeights: { weapons: 25, armour: 60 },
    });
    expect(issues[0]?.path).toBe("trader.typeWeights.jewellery");
    expect(issues[0]?.message).toMatch(/required/);
  });

  it("finds nothing in the shipped shops.json trader spread", () => {
    const shipped = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "public/data/shops.json"),
        "utf8",
      ),
    );
    const issues = validator.validate("shops.json", shipped, {});
    expect(issues.filter((issue) => issue.path.startsWith("trader."))).toEqual(
      [],
    );
  });
});

type DayRewardRow = {
  kind?: string;
  buffId?: string;
  shopId?: string;
  materialId?: string;
  allyId?: string;
  upgradeId?: string;
  tableId?: string;
};
type DayActivityRow = {
  id?: string;
  adventureMapId?: string;
  routeId?: string;
  rewardsProfile?: string;
  setsFlagOnComplete?: string;
  rewards?: DayRewardRow[];
};
type DayRouteRow = {
  id?: string;
  legs?: Array<{ adventureMapId?: string; travel?: { kind?: string } }>;
};
type DayEncounterRow = {
  id?: string;
  adventureMapId?: string;
  objective?: { kind?: string; bossEnemyId?: string };
  groups?: Array<{ enemyId?: string; spawn?: { zone?: string } }>;
  chests?: Array<{ id?: string; loot?: { tableId?: string } }>;
  lootOnComplete?: { tableId?: string };
};
type DayProfileRow = {
  id?: string;
  bands?: Array<{ rewards?: DayRewardRow[] }>;
};
type DayStepRow = {
  id?: string;
  kind?: string;
  activityId?: string;
  itemId?: string;
  rewards?: DayRewardRow[];
};
type DayQuestRow = {
  id?: string;
  giver?: string;
  expiresAfterNights?: number;
  expiresAtNight?: number;
  activate?: string;
  setsFlagOnComplete?: string;
  prerequisiteQuestIds?: string[];
  steps?: DayStepRow[];
};
type DayDocs = {
  "enemies.json": Record<string, unknown>;
  "town_buildings.json": Record<string, unknown>;
  "day_activities.json": { activities: DayActivityRow[] };
  "adventure-maps.json": {
    maps: Array<{ id?: string; locationLabel?: string; spawnZones?: string[] }>;
  };
  "adventure_routes.json": { routes: DayRouteRow[] };
  "adventure_encounters.json": { encounters: DayEncounterRow[] };
  "adventure_random_events.json": {
    events: Array<{ id?: string; activityId?: string }>;
  };
  "day_reward_profiles.json": { profiles: DayProfileRow[] };
  "quests.json": { quests: DayQuestRow[] };
  "night_buffs.json": { buffs: Array<{ id?: string; handler?: string }> };
  "town_materials.json": { materials: Array<{ id?: string }> };
  "allies.json": { allies: Array<{ id?: string }> };
  "day_shops.json": { shops: Array<{ id?: string }> };
  "permanents.json": { permanents: Array<{ id?: string }> };
  "loot.json": { tables: Record<string, unknown> };
  "items.json"?: {
    bases?: Record<string, unknown>;
    uniques?: Record<string, unknown>;
    traits?: Record<string, unknown>;
  };
};

/** Minimal daytime documents that satisfy every cross-reference rule. */
function dayDocs(): DayDocs {
  return {
    "enemies.json": { skirmisher: {} },
    "town_buildings.json": { town_market_stall: { label: "Night Market" } },
    "day_activities.json": {
      activities: [
        {
          id: "mist_hunt",
          adventureMapId: "adv-mist-grove",
          rewardsProfile: "morning_hunt_standard",
          setsFlagOnComplete: "scout_intel",
          rewards: [
            { kind: "nightBuff", buffId: "wall_repair_boost" },
            { kind: "loot", tableId: "adventure_test" },
          ],
        },
      ],
    },
    "adventure-maps.json": {
      maps: [
        {
          id: "adv-mist-grove",
          locationLabel: "Morrow Copse",
          spawnZones: ["north_thicket"],
        },
      ],
    },
    "adventure_routes.json": {
      routes: [
        {
          id: "route_caravan_escort",
          legs: [
            { adventureMapId: "adv-mist-grove" },
            { travel: { kind: "cutscene" } },
          ],
        },
      ],
    },
    "adventure_encounters.json": {
      encounters: [
        {
          id: "enc_mist_grove",
          adventureMapId: "adv-mist-grove",
          objective: { kind: "clearGroups" },
          groups: [
            { enemyId: "skirmisher", spawn: { zone: "north_thicket" } },
          ],
          chests: [{ id: "cache", loot: { tableId: "adventure_test" } }],
          lootOnComplete: { tableId: "adventure_test" },
        },
      ],
    },
    "adventure_random_events.json": {
      events: [{ id: "ambush", activityId: "mist_hunt" }],
    },
    "day_reward_profiles.json": {
      profiles: [
        {
          id: "morning_hunt_standard",
          bands: [
            {
              rewards: [
                { kind: "nightBuff", buffId: "wall_repair_boost" },
                { kind: "loot", tableId: "adventure_test" },
              ],
            },
          ],
        },
      ],
    },
    "quests.json": {
      quests: [
        {
          id: "quest_courier_lost",
          giver: "town_market_stall",
          expiresAfterNights: 4,
          activate: "side",
          prerequisiteQuestIds: [],
          setsFlagOnComplete: "quest_courier_rescued",
          steps: [
            {
              kind: "completeActivity",
              activityId: "mist_hunt",
              rewards: [
                { kind: "unlockShop", shopId: "shop-itinerant" },
                { kind: "loot", tableId: "adventure_test" },
              ],
            },
          ],
        },
      ],
    },
    "night_buffs.json": {
      buffs: [
        { id: "wall_repair_boost", handler: "structureRepairDiscount25" },
      ],
    },
    "town_materials.json": { materials: [{ id: "heartwood" }] },
    "allies.json": { allies: [{ id: "militia-captain" }] },
    "day_shops.json": { shops: [{ id: "shop-itinerant" }] },
    "permanents.json": { permanents: [{ id: "bag_row_5" }] },
    "loot.json": {
      tables: {
        adventure_test: {
          minRolls: 1,
          maxRolls: 1,
          minItemLevelOffset: 0,
          maxItemLevelOffset: 0,
          rarityByLevel: [{ fromLevel: 1, weights: { common: 1 } }],
        },
      },
    },
  };
}

const issuesForFile = (docs: DayDocs, file: string): Issue[] =>
  validator
    .validateAll(docs as unknown as Record<string, unknown>, {})
    .filter((issue) => issue.file === file);

describe("Daytime data cross-reference validation", () => {
  it("accepts the minimal daytime fixture", () => {
    const docs = dayDocs();
    for (const file of Object.keys(docs)) {
      if (file === "enemies.json") continue;
      expect(issuesForFile(docs, file), file).toEqual([]);
    }
  });

  it("reports unknown activity map, route, profile and reward refs", () => {
    const docs = dayDocs();
    const row = docs["day_activities.json"].activities[0]!;
    row.adventureMapId = "adv-nowhere";
    row.routeId = "route_nowhere";
    row.rewardsProfile = "profile_nowhere";
    row.setsFlagOnComplete = "bad_flag";
    row.rewards = [
      { kind: "nightBuff", buffId: "no_buff" },
      { kind: "townMaterial", materialId: "no_material" },
      { kind: "unlockShop", shopId: "shop-nowhere" },
      { kind: "allyContract", allyId: "no_ally" },
      { kind: "permanentUpgrade", upgradeId: "no_permanent" },
    ];
    const issues = issuesForFile(docs, "day_activities.json");
    expect(issues.map((issue) => issue.path)).toEqual([
      "activities.0.adventureMapId",
      "activities.0.routeId",
      "activities.0.rewardsProfile",
      "activities.0.setsFlagOnComplete",
      "activities.0.rewards.0.buffId",
      "activities.0.rewards.1.materialId",
      "activities.0.rewards.2.shopId",
      "activities.0.rewards.3.allyId",
      "activities.0.rewards.4.upgradeId",
    ]);
    expect(issues[0]?.message).toMatch(/unknown adventure map/);
    expect(issues[3]?.message).toMatch(/daytime prefix/);
  });

  it("reports unknown route map and travel kind", () => {
    const docs = dayDocs();
    const legs = docs["adventure_routes.json"].routes[0]!.legs!;
    legs[0]!.adventureMapId = "adv-nowhere";
    legs[1]!.travel!.kind = "teleport";
    const issues = issuesForFile(docs, "adventure_routes.json");
    expect(issues.map((issue) => issue.path)).toEqual([
      "routes.0.legs.0.adventureMapId",
      "routes.0.legs.1.travel.kind",
    ]);
  });

  it("reports unknown encounter enemy, boss and spawn zone", () => {
    const docs = dayDocs();
    const encounter = docs["adventure_encounters.json"].encounters[0]!;
    encounter.objective = { kind: "boss", bossEnemyId: "no_boss" };
    encounter.groups![0]!.enemyId = "no_enemy";
    encounter.groups![0]!.spawn!.zone = "no_zone";
    const issues = issuesForFile(docs, "adventure_encounters.json");
    expect(issues.map((issue) => issue.path)).toEqual([
      "encounters.0.groups.0.enemyId",
      "encounters.0.groups.0.spawn.zone",
      "encounters.0.objective.bossEnemyId",
    ]);
  });

  it("reports unknown reward profile and random event refs", () => {
    const docs = dayDocs();
    docs["day_reward_profiles.json"].profiles[0]!.bands![0]!.rewards = [
      { kind: "nightBuff", buffId: "no_buff" },
      { kind: "unlockShop", shopId: "shop-nowhere" },
    ];
    docs["adventure_random_events.json"].events[0]!.activityId =
      "no_activity";
    const profileIssues = issuesForFile(docs, "day_reward_profiles.json");
    expect(profileIssues.map((issue) => issue.path)).toEqual([
      "profiles.0.bands.0.rewards.0.buffId",
      "profiles.0.bands.0.rewards.1.shopId",
    ]);
    expect(
      issuesForFile(docs, "adventure_random_events.json").map(
        (issue) => issue.path,
      ),
    ).toEqual(["events.0.activityId"]);
  });

  it("reports dangling quest activity, giver, expiry, activate and shop refs", () => {
    const docs = dayDocs();
    const quest = docs["quests.json"].quests[0]!;
    delete quest.expiresAfterNights;
    quest.activate = "auto";
    quest.giver = "nowhere";
    quest.prerequisiteQuestIds = ["quest_missing"];
    quest.setsFlagOnComplete = "flag_x";
    quest.steps![0]!.activityId = "missing_activity";
    quest.steps![0]!.rewards = [
      { kind: "unlockShop", shopId: "shop-nowhere" },
    ];
    const issues = issuesForFile(docs, "quests.json");
    expect(issues.map((issue) => issue.path)).toEqual([
      "quests.0",
      "quests.0.activate",
      "quests.0.giver",
      "quests.0.prerequisiteQuestIds.0",
      "quests.0.setsFlagOnComplete",
      "quests.0.steps.0.activityId",
      "quests.0.steps.0.rewards.0.shopId",
    ]);
    expect(issues[0]?.message).toMatch(/expiresAfterNights/);
  });

  it("requires and checks gear itemId on deliverItem steps", () => {
    const docs = dayDocs();
    docs["items.json"] = {
      bases: { blade: {} },
      uniques: { unique_relic: { baseId: "blade" } },
      traits: { relic_tag: {} },
    };
    const quest = docs["quests.json"].quests[0]!;
    quest.steps = [
      { id: "s1", kind: "deliverItem", rewards: [] },
      { id: "s2", kind: "deliverItem", itemId: "missing_id", rewards: [] },
      { id: "s3", kind: "deliverItem", itemId: "unique_relic", rewards: [] },
      { id: "s4", kind: "deliverItem", itemId: "blade", rewards: [] },
      { id: "s5", kind: "deliverItem", itemId: "relic_tag", rewards: [] },
    ];
    const issues = issuesForFile(docs, "quests.json");
    expect(issues.map((issue) => issue.path)).toEqual([
      "quests.0.steps.0.itemId",
      "quests.0.steps.1.itemId",
    ]);
    expect(issues[0]?.message).toMatch(/needs itemId/);
    expect(issues[1]?.message).toMatch(/unknown gear id/);
  });

  it("requires a registered handler on every night buff", () => {
    const docs = dayDocs();
    docs["night_buffs.json"].buffs = [
      { id: "wall_repair_boost", handler: "structureRepairDiscount25" },
      { id: "spell_power", handler: "no_handler" },
      { id: "morale_break" },
    ];
    const issues = issuesForFile(docs, "night_buffs.json");
    expect(issues.map((issue) => issue.path)).toEqual([
      "buffs.1.handler",
      "buffs.2.handler",
    ]);
    expect(issues[0]?.message).toMatch(/unknown night buff handler/);
    expect(issues[1]?.message).toMatch(/needs a handler id/);
  });

  it("reports unknown or missing encounter loot tables", () => {
    const docs = dayDocs();
    const encounter = docs["adventure_encounters.json"].encounters[0]!;
    encounter.chests![0]!.loot!.tableId = "missing_cache_table";
    delete encounter.lootOnComplete!.tableId;
    const issues = issuesForFile(docs, "adventure_encounters.json");
    expect(issues.map((issue) => issue.path)).toEqual([
      "encounters.0.chests.0.loot.tableId",
      "encounters.0.lootOnComplete.tableId",
    ]);
    expect(issues[0]?.message).toMatch(/unknown loot table/);
    expect(issues[1]?.message).toMatch(/needs a loot table id/);
  });

  it("accepts a named unique loot reward and rejects an unknown unique", () => {
    const docs = dayDocs();
    docs["items.json"] = { uniques: { pit_laurel: { baseId: "spear" } } };
    const activity = docs["day_activities.json"].activities[0]!;
    activity.rewards = [{ kind: "loot", uniqueId: "pit_laurel" }];
    expect(issuesForFile(docs, "day_activities.json")).toEqual([]);
    activity.rewards = [{ kind: "loot", uniqueId: "missing_unique" }];
    const issues = issuesForFile(docs, "day_activities.json");
    expect(issues[0]?.path).toBe("activities.0.rewards.0.uniqueId");
    expect(issues[0]?.message).toMatch(/unknown unique/);
  });

  it("reports unknown loot tables in activity, profile and quest rewards", () => {
    const docs = dayDocs();
    const activity = docs["day_activities.json"].activities[0]!;
    activity.rewards!.find((reward) => reward.kind === "loot")!.tableId =
      "missing_activity_table";
    const profile = docs["day_reward_profiles.json"].profiles[0]!;
    profile.bands![0]!.rewards!.find(
      (reward) => reward.kind === "loot",
    )!.tableId = "missing_profile_table";
    const quest = docs["quests.json"].quests[0]!;
    quest.steps![0]!.rewards!.find((reward) => reward.kind === "loot")!.tableId =
      "missing_quest_table";
    expect(
      issuesForFile(docs, "day_activities.json").map((issue) => issue.path),
    ).toEqual(["activities.0.rewards.1.tableId"]);
    expect(
      issuesForFile(docs, "day_reward_profiles.json").map(
        (issue) => issue.path,
      ),
    ).toEqual(["profiles.0.bands.0.rewards.1.tableId"]);
    expect(
      issuesForFile(docs, "quests.json").map((issue) => issue.path),
    ).toEqual(["quests.0.steps.0.rewards.1.tableId"]);
  });

  it("finds no dangling refs in the shipped daytime data", () => {
    const dataDir = path.join(process.cwd(), "public/data");
    const shipped: Record<string, unknown> = {};
    for (const name of fs.readdirSync(dataDir)) {
      if (!name.endsWith(".json")) continue;
      shipped[name] = JSON.parse(
        fs.readFileSync(path.join(dataDir, name), "utf8"),
      );
    }
    const files = new Set([
      "day_activities.json",
      "adventure-maps.json",
      "adventure_routes.json",
      "adventure_encounters.json",
      "adventure_random_events.json",
      "day_reward_profiles.json",
      "quests.json",
      "night_buffs.json",
      "town_materials.json",
      "allies.json",
      "day_shops.json",
      "permanents.json",
    ]);
    const issues = validator
      .validateAll(shipped, {})
      .filter((issue) => files.has(issue.file));
    expect(issues).toEqual([]);
  });
});
