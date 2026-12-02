import { describe, expect, it } from "vitest";
import {
  gateProblems,
  lowerCounters,
  type MenuWorkRow,
  parseBaseline,
  serialiseBaseline,
  WORK_REGRESS,
} from "./menuBuildGate";

function row(
  menu: string,
  objects: number,
  texts: number,
  icons = 0,
  extra: { labels?: number; textures?: number } = {},
): MenuWorkRow {
  return {
    menu,
    from: "test",
    medianMs: 1,
    minMs: 1,
    objects,
    texts,
    labels: extra.labels ?? texts,
    textures: extra.textures ?? 0,
    icons,
  };
}

function atLimit(value: number): number {
  // The largest value the gate still accepts for a counter recorded at `value`.
  return Math.floor(value * (1 + WORK_REGRESS));
}

describe("menu build gate", () => {
  it("round-trips rows through the baseline format", () => {
    const rows = [row("bag", 477, 199), row("talents", 122, 66, 18)];
    const base = parseBaseline(serialiseBaseline(rows));
    expect([...base.keys()]).toEqual(["bag", "talents"]);
    expect(base.get("talents")).toMatchObject({ texts: 66, icons: 18 });
  });

  it("rejects a baseline that is not a row array", () => {
    expect(() => parseBaseline("{")).toThrow(/not valid JSON/);
    expect(() => parseBaseline('{"menus":[]}')).toThrow(/not an array/);
  });

  it("skips baseline entries without a menu id", () => {
    const base = parseBaseline(
      JSON.stringify([{ objects: 1 }, row("bag", 1, 1)]),
    );
    expect([...base.keys()]).toEqual(["bag"]);
  });

  it("accepts growth up to the allowance and fails just past it", () => {
    const base = parseBaseline(serialiseBaseline([row("bag", 400, 200)]));
    expect(
      gateProblems([row("bag", atLimit(400), atLimit(200))], base),
    ).toEqual([]);
    const grown = gateProblems([row("bag", atLimit(400) + 1, 200)], base);
    expect(grown).toEqual([
      `bag objects 400 → ${atLimit(400) + 1} (+${(((atLimit(400) + 1 - 400) / 400) * 100).toFixed(0)}%)`,
    ]);
  });

  it("gates the label budget even when the canvas texts shrink", () => {
    const base = parseBaseline(serialiseBaseline([row("trader", 70, 26)]));
    // The same labels moved onto the atlas: `texts` drops, `labels` does not.
    const problems = gateProblems(
      [row("trader", 70, 0, 0, { labels: 40 })],
      base,
    );
    expect(problems).toEqual(["trader labels 26 → 40 (+54%)"]);
  });

  it("gates the atlas bakes a build pays for", () => {
    const base = parseBaseline(serialiseBaseline([row("trader", 70, 0)]));
    expect(
      gateProblems([row("trader", 70, 0, 0, { textures: 12 })], base),
    ).toEqual(["trader textures 0 → 12 (new)"]);
  });

  it("names every grown counter, including icons", () => {
    const base = parseBaseline(
      serialiseBaseline([row("talents", 122, 66, 18)]),
    );
    // `labels` held: this is a canvas-text regression, not more labels.
    const problems = gateProblems(
      [row("talents", 122, 80, 18, { labels: 66 })],
      base,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^talents texts 66 → 80 \(\+21%\)$/);
  });

  it("fails a measured menu with no baseline row", () => {
    const base = parseBaseline(serialiseBaseline([row("bag", 400, 200)]));
    expect(
      gateProblems([row("bag", 400, 200), row("newMenu", 10, 5)], base),
    ).toEqual(["newMenu: no baseline row (record it with MENU_BENCH_WRITE=1)"]);
  });

  it("fails a baseline row that was not measured", () => {
    // Dropping a slow menu from the fixture list used to pass silently.
    const base = parseBaseline(
      serialiseBaseline([row("bag", 400, 200), row("trader", 385, 199)]),
    );
    expect(gateProblems([row("bag", 400, 200)], base)).toEqual([
      "trader: in the baseline but not measured (measure it, or re-record to drop it)",
    ]);
  });

  it("treats any growth from zero as a regression", () => {
    const base = parseBaseline(
      serialiseBaseline([row("wavePlanner", 164, 47, 0)]),
    );
    expect(gateProblems([row("wavePlanner", 164, 47, 1)], base)).toEqual([
      "wavePlanner icons 0 → 1 (new)",
    ]);
  });

  it("lowers a recorded baseline, never raises it", () => {
    const base = parseBaseline(
      serialiseBaseline([row("bag", 477, 199), row("talents", 122, 66, 18)]),
    );
    const next = lowerCounters(
      [
        row("bag", 500, 150),
        row("talents", 100, 66, 18),
        row("newMenu", 10, 5),
      ],
      base,
    );
    expect(next.find((r) => r.menu === "bag")).toMatchObject({
      objects: 477,
      texts: 150,
    });
    expect(next.find((r) => r.menu === "talents")).toMatchObject({
      objects: 100,
      icons: 18,
    });
    // A menu the baseline has never seen is recorded as measured.
    expect(next.find((r) => r.menu === "newMenu")).toMatchObject({
      objects: 10,
    });
  });
});
