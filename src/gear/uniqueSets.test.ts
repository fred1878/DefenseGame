import { describe, expect, it } from "vitest";
import bundled from "../../public/data/items.json";
import { normalizeItems } from "../core/data/normalizeItems";
import { createNewSave, normalizeSave } from "../core/save/GameState";
import {
  claimUniqueSetRewards,
  recordUniqueDiscovery,
  uniqueSetProgress,
} from "./uniqueCodex";
import { setsForUnique, UNIQUE_SETS, uniqueSetStatus } from "./uniqueSets";

const catalog = normalizeItems(bundled);
const embers = UNIQUE_SETS.find((set) => set.id === "embers")!;

function saveWith(ids: readonly string[], gold = 10) {
  return {
    ...createNewSave(),
    gold,
    discoveredUniques: Object.fromEntries(ids.map((id) => [id, 1])),
  };
}

describe("UNIQUE_SETS", () => {
  it("names only shipped uniques, once per set, and overlaps", () => {
    const ids = new Set<string>();
    for (const set of UNIQUE_SETS) {
      expect(ids.has(set.id)).toBe(false);
      ids.add(set.id);
      expect(set.reward).toBeGreaterThan(0);
      expect(new Set(set.members).size).toBe(set.members.length);
      for (const id of set.members) expect(catalog.uniques[id]).toBeDefined();
    }
    // Overlapping is the point: one unique may sit in several sets.
    expect(setsForUnique("emberglass_lens").map((set) => set.id)).toEqual([
      "embers",
      "reactions",
    ]);
    expect(setsForUnique("emberbrand").map((set) => set.id)).toEqual([
      "embers",
    ]);
    expect(setsForUnique("grudge_maul")).toEqual([]);
  });

  it("counts a set from the ids found so far", () => {
    const status = uniqueSetStatus(new Set(embers.members.slice(0, 2)));
    const row = status.find((set) => set.id === "embers")!;
    expect(row.found).toBe(2);
    expect(row.total).toBe(embers.members.length);
    expect(row.complete).toBe(false);
  });
});

describe("claimUniqueSetRewards", () => {
  it("pays a set when the last member arrives, and only once", () => {
    const last = embers.members[embers.members.length - 1]!;
    const before = saveWith(embers.members.slice(0, -1));
    const next = recordUniqueDiscovery(before, last, 4);
    expect(next.gold).toBe(before.gold + embers.reward);
    expect(next.claimedUniqueSets).toContain("embers");
    expect(
      uniqueSetProgress(next).find((set) => set.id === "embers"),
    ).toMatchObject({ complete: true, claimed: true });
    // Nothing is due a second time: the same save comes back.
    expect(claimUniqueSetRewards(next).save).toBe(next);
    expect(claimUniqueSetRewards(next).paid).toEqual([]);
  });

  it("pays a set the save had already finished", () => {
    const save = saveWith(embers.members);
    const { save: paid, paid: sets } = claimUniqueSetRewards(save);
    expect(sets.map((set) => set.id)).toEqual(["embers"]);
    expect(paid.gold).toBe(save.gold + embers.reward);
  });

  it("leaves an unfinished set alone", () => {
    const save = saveWith(embers.members.slice(0, -1));
    expect(claimUniqueSetRewards(save).save).toBe(save);
  });
});

describe("normalizeSave", () => {
  it("keeps known set ids, deduped, and drops anything else", () => {
    const save = {
      ...createNewSave(),
      claimedUniqueSets: ["embers", "ghost_set", "embers", 3] as never,
    };
    expect(normalizeSave(save).claimedUniqueSets).toEqual(["embers"]);
  });

  it("fills an empty list for a save without the field", () => {
    const save = createNewSave();
    delete (save as Partial<typeof save>).claimedUniqueSets;
    expect(normalizeSave(save).claimedUniqueSets).toEqual([]);
  });
});
