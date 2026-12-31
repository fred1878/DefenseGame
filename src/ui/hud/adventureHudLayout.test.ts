import { describe, expect, it } from "vitest";
import type Phaser from "phaser";
import {
  adventureHudLayout,
  type AdventureHudBox,
  type AdventureHudLayout,
} from "./adventureHudLayout";
import type { SafeInsets } from "../layout/screenLayoutCore";

const ZERO: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const EPS = 0.001;

function scene(width: number, height: number): Phaser.Scene {
  return { scale: { width, height } } as unknown as Phaser.Scene;
}

function centerBox(
  x: number,
  y: number,
  width: number,
  height: number,
): AdventureHudBox {
  return { x: x - width / 2, y: y - height / 2, width, height };
}

function layoutBoxes(layout: AdventureHudLayout): AdventureHudBox[] {
  const boxes: AdventureHudBox[] = [
    centerBox(
      layout.attack.x,
      layout.attack.y,
      layout.attack.radius * 2,
      layout.attack.radius * 2,
    ),
    centerBox(
      layout.auto.x,
      layout.auto.y,
      layout.auto.width,
      layout.auto.height,
    ),
    centerBox(
      layout.flee.x,
      layout.flee.y,
      layout.flee.width,
      layout.flee.height,
    ),
    centerBox(
      layout.potion.x,
      layout.potion.y,
      layout.potion.width,
      layout.potion.height,
    ),
    centerBox(
      layout.bomb.x,
      layout.bomb.y,
      layout.bomb.width,
      layout.bomb.height,
    ),
  ];
  for (const active of layout.actives) {
    boxes.push(centerBox(active.x, active.y, active.width, active.height));
  }
  for (const center of layout.spell.centers) {
    boxes.push(
      centerBox(center.x, center.y, layout.spell.size, layout.spell.size),
    );
  }
  return boxes;
}

function overlaps(a: AdventureHudBox, b: AdventureHudBox): boolean {
  return (
    a.x < b.x + b.width - EPS &&
    a.x + a.width > b.x + EPS &&
    a.y < b.y + b.height - EPS &&
    a.y + a.height > b.y + EPS
  );
}

function expectInsideSafe(
  boxes: readonly AdventureHudBox[],
  width: number,
  height: number,
  safe: SafeInsets,
): void {
  for (const box of boxes) {
    expect(box.x).toBeGreaterThanOrEqual(safe.left - EPS);
    expect(box.y).toBeGreaterThanOrEqual(safe.top - EPS);
    expect(box.x + box.width).toBeLessThanOrEqual(width - safe.right + EPS);
    expect(box.y + box.height).toBeLessThanOrEqual(height - safe.bottom + EPS);
  }
}

function expectNoOverlaps(boxes: readonly AdventureHudBox[]): void {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      expect(
        overlaps(boxes[i]!, boxes[j]!),
        `boxes ${i} and ${j} overlap`,
      ).toBe(false);
    }
  }
}

describe("adventureHudLayout", () => {
  it("preserves full-size controls on the 540x1200 design canvas", () => {
    const layout = adventureHudLayout(scene(540, 1200), ZERO, 0);
    expect(layout.scale).toBe(1);
    expect(layout.spell.centers).toHaveLength(8);
    expect(layout.actives).toEqual([]);
    expect(layout.attack.radius).toBeGreaterThan(0);
    expect(layout.auto.width).toBeGreaterThan(0);
    expect(layout.flee.height).toBeGreaterThan(0);
    expect(layout.auto.y).toBeGreaterThan(layout.flee.y);
    expectNoOverlaps(layoutBoxes(layout));
  });

  it("fits every control inside the safe screen across phone/tablet sizes and insets", () => {
    const cases: Array<{
      width: number;
      height: number;
      safe: SafeInsets;
      actives: number;
    }> = [
      {
        width: 360,
        height: 640,
        safe: { top: 24, right: 0, bottom: 16, left: 0 },
        actives: 0,
      },
      {
        width: 360,
        height: 640,
        safe: { top: 44, right: 16, bottom: 34, left: 16 },
        actives: 4,
      },
      {
        width: 375,
        height: 812,
        safe: { top: 44, right: 0, bottom: 34, left: 0 },
        actives: 2,
      },
      {
        width: 390,
        height: 844,
        safe: { top: 47, right: 12, bottom: 34, left: 12 },
        actives: 2,
      },
      {
        width: 540,
        height: 1200,
        safe: ZERO,
        actives: 2,
      },
      {
        width: 540,
        height: 1200,
        safe: { top: 24, right: 20, bottom: 20, left: 20 },
        actives: 4,
      },
      {
        width: 768,
        height: 1024,
        safe: { top: 24, right: 16, bottom: 20, left: 16 },
        actives: 2,
      },
    ];
    for (const c of cases) {
      const layout = adventureHudLayout(
        scene(c.width, c.height),
        c.safe,
        c.actives,
      );
      const boxes = layoutBoxes(layout);
      expectInsideSafe(boxes, c.width, c.height, c.safe);
      expectNoOverlaps(boxes);
      expect(layout.actives).toHaveLength(c.actives);
      expect(layout.spell.centers).toHaveLength(8);
    }
  });

  it("shrinks controls when the height cannot hold the action row", () => {
    const layout = adventureHudLayout(scene(540, 420), ZERO, 1);
    expect(layout.scale).toBeLessThan(1);
    const boxes = layoutBoxes(layout);
    expectInsideSafe(boxes, 540, 420, ZERO);
    expectNoOverlaps(boxes);
    expect(layout.actives).toHaveLength(1);
  });

  it("wraps extra active abilities upward without overlap", () => {
    const layout = adventureHudLayout(scene(360, 640), ZERO, 4);
    expect(layout.actives).toHaveLength(4);
    expect(layout.actives[3]!.y).toBeLessThan(layout.actives[0]!.y);
    expectNoOverlaps(layoutBoxes(layout));
  });

  it.each([
    { width: 540, height: 1200, safe: ZERO },
    { width: 540, height: 900, safe: ZERO },
    { width: 320, height: 568, safe: ZERO },
    { width: 360, height: 640, safe: ZERO },
    {
      width: 320,
      height: 568,
      safe: { top: 20, right: 12, bottom: 20, left: 12 },
    },
    { width: 540, height: 420, safe: ZERO },
  ])(
    "places Flee furthest from Attack without overlapping controls at $width x $height",
    ({ width, height, safe }) => {
      // Fixed measurement of the 28px pixel-font Auto label at design size,
      // including its stroke.
      const labelWidth = 70;
      // Height of the crest drawn above the enabled Auto button.
      const crestHeight = 10;
      for (const actives of [0, 1, 2, 3, 4, 6]) {
        const layout = adventureHudLayout(scene(width, height), safe, actives);
        const auto = centerBox(
          layout.auto.x,
          layout.auto.y,
          layout.auto.width,
          layout.auto.height,
        );
        const flee = centerBox(
          layout.flee.x,
          layout.flee.y,
          layout.flee.width,
          layout.flee.height,
        );
        expect(overlaps(auto, flee)).toBe(false);

        const enabledAuto = centerBox(
          layout.auto.x,
          layout.auto.y - (crestHeight * layout.scale) / 2,
          layout.auto.width,
          layout.auto.height + crestHeight * layout.scale,
        );
        expect(overlaps(enabledAuto, flee)).toBe(false);

        const label = centerBox(
          layout.auto.x,
          layout.auto.y,
          labelWidth * layout.scale,
          20 * layout.scale,
        );
        expect(label.x).toBeGreaterThanOrEqual(auto.x + 2 * layout.scale);
        expect(label.x + label.width).toBeLessThanOrEqual(
          auto.x + auto.width - 2 * layout.scale,
        );
        expect(overlaps(label, flee)).toBe(false);

        const distance = (box: AdventureHudBox) =>
          Math.hypot(box.x - layout.attack.x, box.y - layout.attack.y);
        expect(distance(layout.flee)).toBeGreaterThan(distance(layout.auto));
        expect(layout.flee.y).toBeLessThan(layout.auto.y);
        expect(layout.auto.y).toBeLessThan(layout.attack.y);

        const boxes = layoutBoxes(layout);
        expectNoOverlaps(boxes);
        expectInsideSafe([enabledAuto, flee, ...boxes], width, height, safe);
      }
    },
  );
  it.each([
    { width: 540, height: 1200, safe: ZERO },
    { width: 540, height: 900, safe: ZERO },
    { width: 360, height: 640, safe: ZERO },
    { width: 320, height: 568, safe: ZERO },
    {
      width: 540,
      height: 1200,
      safe: { top: 24, right: 20, bottom: 20, left: 20 },
    },
    {
      width: 320,
      height: 568,
      safe: { top: 20, right: 12, bottom: 20, left: 12 },
    },
  ])(
    "keeps Attack, Auto and Flee inside the bordered HUD panel at $width x $height",
    ({ width, height, safe }) => {
      // Fixed visible thickness of the HUD panel border and Auto crest.
      const border = 5;
      const crest = 10;
      for (const actives of [0, 2, 4]) {
        const layout = adventureHudLayout(scene(width, height), safe, actives);
        const panel = centerBox(
          layout.panel.x,
          layout.panel.y,
          layout.panel.width,
          layout.panel.height,
        );
        const inset = border * layout.scale;
        const controls = [
          centerBox(
            layout.attack.x,
            layout.attack.y,
            layout.attack.radius * 2,
            layout.attack.radius * 2,
          ),
          centerBox(
            layout.auto.x,
            layout.auto.y - (crest * layout.scale) / 2,
            layout.auto.width,
            layout.auto.height + crest * layout.scale,
          ),
          centerBox(
            layout.flee.x,
            layout.flee.y,
            layout.flee.width,
            layout.flee.height,
          ),
        ];
        for (const control of controls) {
          expect(control.x).toBeGreaterThanOrEqual(panel.x + inset - EPS);
          expect(control.y).toBeGreaterThanOrEqual(panel.y + inset - EPS);
          expect(control.x + control.width).toBeLessThanOrEqual(
            panel.x + panel.width - inset + EPS,
          );
          expect(control.y + control.height).toBeLessThanOrEqual(
            panel.y + panel.height - inset + EPS,
          );
        }
        for (const control of [layout.potion, layout.bomb, ...layout.actives]) {
          expect(control.y + control.height / 2).toBeLessThanOrEqual(
            panel.y + EPS,
          );
        }
        expect(layout.auto.x).toBe(layout.attack.x);
        expect(layout.flee.x).toBe(layout.attack.x);
        expect(layout.auto.width).toBe(layout.attack.radius * 2);
        expect(layout.flee.width).toBe(layout.attack.radius * 2);
        expect(layout.auto.height).toBe(layout.flee.height);
      }
    },
  );
});
