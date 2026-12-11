import { describe, expect, it } from "vitest";
import {
  compareColumns,
  detailTextRight,
  fitCompareRows,
  fitDetailLines,
  planCard,
} from "./gearPanelDetail";

// Detail-box geometry of the two panels: lines start 90 px under the card top,
// and a grown card may cover the panel's content up to its first row.
const BAG = { baseTop: 838, bottom: 1108, header: 90 };
const SHOP = { baseTop: 742, bottom: 1086, header: 90 };

describe("detail line width", () => {
  it("gives a tagged line all the room left of its tag", () => {
    // Without a tag the line owns the whole content column (36..508).
    expect(detailTextRight(undefined)).toBe(508);
    // A 40 px tag only costs the text those 40 px and an 8 px gap: the old
    // fixed 342 column threw 118 px away on the same line.
    expect(detailTextRight(40)).toBe(460);
  });

  it("keeps at least 300 px of text beside a tag at its widest", () => {
    // 160 px is the tag cap, and 36 px is where the text starts: even a fully
    // fitted tag leaves the line a readable column instead of an ellipsis.
    expect(detailTextRight(160) - 36).toBeGreaterThanOrEqual(300);
  });
});

describe("compare table geometry", () => {
  it("keeps its columns ordered inside the card's text column", () => {
    const cols = compareColumns();
    // The table is pinned to the same right edge as the stat text, so it moves
    // with the card instead of sitting on numbers written for one width.
    expect(cols.right).toBe(detailTextRight(undefined));
    expect(cols.from).toBeLessThan(cols.delta);
    expect(cols.delta).toBeLessThan(cols.right);
  });
});

describe("detail line fit", () => {
  it("keeps the roomy pitch for a short roll", () => {
    expect(fitDetailLines(4, 168)).toEqual({ pitch: 22, shown: 4 });
  });

  it("tightens the pitch before it drops a line", () => {
    expect(fitDetailLines(9, 168)).toEqual({ pitch: 18, shown: 9 });
  });

  it("trims the tail and spends a note line when nothing else fits", () => {
    // 120 px: 24 goes to "+N more in the expanded card", 96 holds six lines.
    expect(fitDetailLines(10, 120)).toEqual({ pitch: 16, shown: 6 });
  });

  it("is stable for an empty line list", () => {
    expect(fitDetailLines(0, 120)).toEqual({ pitch: 22, shown: 0 });
  });
});

describe("card plan", () => {
  it("grows the shop card over its stock grid to keep every row", () => {
    // A nine-line epic reads as six lines once its built-in stats are one row.
    const plan = planCard({
      ...SHOP,
      lineCount: 6,
      rowCount: 8,
      hasTable: true,
    });
    expect(plan.top).toBe(673);
    expect(plan.rows).toBe(8);
    expect(plan.lines).toEqual({ pitch: 16, shown: 6 });
  });

  it("trims the table when the card is minimised back to its own box", () => {
    const open = planCard({
      ...SHOP,
      lineCount: 6,
      rowCount: 8,
      hasTable: true,
    });
    const shut = planCard({
      ...SHOP,
      grow: false,
      lineCount: 6,
      rowCount: 8,
      hasTable: true,
    });
    expect(shut.top).toBe(SHOP.baseTop);
    expect(shut.rows).toBeLessThan(open.rows);
    expect(shut.lines.shown).toBeLessThan(open.lines.shown);
  });

  it("grows past the grid and keeps every row when the table is long", () => {
    // Twelve rows need 501 px: the card grows to 585 instead of cutting four.
    const plan = planCard({
      ...SHOP,
      lineCount: 6,
      rowCount: 12,
      hasTable: true,
    });
    expect(plan.top).toBe(585);
    expect(plan.rows).toBe(12);
  });

  it("keeps the short card top when the whole roll and table fit", () => {
    const plan = planCard({
      ...SHOP,
      lineCount: 5,
      rowCount: 4,
      hasTable: true,
    });
    expect(plan).toEqual({
      top: 742,
      rows: 4,
      lines: { pitch: 22, shown: 5 },
    });
  });

  it("grows the bag card over its grid to keep every row", () => {
    const plan = planCard({
      ...BAG,
      lineCount: 6,
      rowCount: 8,
      hasTable: true,
    });
    expect(plan.top).toBe(695);
    expect(plan.rows).toBe(8);
    expect(plan.lines).toEqual({ pitch: 16, shown: 6 });
  });

  it("has no table for an item the shop does not compare", () => {
    const plan = planCard({
      ...BAG,
      lineCount: 3,
      rowCount: 0,
      hasTable: false,
    });
    expect(plan.rows).toBe(0);
    expect(plan.lines).toEqual({ pitch: 22, shown: 3 });
  });
});

describe("compare row fit", () => {
  const row = (label: string, keep = false) => ({
    label,
    from: "0",
    to: "1",
    delta: "▲1",
    better: true,
    ...(keep ? { keep } : {}),
  });

  it("keeps the leading rows and the pinned gold row when trimming", () => {
    const rows = [
      row("A"),
      row("B"),
      row("C"),
      row("D"),
      row("Gold after sale", true),
    ];
    expect(fitCompareRows(rows, 3).map((r) => r.label)).toEqual([
      "A",
      "B",
      "Gold after sale",
    ]);
    expect(fitCompareRows(rows, 1).map((r) => r.label)).toEqual([
      "Gold after sale",
    ]);
  });

  it("returns every row untouched when they all fit", () => {
    const rows = [row("A"), row("B")];
    expect(fitCompareRows(rows, 8)).toBe(rows);
  });
});
