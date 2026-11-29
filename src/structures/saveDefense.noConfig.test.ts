import { describe, expect, it, vi } from "vitest";

// Saves load before `structures.json` is installed (and in tools that never
// install it): everything normalises without clamping to a config.
vi.mock("./structuresConfig", () => ({
  hasStructuresConfig: () => false,
  getStructuresConfig: () => {
    throw new Error("no config");
  },
}));

import { normalizeSaveDefense } from "./saveDefense";

describe("normalizeSaveDefense without a structures config", () => {
  it("keeps entries as-is, without clamping or footprint checks", () => {
    const out = normalizeSaveDefense({
      structures: [
        {
          uid: "a",
          typeId: "palisade",
          tileX: 1,
          tileY: 5,
          level: 2,
          hp: 77,
          charges: 4.9,
        },
        { uid: "b", typeId: "palisade", tileX: 2, tileY: 5, level: 1 },
      ],
      layouts: [
        { structures: [{ typeId: "ballista", tileX: 1, tileY: 5 }, null] },
        { id: "named", name: "  Keep  ", structures: "nope" },
        "garbage",
      ],
    });
    expect(out.structures[0]).toMatchObject({ hp: 77, charges: 4 });
    expect(out.structures[1]?.hp).toBe(Number.POSITIVE_INFINITY);
    expect(out.layouts.map((l) => l.id)).toEqual(["layout-1", "named"]);
    expect(out.layouts[0]?.name).toBe("Layout 1");
    expect(out.layouts[0]?.structures[0]?.level).toBe(1);
    expect(out.layouts[1]?.name).toBe("Keep");
    expect(out.layouts[1]?.structures).toEqual([]);
  });
});
