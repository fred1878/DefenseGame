import { describe, expect, it } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import type { SaveGame } from "../../core/save/saveTypes";
import { createLayout } from "../../structures/layouts";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { placedStructuresForRun, structuresPersist } from "./DefenseStructures";
import { useDefenseMap } from "../../test/defenseMapFixture";

function save(): SaveGame {
  const s = createNewSave();
  return {
    ...s,
    defense: {
      ...s.defense,
      structures: [
        { uid: "s1", typeId: "palisade", tileX: 1, tileY: 8, level: 1, hp: 7 },
      ],
    },
  };
}

const night = {
  endless: false,
  wavePlanner: false,
  reverseSiege: false,
} as const;

useDefenseMap();

describe("structuresPersist", () => {
  it("only a campaign night writes structure wear back; debug modes never do", () => {
    expect(
      structuresPersist({
        endless: false,
        wavePlanner: false,
        reverseSiege: false,
      }),
    ).toBe(true);
    expect(
      structuresPersist({
        endless: true,
        wavePlanner: false,
        reverseSiege: false,
      }),
    ).toBe(false);
    expect(
      structuresPersist({
        endless: false,
        wavePlanner: true,
        reverseSiege: false,
      }),
    ).toBe(false);
    expect(
      structuresPersist({
        endless: false,
        wavePlanner: false,
        reverseSiege: true,
      }),
    ).toBe(false);
  });
});

describe("placedStructuresForRun", () => {
  it("a campaign night uses the saved base layout itself (wear and all)", () => {
    const s = save();
    const placed = placedStructuresForRun(
      { ...night, layout: { kind: "base" } },
      s,
    );
    expect(placed).toBe(s.defense.structures);
    expect(placed[0]?.hp).toBe(7);
  });

  it("Endless and Wave Planner start from a full-HP copy of the base by default", () => {
    const s = save();
    for (const mode of [
      { endless: true, wavePlanner: false, reverseSiege: false },
      { endless: false, wavePlanner: true, reverseSiege: false },
    ]) {
      const placed = placedStructuresForRun(
        { ...mode, layout: { kind: "base" } },
        s,
      );
      expect(placed).not.toBe(s.defense.structures);
      expect(placed).toHaveLength(1);
      expect(placed[0]?.hp).toBe(
        getStructuresConfig().types.palisade.levels[0]!.hp,
      );
    }
    expect(s.defense.structures[0]?.hp).toBe(7); // the base is never touched
  });

  it("a saved layout feeds the debug run; a missing one falls back to the base", () => {
    const base = save();
    const made = createLayout(getStructuresConfig(), base, "Maze", [
      { typeId: "ballista", tileX: 6, tileY: 12, level: 2 },
      { typeId: "wall", tileX: 2, tileY: 8, level: 2 },
    ]);
    const s = made.save;
    const id = made.ok ? made.id : "";
    const mode = {
      endless: true,
      wavePlanner: false,
      reverseSiege: false,
    } as const;
    const saved = placedStructuresForRun(
      { ...mode, layout: { kind: "saved", id } },
      s,
    );
    expect(saved.map((p) => `${p.typeId}${p.level}`)).toEqual([
      "ballista2",
      "wall2",
    ]);
    const missing = placedStructuresForRun(
      { ...mode, layout: { kind: "saved", id: "gone" } },
      s,
    );
    expect(missing.map((p) => p.typeId)).toEqual(["palisade"]);
  });

  it("reverse siege places no fort layout on the town street", () => {
    const s = save();
    const placed = placedStructuresForRun(
      {
        endless: false,
        wavePlanner: false,
        reverseSiege: true,
        layout: { kind: "base" },
      },
      s,
    );
    expect(placed).toEqual([]);
    expect(s.defense.structures[0]?.hp).toBe(7);
  });
});
