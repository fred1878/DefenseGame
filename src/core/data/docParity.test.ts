import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Parity between the shipped JSON and the docs agents/players read. The
 * DATA_FIELDS harness already proves that file field by field; these are the
 * catalog-level claims that go stale silently: night rows and rewards, talent
 * tree headings, structure prices, rarity names and the counts quoted in prose.
 */

const read = (relPath: string): string =>
  readFileSync(path.join(process.cwd(), relPath), "utf8");

const readJson = <T>(relPath: string): T => JSON.parse(read(relPath)) as T;

type Wave = { rewardGold: number };
type Talents = { trees: Array<{ name: string }> };
type Structures = { types: Record<string, { label: string }> };

const waves = readJson<Record<string, Wave>>("public/data/waves.json");
const nightNumbers = Object.keys(waves)
  .map(Number)
  .sort((a, b) => a - b);
const lastNight = Math.max(...nightNumbers);
const spells = readJson<{ spells: unknown[] }>(
  "public/data/spells.json",
).spells;
const enemyIds = Object.keys(
  readJson<Record<string, unknown>>("public/data/enemies.json"),
);
const families = new Set(enemyIds.map((id) => id.replace(/_t\d+$/, "")));
const structureLabels = Object.values(
  readJson<Structures>("public/data/structures.json").types,
).map((type) => type.label);
const sceneClasses = readdirSync(path.join(process.cwd(), "src/scenes"))
  .filter((file) => file.endsWith("Scene.ts"))
  .map((file) => file.replace(/\.ts$/, ""))
  .sort();

/** The text of `## <heading>` up to the next `## ` heading. */
function section(doc: string, heading: string): string {
  const start = doc.indexOf(`## ${heading}`);
  if (start < 0) return "";
  const end = doc.indexOf("\n## ", start + 1);
  return doc.slice(start, end < 0 ? undefined : end);
}

describe("campaign nights", () => {
  const rows = new Map(
    [...read("docs/WAVES.md").matchAll(/^\|\s*(\d+)\s*\|\s*(\d+)\s*\|/gm)].map(
      (m) => [Number(m[1]), Number(m[2])] as const,
    ),
  );

  it("numbers the nights 1..N without gaps", () => {
    expect(nightNumbers).toEqual(nightNumbers.map((_, i) => i + 1));
  });

  it("has one WAVES.md table row per night", () => {
    expect([...rows.keys()].sort((a, b) => a - b)).toEqual(nightNumbers);
  });

  it("puts each night's rewardGold in its WAVES.md row", () => {
    for (const [night, wave] of Object.entries(waves)) {
      expect(rows.get(Number(night)), `night ${night} row`).toBe(
        wave.rewardGold,
      );
    }
  });
});

describe("TALENTS.md", () => {
  const names = readJson<Talents>("public/data/talents.json").trees.map(
    (tree) => tree.name,
  );

  it("has one tree heading per tree in talents.json", () => {
    const documented = [
      ...read("docs/TALENTS.md").matchAll(/^### (.+?) — /gm),
    ].map((m) => m[1]!);
    expect([...documented].sort()).toEqual([...names].sort());
  });
});

describe("STRUCTURES.md", () => {
  const rows = [
    ...section(read("docs/STRUCTURES.md"), "Prices").matchAll(
      /^\| ([^|]+?) \|/gm,
    ),
  ]
    .map((m) => m[1]!.trim().toLowerCase())
    .filter((name) => name !== "structure" && !name.startsWith("---"));

  it("prices every structure type", () => {
    for (const label of structureLabels) {
      expect(rows, `Prices row for ${label}`).toContain(label.toLowerCase());
    }
  });

  it("prices no structure that is not in structures.json", () => {
    const known = new Set(structureLabels.map((label) => label.toLowerCase()));
    // The Yard is the build screen's own upgrade, not a structure type.
    const extra = rows.filter(
      (name) => !known.has(name) && !name.startsWith("gravewright"),
    );
    expect(extra, "Prices rows with no structure type").toEqual([]);
  });
});

describe("ITEMS.md", () => {
  it("names every rarity from items.json", () => {
    const doc = read("docs/ITEMS.md");
    const rarities = Object.values(
      readJson<{ rarities: Record<string, { label: string }> }>(
        "public/data/items.json",
      ).rarities,
    );
    for (const rarity of rarities) {
      expect(doc, `ITEMS.md names ${rarity.label}`).toContain(rarity.label);
    }
  });
});

/** A number the docs quote: the pattern that finds it and the value it must be. */
const COUNTS = [
  {
    label: "N enemy families",
    re: /(\d+) enemy families/g,
    expected: families.size,
  },
  {
    label: "N tiered rows",
    re: /(\d+) tiered rows/g,
    expected: enemyIds.length,
  },
  {
    label: "N authored nights",
    re: /(\d+) authored nights/g,
    expected: nightNumbers.length,
  },
  { label: "N spells", re: /(\d+) spells\b/g, expected: spells.length },
  {
    label: "nights 1–N",
    re: /nights?\s*\*{0,2}1[–-](\d+)/g,
    expected: lastNight,
  },
  {
    label: "nights past N",
    re: /(?:campaign\s+)?nights?\s+past\s+(\d+)/g,
    expected: lastNight,
  },
  {
    label: "N is the current content limit",
    re: /(\d+) is (?:just )?the current content limit/g,
    expected: lastNight,
  },
  {
    label: "nights N+",
    re: /(?:nights?|Night)\s+\*{0,2}(\d+)\+/g,
    expected: lastNight + 1,
  },
  { label: "night-N wave", re: /night-\*{0,2}(\d+)/g, expected: lastNight },
];

/** The counts each doc must keep, so deleting the sentence also fails. */
const REQUIRED: Record<string, string[]> = {
  "README.md": COUNTS.map((count) => count.label),
  "ROADMAP.md": [
    "N enemy families",
    "N tiered rows",
    "nights 1–N",
    "nights past N",
    "nights N+",
  ],
  "docs/AGENTS.md": [],
};

/** Each claim that is wrong, naming the doc, the phrase and the real number. */
function countProblems(doc: string): string[] {
  const text = read(doc);
  const required = REQUIRED[doc] ?? [];
  const problems: string[] = [];
  for (const { label, re, expected } of COUNTS) {
    const found = [...text.matchAll(re)].map((m) => Number(m[1]));
    if (found.length === 0 && required.includes(label)) {
      problems.push(`${doc}: no "${label}" claim left (data says ${expected})`);
    }
    for (const number of found) {
      if (number !== expected) {
        problems.push(
          `${doc}: "${label}" says ${number}, data says ${expected}`,
        );
      }
    }
  }
  return problems;
}

describe("counts quoted in README, ROADMAP and AGENTS", () => {
  it.each(["README.md", "ROADMAP.md", "docs/AGENTS.md"])(
    "keeps every %s count true",
    (doc) => {
      expect(countProblems(doc)).toEqual([]);
    },
  );
});

describe("scene list", () => {
  it("names every scene class in the README Scenes row", () => {
    const row = /^\| \*\*Scenes\*\* \|(.+)$/m.exec(read("README.md"))?.[1];
    expect(row, "README Scenes row").toBeDefined();
    const named = [...(row ?? "").matchAll(/`([A-Za-z]+Scene)`/g)].map(
      (m) => m[1]!,
    );
    expect(named.sort(), "README scene list").toEqual(sceneClasses);
  });

  it("names every scene base name in the AGENTS layout line", () => {
    const line = /^\s*scenes\/\s+#(.+)$/m.exec(read("docs/AGENTS.md"))?.[1];
    expect(line, "AGENTS scenes/ layout line").toBeDefined();
    const named = (line ?? "")
      .split(",")
      .map((name) => name.trim())
      .sort();
    expect(named, "AGENTS scene list").toEqual(
      sceneClasses.map((name) => name.replace(/Scene$/, "")),
    );
  });
});
