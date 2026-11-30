import { describe, expect, it } from "vitest";
import {
  enemyLines,
  layoutRosterGroupRows,
  type RosterGroupRow,
} from "./rosterGroupRows";

function row(
  enemyId: string,
  baseId: string,
  isGroupHeader: boolean,
  variantIds: string[] = [],
) {
  const y = { value: 0 };
  const part: RosterGroupRow["parts"][number] = {
    obj: {
      get y() {
        return y.value;
      },
      set y(next: number) {
        y.value = next;
      },
      visible: true,
      setVisible: () => undefined,
    } as unknown as RosterGroupRow["parts"][number]["obj"],
    dy: 0,
    shown: true,
  };
  return {
    enemyId,
    baseId,
    isGroupHeader,
    variantIds,
    rowH: 50,
    rowStride: 60,
    centerY: 0,
    slot: -1,
    visible: true,
    parts: [part],
    chevron: null,
  };
}

describe("enemyLines", () => {
  it("groups a base body with its tier variants in roster order", () => {
    const lines = enemyLines(["grunt", "grunt_t2", "grunt_t3", "ward"]);
    expect(lines).toEqual([
      { baseId: "grunt", ids: ["grunt", "grunt_t2", "grunt_t3"] },
      { baseId: "ward", ids: ["ward"] },
    ]);
  });

  it("moves a base id to the head of its line and keeps the line order", () => {
    const lines = enemyLines(["grunt_t2", "ward", "grunt"]);
    expect(lines).toEqual([
      { baseId: "grunt", ids: ["grunt", "grunt_t2"] },
      { baseId: "ward", ids: ["ward"] },
    ]);
  });
});

describe("layoutRosterGroupRows", () => {
  it("shows only base rows until a line is expanded", () => {
    const rows = [
      row("grunt", "grunt", true, ["grunt_t2"]),
      row("grunt_t2", "grunt", false),
      row("ward", "ward", true),
    ];
    expect(layoutRosterGroupRows(rows, new Set(), 10)).toBe(110);
    expect(rows.map((r) => r.visible)).toEqual([true, false, true]);
    expect(rows.map((r) => r.slot)).toEqual([0, -1, 1]);
    expect(rows[2]!.centerY).toBe(85);
  });

  it("inserts the variants under their base row and grows the content", () => {
    const rows = [
      row("grunt", "grunt", true, ["grunt_t2"]),
      row("grunt_t2", "grunt", false),
      row("ward", "ward", true),
    ];
    expect(layoutRosterGroupRows(rows, new Set(["grunt"]), 10)).toBe(170);
    expect(rows[1]!.centerY).toBe(85);
    expect(rows[1]!.parts[0]!.obj.y).toBe(85);
    expect(rows[2]!.centerY).toBe(145);
    expect(rows[2]!.slot).toBe(2);
  });
});
