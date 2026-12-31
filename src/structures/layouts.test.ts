import { describe, expect, it } from "vitest";
import { defenseFieldTiles } from "../config/defense";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import { FortifyController } from "./fortifyController";
import {
  applySandboxEdit,
  clearAllLayouts,
  createLayout,
  deleteLayout,
  duplicateLayout,
  findLayout,
  fullHpStructures,
  layoutFromBase,
  nextLayoutId,
  parseLayoutRef,
  renameLayout,
  resolveRunLayout,
  SANDBOX_POLICY,
  SANDBOX_RULES,
  sandboxEditSave,
  sanitizeLayoutStructures,
  setLayoutStructures,
  uniqueLayoutName,
} from "./layouts";
import { rockReservedTiles, tileKey } from "./placement";
import { getStructuresConfig } from "./structuresConfig";
import { useStructuresFixture } from "../test/structuresFixture";
import type { LayoutStructure, PlacedStructure } from "./structureTypes";

const cfg = () => getStructuresConfig();

function freeTiles(row: number, count: number): number[] {
  const reserved = rockReservedTiles();
  const out: number[] = [];
  for (let x = 0; x < defenseFieldTiles().cols && out.length < count; x++) {
    if (!reserved.has(tileKey(x, row))) out.push(x);
  }
  return out;
}

function baseSave(): SaveGame {
  const save = createNewSave();
  const [a, b] = freeTiles(6, 2) as [number, number];
  const structures: PlacedStructure[] = [
    { uid: "s1", typeId: "palisade", tileX: a, tileY: 6, level: 1, hp: 10 },
    {
      uid: "s2",
      typeId: "wall",
      tileX: b,
      tileY: 6,
      level: 2,
      hp: 0,
      ruined: true,
    },
  ];
  return {
    ...save,
    gold: 123,
    buildings: { ...save.buildings, yard: 1 },
    defense: { ...save.defense, structures },
  };
}

useStructuresFixture();

describe("layout refs and names", () => {
  it("parses refs and falls back to the base layout", () => {
    expect(parseLayoutRef({ kind: "saved", id: "l3" })).toEqual({
      kind: "saved",
      id: "l3",
    });
    expect(parseLayoutRef({ kind: "saved", id: "" })).toEqual({ kind: "base" });
    expect(parseLayoutRef({ kind: "base" })).toEqual({ kind: "base" });
    expect(parseLayoutRef(null)).toEqual({ kind: "base" });
    expect(parseLayoutRef("x")).toEqual({ kind: "base" });
  });

  it("makes names unique case-insensitively and within the length limit", () => {
    const layouts = [
      { id: "l1", name: "Maze", structures: [] },
      { id: "l2", name: "maze 2", structures: [] },
    ];
    expect(uniqueLayoutName(cfg(), layouts, "MAZE")).toBe("MAZE 3");
    expect(uniqueLayoutName(cfg(), layouts, "Maze", "l1")).toBe("Maze");
    expect(uniqueLayoutName(cfg(), layouts, "   ")).toBe("Layout");
    const long = uniqueLayoutName(cfg(), layouts, "x".repeat(60));
    expect(long.length).toBeLessThanOrEqual(cfg().layoutNameMaxLen);
    expect(nextLayoutId(layouts)).toBe("l3");
  });

  it("the sandbox cap equals the Yard L3 cap (the sandbox session runs at Yard 3)", () => {
    expect(cfg().sandboxMaxStructures).toBe(cfg().maxStructuresByYardLevel[2]);
  });
});

describe("layout storage rules", () => {
  it("creates, renames, duplicates and deletes within the limits", () => {
    let save = baseSave();
    const made = createLayout(cfg(), save, "Maze");
    expect(made.ok).toBe(true);
    save = made.save;
    expect(save.defense.layouts).toHaveLength(1);
    const dup = duplicateLayout(cfg(), save, made.ok ? made.id : "");
    expect(dup.ok && findLayout(dup.save, dup.id)?.name).toBe("Maze copy");
    save = dup.save;
    expect(renameLayout(cfg(), save, "l1", "maze copy").ok).toBe(true);
    // Rename to a name another layout owns gets a suffix, not a clash.
    const r = renameLayout(cfg(), save, "l1", "MAZE COPY");
    expect(r.ok && findLayout(r.save, "l1")?.name).toBe("MAZE COPY 2");
    expect(renameLayout(cfg(), save, "nope", "x").ok).toBe(false);
    const del = deleteLayout(save, "l1");
    expect(del.ok && del.save.defense.layouts.map((l) => l.id)).toEqual(["l2"]);
    expect(deleteLayout(save, "nope").ok).toBe(false);
    expect(clearAllLayouts(save).defense.layouts).toEqual([]);
  });

  it("refuses a ninth layout", () => {
    let save = baseSave();
    for (let i = 0; i < cfg().maxSavedLayouts; i++) {
      const r = createLayout(cfg(), save, `L${i}`);
      expect(r.ok).toBe(true);
      save = r.save;
    }
    const over = createLayout(cfg(), save, "one more");
    expect(over.ok).toBe(false);
    expect(over.save.defense.layouts).toHaveLength(cfg().maxSavedLayouts);
  });

  it("sanitises: bad tiles, overlaps, over-cap and tier clamp", () => {
    const [a] = freeTiles(6, 1) as [number];
    const items: LayoutStructure[] = [
      { typeId: "palisade", tileX: a, tileY: 6, level: 9 },
      { typeId: "palisade", tileX: a, tileY: 6, level: 1 }, // overlap
      { typeId: "palisade", tileX: a, tileY: 0, level: 1 }, // outside the band
      { typeId: "palisade", tileX: -1, tileY: 6, level: 1 }, // off the field
    ];
    const out = sanitizeLayoutStructures(cfg(), items);
    expect(out).toEqual([{ typeId: "palisade", tileX: a, tileY: 6, level: 1 }]);
    const many: LayoutStructure[] = [];
    for (let y = 2; y <= 17; y++) {
      for (const x of freeTiles(y, 9)) {
        many.push({ typeId: "palisade", tileX: x, tileY: y, level: 1 });
      }
    }
    expect(sanitizeLayoutStructures(cfg(), many).length).toBeLessThanOrEqual(
      cfg().sandboxMaxStructures,
    );
  });

  it("every type and tier is legal in a layout regardless of the Yard", () => {
    const save = createNewSave();
    expect(save.buildings.yard ?? 0).toBe(0);
    const row = freeTiles(8, 2);
    const items: LayoutStructure[] = [
      { typeId: "ballista", tileX: row[0]!, tileY: 8, level: 2 },
    ];
    expect(sanitizeLayoutStructures(cfg(), items)).toHaveLength(1);
  });
});

describe("runs get a throw-away full-HP copy", () => {
  it("the base layout resolves to full HP, standing structures with fresh uids", () => {
    const save = baseSave();
    const r = resolveRunLayout(cfg(), save, { kind: "base" });
    expect(r.fellBack).toBe(false);
    expect(r.structures).toHaveLength(2);
    expect(r.structures.map((s) => s.uid)).toEqual(["d1", "d2"]);
    expect(r.structures[0]!.hp).toBe(cfg().types.palisade.levels[0]!.hp);
    expect(r.structures[1]!.hp).toBe(cfg().types.wall.levels[1]!.hp);
    expect(r.structures.every((s) => s.ruined === undefined)).toBe(true);
    // The saved base is untouched.
    expect(save.defense.structures[0]!.hp).toBe(10);
    expect(save.defense.structures[1]!.ruined).toBe(true);
  });

  it("a saved layout resolves to itself; a missing one falls back to the base", () => {
    let save = baseSave();
    const made = createLayout(
      cfg(),
      save,
      "Maze",
      layoutFromBase(cfg(), save).slice(0, 1),
    );
    save = made.save;
    const saved = resolveRunLayout(cfg(), save, {
      kind: "saved",
      id: made.ok ? made.id : "",
    });
    expect(saved.structures).toHaveLength(1);
    expect(saved.ref.kind).toBe("saved");
    const missing = resolveRunLayout(cfg(), save, {
      kind: "saved",
      id: "gone",
    });
    expect(missing.fellBack).toBe(true);
    expect(missing.ref).toEqual({ kind: "base" });
    expect(missing.structures).toHaveLength(2);
  });

  it("traps and kegs start with full charges", () => {
    const [x] = freeTiles(8, 1) as [number];
    const out = fullHpStructures(cfg(), [
      { typeId: "palisade", tileX: x, tileY: 7, level: 1 },
      { typeId: "spike_trap", tileX: x, tileY: 8, level: 2 },
    ]);
    expect(out[1]!.charges).toBe(cfg().types.spike_trap.levels[1]!.charges);
  });
});

describe("sandbox editing never reaches the base layout", () => {
  it("edits only the layout; base structures, gold and buildings are untouched", () => {
    const real0 = baseSave();
    const made = createLayout(cfg(), real0, "Maze");
    const real = made.save;
    const id = made.ok ? made.id : "";
    const edit0 = sandboxEditSave(cfg(), real, id);
    expect(edit0.buildings).toEqual(real.buildings);
    const changes: SaveGame[] = [];
    const ctl = new FortifyController(
      cfg(),
      edit0,
      (v) => changes.push(v),
      SANDBOX_POLICY,
      SANDBOX_RULES,
    );
    // Everything is available in the sandbox palette.
    expect(ctl.paletteTypes()).toEqual(
      expect.arrayContaining(["ballista", "powder_keg", "tar_pit"]),
    );
    const [x, y] = freeTiles(9, 2) as [number, number];
    ctl.armType("ballista");
    expect(ctl.tap(x, 9).kind).toBe("placed");
    ctl.armType("wall");
    expect(ctl.tap(y, 12).kind).toBe("placed");
    ctl.armType(null);
    ctl.tap(y, 12);
    // Every tier is open in the sandbox, so the wall upgrades straight away.
    expect(ctl.upgradeSelected().kind).toBe("selected");
    let result = real;
    for (const v of changes) result = applySandboxEdit(cfg(), result, id, v);
    const layout = findLayout(result, id)!;
    expect(layout.structures.map((s) => s.typeId).sort()).toEqual([
      "ballista",
      "wall",
    ]);
    expect(layout.structures.find((s) => s.typeId === "wall")!.level).toBe(
      cfg().types.wall.levels.length,
    );
    expect(result.defense.structures).toBe(real.defense.structures);
    expect(result.gold).toBe(real.gold);
    expect(result.buildings).toEqual(real.buildings);
  });

  it("a stale layout id leaves the save alone", () => {
    const real = baseSave();
    const v = sandboxEditSave(cfg(), real, "gone");
    expect(applySandboxEdit(cfg(), real, "gone", v)).toBe(real);
    expect(setLayoutStructures(cfg(), real, "gone", [])).toBe(real);
  });
});

describe("sandbox cap (review I12)", () => {
  it("the editor's cap is sandboxMaxStructures, not the Yard-3 cap", () => {
    const small = { ...cfg(), sandboxMaxStructures: 2 };
    const real0 = baseSave();
    const made = createLayout(small, real0, "Tiny");
    const id = made.ok ? made.id : "";
    const ctl = new FortifyController(
      small,
      sandboxEditSave(small, made.save, id),
      () => {},
      SANDBOX_POLICY,
      SANDBOX_RULES,
    );
    expect(ctl.capacity().cap).toBe(2);
  });
});

describe("layouts edge cases", () => {
  it("ids only count the l<N> form", () => {
    expect(nextLayoutId([{ id: "custom" }, { id: "l4" }])).toBe("l5");
    expect(nextLayoutId([{ id: "custom" }])).toBe("l1");
  });

  it("uniqueLayoutName gives up after 1000 collisions", () => {
    const taken = Array.from({ length: 1000 }, (_, i) => ({
      id: `x${i}`,
      name: i === 0 ? "Wall" : `Wall ${i + 1}`,
      structures: [],
    }));
    expect(uniqueLayoutName(cfg(), taken, "Wall")).toBe("Wall");
  });

  it("sanitising clamps odd levels", () => {
    const x = freeTiles(6, 1)[0]!;
    const [kept] = sanitizeLayoutStructures(cfg(), [
      { typeId: "palisade", tileX: x, tileY: 6, level: Number.NaN },
    ]);
    expect(kept?.level).toBe(1);
  });

  it("unknown layout ids fail for duplicate / delete and are ignored for edits", () => {
    const save = baseSave();
    expect(duplicateLayout(cfg(), save, "nope").ok).toBe(false);
    expect(deleteLayout(save, "nope").ok).toBe(false);
    expect(setLayoutStructures(cfg(), save, "nope", [])).toBe(save);
    const made = createLayout(cfg(), save, "A", []);
    const other = createLayout(cfg(), made.save, "B", []);
    const [madeId, otherId] = other.save.defense.layouts.map((l) => l.id) as [
      string,
      string,
    ];
    const x = freeTiles(6, 1)[0]!;
    const edited = setLayoutStructures(cfg(), other.save, madeId, [
      { typeId: "palisade", tileX: x, tileY: 6, level: 1 },
    ]);
    expect(findLayout(edited, madeId)?.structures).toHaveLength(1);
    expect(findLayout(edited, otherId)?.structures).toHaveLength(0);
  });
});

describe("wall-mounted spikes in layouts", () => {
  it("sanitizes layout spikes after the solids, dropping unmounted ones", () => {
    const [x] = freeTiles(12, 1) as [number];
    const out = sanitizeLayoutStructures(cfg(), [
      { typeId: "spike_trap", tileX: x, tileY: 13, level: 1 },
      { typeId: "palisade", tileX: x, tileY: 12, level: 1 },
      { typeId: "spike_trap", tileX: 8, tileY: 15, level: 1 },
    ]);
    expect(out.map((s) => s.typeId)).toEqual(["palisade", "spike_trap"]);
    expect(out[1]).toMatchObject({ tileX: x, tileY: 13 });
  });

  it("full-HP copies drop spikes that touch no solid structure", () => {
    const out = fullHpStructures(cfg(), [
      { typeId: "spike_trap", tileX: 6, tileY: 12, level: 1 },
    ]);
    expect(out).toEqual([]);
  });

  it("sandbox edits rename spike anchors with their walls", () => {
    const [x] = freeTiles(12, 1) as [number];
    const base = createNewSave();
    const save: SaveGame = {
      ...base,
      buildings: { ...base.buildings, yard: 3 },
      defense: {
        structures: [],
        layouts: [
          {
            id: "l1",
            name: "Mounted",
            structures: [
              { typeId: "palisade", tileX: x, tileY: 12, level: 1 },
              { typeId: "spike_trap", tileX: x, tileY: 13, level: 1 },
            ],
          },
        ],
      },
    };
    const edit = sandboxEditSave(cfg(), save, "l1");
    const [w, t] = edit.defense.structures;
    expect(w?.uid).toBe("s1");
    expect(t).toMatchObject({ uid: "s2", anchorUid: "s1" });
    const plain = sandboxEditSave(cfg(), save, "gone");
    expect(plain.defense.structures).toEqual([]);
  });
});
