import { describe, expect, it } from "vitest";
import {
  DRAG_THRESHOLD_PX,
  anchorUnder,
  dropAllowed,
  structureGrab,
  onField,
  pastDragThreshold,
} from "./fortifyGrabDrag";

const FIELD = { cols: 9, rows: 22 };

describe("fortifyGrabDrag", () => {
  it("picks a structure up with its grab offset kept", () => {
    const grab = structureGrab(
      { uid: "a", tileX: 3, tileY: 6 },
      { tileX: 4, tileY: 6 },
      { x: 100, y: 200 },
    );
    expect(grab).toEqual({
      uid: "a",
      tileX: 4,
      tileY: 6,
      offX: 1,
      offY: 0,
      x: 100,
      y: 200,
    });
  });

  it("refuses a grab on open ground or on rubble", () => {
    const tile = { tileX: 3, tileY: 6 };
    expect(structureGrab(undefined, tile, { x: 0, y: 0 })).toBeNull();
    expect(
      structureGrab({ uid: "a", tileX: 3, tileY: 6, ruined: true }, tile, {
        x: 0,
        y: 0,
      }),
    ).toBeNull();
  });

  it("puts the anchor back under the pointer, offset included", () => {
    const grab = structureGrab(
      { uid: "a", tileX: 3, tileY: 6 },
      { tileX: 4, tileY: 7 },
      { x: 0, y: 0 },
    )!;
    expect(anchorUnder(grab, { tileX: 6, tileY: 9 })).toEqual({
      tileX: 5,
      tileY: 8,
    });
  });

  it("turns a press into a drag only past the threshold", () => {
    const from = { x: 10, y: 10 };
    expect(
      pastDragThreshold(from, { x: 10 + DRAG_THRESHOLD_PX - 1, y: 10 }),
    ).toBe(false);
    expect(pastDragThreshold(from, { x: 10 + DRAG_THRESHOLD_PX, y: 10 })).toBe(
      true,
    );
    expect(pastDragThreshold(from, { x: 10, y: 10 - DRAG_THRESHOLD_PX })).toBe(
      true,
    );
  });

  it("knows the field bounds", () => {
    expect(onField({ tileX: 0, tileY: 0 }, FIELD)).toBe(true);
    expect(
      onField({ tileX: FIELD.cols - 1, tileY: FIELD.rows - 1 }, FIELD),
    ).toBe(true);
    expect(onField({ tileX: -1, tileY: 0 }, FIELD)).toBe(false);
    expect(onField({ tileX: 0, tileY: -1 }, FIELD)).toBe(false);
    expect(onField({ tileX: FIELD.cols, tileY: 0 }, FIELD)).toBe(false);
    expect(onField({ tileX: 0, tileY: FIELD.rows }, FIELD)).toBe(false);
  });

  it("refuses a drop off the field or on the tile the structure already has", () => {
    expect(
      dropAllowed({ tileX: 2, tileY: 6 }, { tileX: 1, tileY: 6 }, FIELD),
    ).toBe(true);
    expect(
      dropAllowed({ tileX: 1, tileY: 6 }, { tileX: 1, tileY: 6 }, FIELD),
    ).toBe(false);
    expect(dropAllowed({ tileX: 1, tileY: 6 }, undefined, FIELD)).toBe(true);
    expect(
      dropAllowed(
        { tileX: FIELD.cols, tileY: 6 },
        { tileX: 1, tileY: 6 },
        FIELD,
      ),
    ).toBe(false);
  });
});
