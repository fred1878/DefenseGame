import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import { getGearCatalog } from "./gearCatalog";
import { addItem } from "./inventory";
import { createBaseItem, createUniqueItem } from "./itemGen";
import { createEmptyGear } from "./saveGear";
import { noteUniqueDiscoveries } from "./uniqueCodex";

const catalog = getGearCatalog();
const ids = Object.keys(catalog.uniques);
const firstId = ids[0]!;
const secondId = ids[1]!;

function gearWith(...uniqueIds: string[]) {
  let gear = createEmptyGear();
  for (const id of uniqueIds) {
    gear = addItem(gear, createUniqueItem(catalog, id)).gear;
  }
  return gear;
}

describe("noteUniqueDiscoveries", () => {
  it("records a newly owned unique with the night it was found", () => {
    const save = createNewSave();
    const next = noteUniqueDiscoveries(
      save,
      createEmptyGear(),
      gearWith(firstId),
      4,
    );
    expect(next.discoveredUniques).toEqual({ [firstId]: 4 });
    expect(save.discoveredUniques).toEqual({});
  });

  it("records every unique in a batch", () => {
    const save = createNewSave();
    const next = noteUniqueDiscoveries(
      save,
      createEmptyGear(),
      gearWith(firstId, secondId),
      7,
    );
    expect(next.discoveredUniques).toEqual({
      [firstId]: 7,
      [secondId]: 7,
    });
  });

  it("keeps the night a unique was first found", () => {
    const save = {
      ...createNewSave(),
      discoveredUniques: { [firstId]: 2 },
    };
    const next = noteUniqueDiscoveries(
      save,
      createEmptyGear(),
      gearWith(firstId),
      9,
    );
    expect(next.discoveredUniques).toEqual({ [firstId]: 2 });
  });

  it("ignores a unique the save already carried before", () => {
    const save = createNewSave();
    const before = gearWith(firstId);
    const next = noteUniqueDiscoveries(save, before, gearWith(firstId), 5);
    expect(next).toBe(save);
    expect(next.discoveredUniques).toEqual({});
  });

  it("returns the same save when no unique is new", () => {
    const save = createNewSave();
    const baseId = Object.keys(catalog.bases)[0]!;
    const gear = addItem(
      createEmptyGear(),
      createBaseItem(catalog, baseId, 1),
    ).gear;
    expect(noteUniqueDiscoveries(save, createEmptyGear(), gear, 3)).toBe(save);
    expect(
      noteUniqueDiscoveries(save, createEmptyGear(), createEmptyGear(), 3),
    ).toBe(save);
  });

  it("clamps a bad night to the first night", () => {
    const save = createNewSave();
    const zero = noteUniqueDiscoveries(
      save,
      createEmptyGear(),
      gearWith(firstId),
      0,
    );
    expect(zero.discoveredUniques).toEqual({ [firstId]: 1 });
    const fractional = noteUniqueDiscoveries(
      save,
      createEmptyGear(),
      gearWith(secondId),
      2.9,
    );
    expect(fractional.discoveredUniques).toEqual({ [secondId]: 2 });
    const bad = noteUniqueDiscoveries(
      save,
      createEmptyGear(),
      gearWith(ids[2]!),
      Number.NaN,
    );
    expect(bad.discoveredUniques).toEqual({ [ids[2]!]: 1 });
  });
});
