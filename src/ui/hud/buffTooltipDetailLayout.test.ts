import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { layoutBuffTooltipDetail } from "./buffTooltipDetailLayout";

/** A `Text` stand-in: one character is ten pixels wide. */
function text(initial = "", height = 10) {
  const t = {
    text: initial,
    width: initial.length * 10,
    height,
    visible: true,
    color: "",
    x: 0,
    y: 0,
    setText(value: string) {
      t.text = value;
      t.width = value.length * 10;
      return t;
    },
    setColor(value: string) {
      t.color = value;
      return t;
    },
    setPosition(x: number, y: number) {
      t.x = x;
      t.y = y;
      return t;
    },
    setVisible(value: boolean) {
      t.visible = value;
      return t;
    },
  };
  return t as unknown as Phaser.GameObjects.Text & typeof t;
}

function runs(count: number, height = 10) {
  return Array.from({ length: count }, () => text("", height));
}

const BASE = "#111111";
const VALUE = "#222222";

describe("layoutBuffTooltipDetail", () => {
  it("draws nothing without segments or runs", () => {
    expect(
      layoutBuffTooltipDetail(runs(2), [], 0, 0, 100, BASE, VALUE, 4),
    ).toBe(0);
    expect(
      layoutBuffTooltipDetail([], [{ text: "a" }], 0, 0, 100, BASE, VALUE, 4),
    ).toBe(0);
  });

  it("draws nothing when every segment is blank", () => {
    const row = runs(2);
    expect(
      layoutBuffTooltipDetail(
        row,
        [{ text: "" }, { text: "" }],
        0,
        0,
        100,
        BASE,
        VALUE,
        4,
      ),
    ).toBe(0);
    expect(row[0]!.visible).toBe(false);
  });

  it("joins words of one colour into a single run", () => {
    const row = runs(4);
    layoutBuffTooltipDetail(
      row,
      [{ text: "one two" }],
      0,
      0,
      500,
      BASE,
      VALUE,
      4,
    );
    expect(row[0]!.text).toBe("one two");
    expect(row[1]!.visible).toBe(false);
  });

  it("wraps a long line onto the next run and colours value words", () => {
    const row = runs(6);
    const height = layoutBuffTooltipDetail(
      row,
      [{ text: "aaaa " }, { text: "+5", value: true }, { text: " more" }],
      10,
      20,
      60,
      BASE,
      VALUE,
      4,
    );
    expect(height).toBeGreaterThan(0);
    expect(
      row
        .map((r) => r.text)
        .filter(Boolean)
        .join(""),
    ).toContain("+5");
    const painted = row.filter((r) => r.visible);
    expect(painted.some((r) => r.color === VALUE)).toBe(true);
    expect(painted.some((r) => r.color === BASE)).toBe(true);
  });

  it("keeps a measure text that already holds the token", () => {
    const row = runs(2);
    row[0]!.setText("word");
    layoutBuffTooltipDetail(row, [{ text: "word" }], 0, 0, 500, BASE, VALUE, 4);
    expect(row[0]!.text).toBe("word");
  });

  it("stops painting when the runs run out, and falls back to the measure height", () => {
    const row = runs(1);
    const height = layoutBuffTooltipDetail(
      row,
      [{ text: "one " }, { text: "two" }],
      0,
      0,
      35,
      BASE,
      VALUE,
      4,
    );
    // Three lines fit in 35px here; only the first can paint, and each empty
    // line takes the measure's height (10) instead of a zero-height row:
    // 10 + gap 4 + 10 + gap 4 + 10.
    expect(height).toBe(38);
    expect(row[0]!.visible).toBe(true);
  });
});
