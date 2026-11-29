import { describe, expect, it } from "vitest";
import { GAME } from "../../config";
import { saveMenuLayout, saveMenuRowCenterY } from "./saveMenuLayout";

describe("saveMenuLayout", () => {
  const l = saveMenuLayout();

  it("lists the buttons in creation order", () => {
    expect(l.buttons.map((b) => b.id)).toEqual([
      "save",
      "load",
      "delete",
      "startNew",
      "confirm",
      "cancel",
    ]);
  });

  it("centres the slot list and stacks rows by height + gap", () => {
    expect(l.listLeft * 2 + l.rowW).toBeCloseTo(GAME.width);
    expect(saveMenuRowCenterY(l, 1) - saveMenuRowCenterY(l, 0)).toBeCloseTo(
      l.rowH + l.gap,
    );
  });

  it("keeps every control inside the canvas with a side margin", () => {
    for (const b of l.buttons) {
      expect(b.x).toBeGreaterThanOrEqual(16);
      expect(b.x + b.width).toBeLessThanOrEqual(GAME.width - 16);
      expect(b.y + b.height).toBeLessThanOrEqual(GAME.height);
    }
    const lastRow = saveMenuRowCenterY(l, 4) + l.rowH / 2;
    expect(lastRow).toBeLessThan(l.promptY);
    expect(l.promptY).toBeLessThan(l.hintY);
    expect(l.hintY).toBeLessThan(l.actionY);
  });

  it("spreads the slot actions across one row without overlapping", () => {
    const [save, load, del] = l.buttons;
    for (const b of [load, del]) expect(b?.y).toBe(save?.y);
    expect((save?.x ?? 0) + (save?.width ?? 0)).toBeLessThanOrEqual(
      load?.x ?? 0,
    );
    expect((load?.x ?? 0) + (load?.width ?? 0)).toBeLessThanOrEqual(
      del?.x ?? 0,
    );
    // Confirm + Cancel mirror each other around the centre line.
    const confirm = l.buttons.find((b) => b.id === "confirm");
    const cancel = l.buttons.find((b) => b.id === "cancel");
    expect((confirm?.x ?? 0) + (cancel?.x ?? 0) + (cancel?.width ?? 0)).toBe(
      GAME.width,
    );
  });
});
