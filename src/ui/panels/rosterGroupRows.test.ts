import { describe, expect, it, vi } from "vitest";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  addRosterRowParts,
  createGroupChevron,
  enemyLines,
  insertHiddenVariants,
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

describe("addRosterRowParts", () => {
  const part = (y: number, visible = true) =>
    ({
      y,
      visible,
      setVisible: vi.fn(),
    }) as unknown as RosterGroupRow["parts"][number]["obj"];

  it("records each part's offset from the row centre and skips empty slots", () => {
    const added: unknown[] = [];
    const container = {
      add: (child: unknown) => added.push(child),
    } as unknown as Parameters<typeof addRosterRowParts>[0];
    const row: Pick<RosterGroupRow, "parts"> = { parts: [] };
    const above = part(40);
    const below = part(60, false);
    addRosterRowParts(container, row, 50, [above, null, below]);
    expect(row.parts.map((p) => p.dy)).toEqual([-10, 10]);
    expect(row.parts.map((p) => p.shown)).toEqual([true, false]);
    expect(added).toEqual([above, below]);
  });
});

describe("createGroupChevron", () => {
  it("starts collapsed and toggles on release without leaking the tap", () => {
    const scene = fakeScene();
    const onToggle = vi.fn();
    const chevron = createGroupChevron(
      asScene(scene),
      40,
      20,
      15,
      { w: 30, h: 36 },
      onToggle,
    );
    expect((chevron as unknown as { args: unknown[] }).args[2]).toBe("▸");
    expect(
      (chevron as unknown as { last: (m: string) => unknown[] }).last(
        "setOrigin",
      ),
    ).toEqual([0.5, undefined]);

    const down = fakeEventData();
    const stopDown = vi.spyOn(down, "stopPropagation");
    chevron.emit("pointerdown", fakePointer(0, 0), 0, 0, down);
    expect(stopDown).toHaveBeenCalledTimes(1);
    expect(onToggle).not.toHaveBeenCalled();

    const up = fakeEventData();
    const stopUp = vi.spyOn(up, "stopPropagation");
    chevron.emit("pointerup", fakePointer(0, 0), 0, 0, up);
    expect(stopUp).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);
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

describe("insertHiddenVariants", () => {
  it("inserts tier rows under the base the first time a line opens", () => {
    const rows = [
      row("grunt", "grunt", true, ["grunt_t2", "grunt_t3"]),
      row("ward", "ward", true),
    ];
    const mounted: string[] = [];
    const line = {
      baseId: "grunt",
      ids: ["grunt", "grunt_t2", "grunt_t3"],
    };
    const mount = (enemyId: string) => {
      mounted.push(enemyId);
      return row(enemyId, "grunt", false);
    };
    insertHiddenVariants(rows, line, mount);
    expect(mounted).toEqual(["grunt_t2", "grunt_t3"]);
    expect(rows.map((r) => r.enemyId)).toEqual([
      "grunt",
      "grunt_t2",
      "grunt_t3",
      "ward",
    ]);
    insertHiddenVariants(rows, line, mount);
    expect(mounted).toEqual(["grunt_t2", "grunt_t3"]);
    expect(rows).toHaveLength(4);
  });

  it("does nothing for a line with no variants or no header", () => {
    const rows = [row("ward", "ward", true)];
    insertHiddenVariants(rows, { baseId: "ward", ids: ["ward"] }, () =>
      row("nope", "ward", false),
    );
    insertHiddenVariants(
      rows,
      { baseId: "grunt", ids: ["grunt", "grunt_t2"] },
      () => row("grunt_t2", "grunt", false),
    );
    expect(rows.map((r) => r.enemyId)).toEqual(["ward"]);
  });
});
