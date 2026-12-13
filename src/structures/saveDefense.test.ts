import { describe, expect, it } from "vitest";
import { createNewSave, normalizeSave } from "../core/save/GameState";
import {
  createEmptySaveDefense,
  normalizeLayoutName,
  normalizeSaveDefense,
} from "./saveDefense";
import { getStructuresConfig } from "./structuresConfig";
import { useStructuresFixture } from "../test/structuresFixture";

const palisade = (uid: string, tileX: number, tileY: number, extra = {}) => ({
  uid,
  typeId: "palisade",
  tileX,
  tileY,
  level: 1,
  hp: 120,
  ...extra,
});

useStructuresFixture();

describe("SaveGame.defense", () => {
  it("a new save starts empty", () => {
    expect(createNewSave().defense).toEqual(createEmptySaveDefense());
  });

  it("an old save without the field normalises to empty", () => {
    const old = createNewSave() as Partial<ReturnType<typeof createNewSave>>;
    delete old.defense;
    const loaded = normalizeSave(old as ReturnType<typeof createNewSave>);
    expect(loaded.defense).toEqual({ structures: [], layouts: [] });
  });

  it("garbage input never throws", () => {
    for (const raw of [null, 5, "x", [], { structures: 4, layouts: "no" }]) {
      expect(normalizeSaveDefense(raw)).toEqual({
        structures: [],
        layouts: [],
      });
    }
  });

  it("keeps valid structures and drops bad entries", () => {
    const out = normalizeSaveDefense({
      structures: [
        palisade("a", 1, 5),
        palisade("a", 2, 5), // duplicate uid
        palisade("b", 1, 5), // overlaps a
        palisade("c", 99, 5), // off the field
        { uid: "d", typeId: "nope", tileX: 1, tileY: 1, level: 1, hp: 1 },
        { typeId: "palisade", tileX: 3, tileY: 3, level: 1, hp: 1 }, // no uid
        palisade("e", 1.5, 3), // fractional tile
      ],
    });
    expect(out.structures.map((s) => s.uid)).toEqual(["a"]);
  });

  it("clamps hp and charges to the level's maxima and fills charges", () => {
    const cfg = getStructuresConfig();
    const out = normalizeSaveDefense({
      structures: [
        palisade("a", 1, 5, { hp: 99999 }),
        {
          uid: "t",
          typeId: "spike_trap",
          tileX: 2,
          tileY: 5,
          level: 1,
          hp: 0,
          charges: 999,
        },
        { uid: "u", typeId: "spike_trap", tileX: 3, tileY: 5, level: 2, hp: 0 },
        palisade("n", 4, 5, { hp: -5, level: 9 }),
      ],
    });
    const byUid = Object.fromEntries(out.structures.map((s) => [s.uid, s]));
    expect(byUid.a?.hp).toBe(cfg.types.palisade.levels[0]?.hp);
    expect(byUid.t?.charges).toBe(cfg.types.spike_trap.levels[0]?.charges);
    expect(byUid.u?.charges).toBe(cfg.types.spike_trap.levels[1]?.charges);
    expect(byUid.n?.level).toBe(cfg.types.palisade.levels.length);
    expect(byUid.n?.hp).toBe(0);
  });

  it("migrates an old ballista ladder onto the catapult", () => {
    const out = normalizeSaveDefense({
      structures: [
        { uid: "b1", typeId: "ballista", tileX: 1, tileY: 5, level: 1, hp: 1 },
        { uid: "b2", typeId: "ballista", tileX: 3, tileY: 5, level: 2, hp: 1 },
        { uid: "b3", typeId: "ballista", tileX: 5, tileY: 5, level: 3, hp: 1 },
        { uid: "b4", typeId: "ballista", tileX: 7, tileY: 5, level: 9, hp: 1 },
      ],
    });
    const byUid = Object.fromEntries(out.structures.map((s) => [s.uid, s]));
    // L1 stays a ballista; the old catapult and trebuchet tiers are the new
    // type's two tiers, and a level past the ladder clamps to its top.
    expect(byUid.b1).toMatchObject({ typeId: "ballista", level: 1 });
    expect(byUid.b2).toMatchObject({ typeId: "catapult", level: 1 });
    expect(byUid.b3).toMatchObject({ typeId: "catapult", level: 2 });
    expect(byUid.b4).toMatchObject({ typeId: "catapult", level: 2 });
  });

  it("normalises saved layouts: names, caps, duplicates", () => {
    const cfg = getStructuresConfig();
    const layouts = Array.from({ length: cfg.maxSavedLayouts + 3 }, (_, i) => ({
      id: `l${i}`,
      name: i === 0 ? `  ${"x".repeat(80)}  ` : "",
      structures: [{ typeId: "palisade", tileX: 1, tileY: 5, level: 2 }],
    }));
    layouts.push({ id: "l1", name: "dup", structures: [] });
    const out = normalizeSaveDefense({ structures: [], layouts });
    expect(out.layouts).toHaveLength(cfg.maxSavedLayouts);
    expect(out.layouts[0]?.name).toHaveLength(cfg.layoutNameMaxLen);
    expect(out.layouts[1]?.name).toBe("Layout 2");
  });

  it("round-trips through normalizeSave unchanged", () => {
    const save = createNewSave();
    save.defense = normalizeSaveDefense({
      structures: [palisade("a", 1, 5)],
      layouts: [
        {
          id: "x",
          name: "Wall of doom",
          structures: [{ typeId: "ballista", tileX: 1, tileY: 6, level: 3 }],
        },
      ],
    });
    expect(normalizeSave(JSON.parse(JSON.stringify(save))).defense).toEqual(
      save.defense,
    );
  });

  it("trims layout names", () => {
    expect(normalizeLayoutName("  a   b  ", 24, "F")).toBe("a b");
    expect(normalizeLayoutName(7, 24, "F")).toBe("F");
  });
});
