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

describe("overlapping drops with a clear lane", () => {
  it("reroutes the first link onto a free lane", () => {
    const crossing = {
      trees: [
        {
          id: "tree",
          nodes: [
            { id: "a", requires: [] },
            { id: "m", requires: [] },
            { id: "c", requires: [{ node: "a", minRank: 1 }] },
            { id: "b", requires: [] },
            { id: "d", requires: [{ node: "b", minRank: 1 }] },
          ],
        },
      ],
    } as unknown as TalentCatalog;
    const slots = new Map<string, NodeSlot>([
      ["a", { id: "a", station: 1, x: 100, y: 100 }],
      ["m", { id: "m", station: 2, x: 100, y: 200 }],
      ["c", { id: "c", station: 3, x: 100, y: 300 }],
      ["b", { id: "b", station: 1, x: 140, y: 100 }],
      ["d", { id: "d", station: 3, x: 140, y: 300 }],
    ]);
    const connectors = buildConnectors(crossing, slots, 400);
    expect(connectors).toHaveLength(2);
    expect(connectors[0]!.points.some((p) => p.x < 90)).toBe(true);
  });
});

describe("overlapping same-row links with no clear route", () => {
  it("keeps the first route and still returns every link", () => {
    const sameRow = {
      trees: [
        {
          id: "tree",
          nodes: [
            { id: "a", requires: [] },
            { id: "b", requires: [] },
            { id: "c", requires: [{ node: "a", minRank: 1 }] },
            { id: "d", requires: [{ node: "b", minRank: 1 }] },
          ],
        },
      ],
    } as unknown as TalentCatalog;
    const slots = new Map<string, NodeSlot>([
      ["a", { id: "a", station: 1, x: 100, y: 100 }],
      ["b", { id: "b", station: 1, x: 110, y: 100 }],
      ["c", { id: "c", station: 1, x: 160, y: 100 }],
      ["d", { id: "d", station: 1, x: 170, y: 100 }],
    ]);
    const connectors = buildConnectors(sameRow, slots, 400);
    expect(connectors).toHaveLength(2);
    expect(connectors.map((c) => c.childId).sort()).toEqual(["c", "d"]);
  });
});
