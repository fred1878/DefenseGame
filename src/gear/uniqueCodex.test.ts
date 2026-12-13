import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import { gearFixture } from "../test/gearFixture";
import type { UniqueDef } from "./gearTypes";
import { addItem } from "./inventory";
import { createUniqueItem } from "./itemGen";
import { createEmptyGear } from "./saveGear";
import {
  recordUniqueDiscovery,
  uniqueCodexEntries,
  uniqueCodexSummary,
} from "./uniqueCodex";

describe("recordUniqueDiscovery", () => {
  it("records a unique with the night it was found", () => {
    const save = createNewSave();
    const next = recordUniqueDiscovery(save, "spark_band", 4);
    expect(next.discoveredUniques).toEqual({ spark_band: 4 });
    expect(save.discoveredUniques).toEqual({});
  });

  it("keeps the first night and returns the same save", () => {
    const save = { ...createNewSave(), discoveredUniques: { spark_band: 2 } };
    expect(recordUniqueDiscovery(save, "spark_band", 9)).toBe(save);
    expect(save.discoveredUniques).toEqual({ spark_band: 2 });
  });

  it("keeps the other ids when it records one", () => {
    const save = { ...createNewSave(), discoveredUniques: { flamebrand: 1 } };
    expect(
      recordUniqueDiscovery(save, "spark_band", 3).discoveredUniques,
    ).toEqual({ flamebrand: 1, spark_band: 3 });
  });

  it("clamps a bad night to the first night", () => {
    const save = createNewSave();
    expect(recordUniqueDiscovery(save, "a", 0).discoveredUniques).toEqual({
      a: 1,
    });
    expect(recordUniqueDiscovery(save, "b", 2.9).discoveredUniques).toEqual({
      b: 2,
    });
    expect(
      recordUniqueDiscovery(save, "c", Number.NaN).discoveredUniques,
    ).toEqual({ c: 1 });
  });
});

const rallyRing: UniqueDef = {
  id: "rally_ring",
  name: "Rally Ring",
  rarity: "epic",
  baseId: "band",
  itemLevel: 5,
  maxItemLevel: 20,
  price: 200,
  modifiers: [],
  procs: [],
  mechanics: [{ kind: "thorns", flat: 6 }],
  active: {
    id: "rally",
    name: "Rally",
    cooldownMs: 20_000,
    effect: {
      kind: "rally",
      healPct: 15,
      attackSpeedPct: 20,
      durationMs: 5_000,
    },
  },
  note: "Prickly.",
};

const fixture = gearFixture();
const twinName: UniqueDef = {
  ...rallyRing,
  id: "rally_ring_b",
  name: rallyRing.name,
};

const catalog = {
  ...fixture,
  uniques: {
    ...fixture.uniques,
    [rallyRing.id]: rallyRing,
    [twinName.id]: twinName,
  },
};

function saveWith(
  recorded: Record<string, number>,
  worn: string[] = [],
): ReturnType<typeof createNewSave> {
  let gear = createEmptyGear();
  for (const id of worn)
    gear = addItem(gear, createUniqueItem(catalog, id)).gear;
  return { ...createNewSave(), gear, discoveredUniques: recorded };
}

describe("uniqueCodexEntries", () => {
  it("lists found uniques first, then rarity, then name", () => {
    const entries = uniqueCodexEntries(
      catalog,
      saveWith({ warden_idol: 3 }, ["spark_band"]),
    );
    expect(entries.map((entry) => entry.id)).toEqual([
      "warden_idol",
      "spark_band",
      "flamebrand",
      "prism_cap",
      "rally_ring",
      "rally_ring_b",
    ]);
    expect(entries.map((entry) => entry.found)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  it("keeps the recorded night and leaves an unrecorded one empty", () => {
    const entries = uniqueCodexEntries(
      catalog,
      saveWith({ warden_idol: 3 }, ["spark_band"]),
    );
    const warden = entries.find((entry) => entry.id === "warden_idol")!;
    const spark = entries.find((entry) => entry.id === "spark_band")!;
    expect(warden.firstNight).toBe(3);
    expect(spark.firstNight).toBeNull();
  });

  it("carries the unique's card and detail wording", () => {
    const entries = uniqueCodexEntries(catalog, saveWith({}));
    const rally = entries.find((entry) => entry.id === "rally_ring")!;
    expect(rally.mechanicText).toBe("6 dmg back");
    expect(rally.mechanicDetail).toBe("6 damage back to melee attackers");
    expect(rally.activeText).toContain("Rally (tap): +15% HP");
    const plain = entries.find((entry) => entry.id === "flamebrand")!;
    expect(plain.mechanicText).toBe("");
    expect(plain.activeText).toBe("");
  });

  it("ignores ids that are not in the catalog", () => {
    const entries = uniqueCodexEntries(catalog, saveWith({ ghost: 5 }));
    expect(entries).toHaveLength(Object.keys(catalog.uniques).length);
    expect(entries.some((entry) => entry.found)).toBe(false);
  });

  it("breaks identical names by id when rarity and found match", () => {
    const entries = uniqueCodexEntries(catalog, saveWith({}));
    const twins = entries.filter((entry) => entry.name === rallyRing.name);
    expect(twins.map((entry) => entry.id)).toEqual([
      "rally_ring",
      "rally_ring_b",
    ]);
  });
});

describe("uniqueCodexSummary", () => {
  it("counts found rows overall and per rarity", () => {
    const summary = uniqueCodexSummary(
      catalog,
      saveWith({ warden_idol: 3 }, ["spark_band"]),
    );
    expect(summary.found).toBe(2);
    expect(summary.total).toBe(6);
    expect(summary.byRarity.magic).toEqual({ found: 1, total: 1 });
    expect(summary.byRarity.rare).toEqual({ found: 1, total: 1 });
    expect(summary.byRarity.epic).toEqual({ found: 0, total: 3 });
    expect(summary.byRarity.legendary).toEqual({ found: 0, total: 1 });
    expect(summary.byRarity.common).toEqual({ found: 0, total: 0 });
    expect(summary.nextUnfound?.id).toBe("flamebrand");
  });

  it("reports no target when every unique is found", () => {
    const summary = uniqueCodexSummary(
      catalog,
      saveWith({
        spark_band: 1,
        warden_idol: 2,
        prism_cap: 3,
        flamebrand: 4,
        rally_ring: 5,
        rally_ring_b: 6,
      }),
    );
    expect(summary.found).toBe(6);
    expect(summary.total).toBe(6);
    expect(summary.nextUnfound).toBeNull();
  });
});
