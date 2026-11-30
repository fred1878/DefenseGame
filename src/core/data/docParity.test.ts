import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Parity between the shipped JSON and the docs agents/players read. The
 * DATA_FIELDS harness already proves that file field by field; these are the
 * catalog-level claims that go stale silently (night count and rewards, the
 * talent tree list, structure labels, rarity names).
 */

const read = (relPath: string): string =>
  readFileSync(path.join(process.cwd(), relPath), "utf8");

const readJson = <T>(relPath: string): T => JSON.parse(read(relPath)) as T;

type Wave = { rewardGold: number; groups: unknown[] };
type Talents = { trees: Array<{ name: string }> };
type Structures = { types: Record<string, { label: string }> };
type Items = { rarities: Record<string, { label: string }> };

/** `| Night | rewardGold | ... |` rows from WAVES.md. */
function waveRows(doc: string): Map<number, number> {
  const rows = new Map<number, number>();
  for (const line of doc.split("\n")) {
    const m = /^\|\s*(\d+)\s*\|\s*(\d+)\s*\|/.exec(line);
    if (m) rows.set(Number(m[1]), Number(m[2]));
  }
  return rows;
}

/** The fenced section of a doc starting at `## <heading>`. */
function section(doc: string, heading: string): string {
  const start = doc.indexOf(`## ${heading}`);
  if (start < 0) return "";
  const rest = doc.slice(start + heading.length + 3);
  const end = rest.indexOf("\n## ");
  return end < 0 ? rest : rest.slice(0, end);
}

describe("WAVES.md", () => {
  const waves = readJson<Record<string, Wave>>("public/data/waves.json");
  const rows = waveRows(read("docs/WAVES.md"));

  it("has exactly one table row per authored night", () => {
    expect([...rows.keys()].sort((a, b) => a - b)).toEqual(
      Object.keys(waves)
        .map(Number)
        .sort((a, b) => a - b),
    );
  });

  it("documents each night's rewardGold", () => {
    for (const [night, wave] of Object.entries(waves)) {
      expect(rows.get(Number(night)), `night ${night} row`).toBe(
        wave.rewardGold,
      );
    }
  });

  it("matches the campaign bound the README advertises", () => {
    const readme = read("README.md");
    const claimed = /nights \*\*1–(\d+)\*\*/.exec(readme)?.[1];
    expect(claimed, "README: 'nights **1–N**'").toBeDefined();
    const lastNight = Math.max(...Object.keys(waves).map(Number));
    expect(Number(claimed)).toBe(lastNight);
  });
});

describe("TALENTS.md", () => {
  const names = readJson<Talents>("public/data/talents.json").trees.map(
    (t) => t.name,
  );
  const doc = read("docs/TALENTS.md");
  const documented = [...doc.matchAll(/^### (.+?) — /gm)].map((m) => m[1]!);

  it("has one tree heading per tree in talents.json", () => {
    expect([...documented].sort()).toEqual([...names].sort());
  });

  it("names every tree in the content summary", () => {
    for (const name of names) expect(doc).toContain(name);
  });
});

describe("STRUCTURES.md", () => {
  const labels = Object.values(
    readJson<Structures>("public/data/structures.json").types,
  ).map((t) => t.label);
  const prices = section(read("docs/STRUCTURES.md"), "Prices");

  it("prices every structure type", () => {
    const lower = prices.toLowerCase();
    for (const label of labels) {
      expect(lower, `Prices table row for ${label}`).toContain(
        `| ${label.toLowerCase()} |`,
      );
    }
  });

  it("prices no structure that is not in structures.json", () => {
    const rows = [...prices.matchAll(/^\| ([^|]+?) \|/gm)]
      .map((m) => m[1]!.trim())
      .filter((name) => !name.startsWith("---") && name !== "Structure");
    // The Yard row is the build screen's own upgrade, not a structure type.
    const normalize = (name: string) => name.toLowerCase();
    const structural = rows
      .filter((name) => !name.startsWith("Gravewright"))
      .map(normalize);
    expect(structural.sort()).toEqual(labels.map(normalize).sort());
  });
});

describe("ITEMS.md", () => {
  const doc = read("docs/ITEMS.md");
  const rarities = Object.values(
    readJson<Items>("public/data/items.json").rarities,
  );

  it("names every rarity from items.json", () => {
    for (const rarity of rarities) expect(doc).toContain(rarity.label);
  });
});
