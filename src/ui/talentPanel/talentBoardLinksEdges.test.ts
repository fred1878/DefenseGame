import { describe, expect, it } from "vitest";
import type { TalentCatalog } from "../../talents/talentTypes";
import type { NodeSlot } from "./talentBoardGrid";
import { buildConnectors } from "./talentBoardLinks";

/** One tree with `top → bottom` down the same column, and `mid` in the drop. */
const catalog = {
  trees: [
    {
      id: "tree",
      nodes: [
        { id: "top", requires: [] },
        { id: "mid", requires: [] },
        { id: "bottom", requires: [{ node: "top", minRank: 1 }] },
      ],
    },
  ],
} as unknown as TalentCatalog;

function slotsAt(x: number) {
  return new Map<string, NodeSlot>([
    ["top", { id: "top", station: 1, x, y: 100 }],
    ["mid", { id: "mid", station: 2, x, y: 150 }],
    ["bottom", { id: "bottom", station: 3, x, y: 220 }],
  ]);
}

describe("lane candidates", () => {
  it("steps a blocked left-half column to the right of the parent", () => {
    const link = buildConnectors(catalog, slotsAt(100), 400).find(
      (c) => c.childId === "bottom",
    )!;
    // `mid` stands in the drop, and the parent sits left of the centre line:
    // the first lane goes out to its right.
    expect(link.points.some((p) => p.x > 100)).toBe(true);
  });

  it("steps a blocked right-half column to the left of the parent", () => {
    const link = buildConnectors(catalog, slotsAt(300), 400).find(
      (c) => c.childId === "bottom",
    )!;
    expect(link.points.some((p) => p.x < 300)).toBe(true);
  });
});
