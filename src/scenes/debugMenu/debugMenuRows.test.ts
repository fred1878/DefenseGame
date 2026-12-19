import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  footerButton,
  fullscreenRow,
  toggleRow,
  type DebugMenuRowCtx,
} from "./debugMenuRows";
import { W_TOGGLE } from "./debugMenuTheme";

/**
 * A bare scene and context: no `textures`, `add.nineslice` or `game`, so the
 * rows take their vector fallbacks, which only an early boot without the UI
 * art reaches. Labels and taps are recorded so a test can read them back.
 */
type Label = {
  text: string;
  color: string;
  setOrigin(x: number, y: number): Label;
  setText(text: string): Label;
  setColor(color: string): Label;
};

type Rect = {
  handlers: Record<string, () => void>;
  on(event: string, fn: () => void): Rect;
  setScrollFactor(): Rect;
  setDepth(): Rect;
  setInteractive(): Rect;
  setOrigin(): Rect;
  setStrokeStyle(): Rect;
};

function makeLabel(text: string, color: string): Label {
  const label: Label = {
    text,
    color,
    setOrigin: () => label,
    setText: (next) => {
      label.text = next;
      return label;
    },
    setColor: (next) => {
      label.color = next;
      return label;
    },
  };
  return label;
}

function harness(width = 900) {
  const fills: number[] = [];
  const circles: number[] = [];
  const labels: Label[] = [];
  const taps: Array<() => void> = [];
  const rects: Rect[] = [];
  const scale = {
    width,
    isFullscreen: false,
    fullscreen: { available: true },
    startFullscreen() {
      scale.isFullscreen = true;
    },
    stopFullscreen() {
      scale.isFullscreen = false;
    },
  };
  const graphics = {
    clear: () => graphics,
    fillStyle: (color: number) => {
      fills.push(color);
      return graphics;
    },
    fillRoundedRect: () => graphics,
    fillCircle: (x: number) => {
      circles.push(x);
      return graphics;
    },
    setScrollFactor: () => graphics,
    setDepth: () => graphics,
  };
  const scene = {
    scale,
    add: {
      graphics: () => graphics,
      image: () => ({
        setTexture: () => undefined,
        setDisplaySize: () => undefined,
        setScrollFactor: () => undefined,
        setDepth: () => undefined,
      }),
      rectangle: () => {
        const rect: Rect = {
          handlers: {},
          on(event, fn) {
            rect.handlers[event] = fn;
            return rect;
          },
          setScrollFactor: () => rect,
          setDepth: () => rect,
          setInteractive: () => rect,
          setOrigin: () => rect,
          setStrokeStyle: () => rect,
        };
        rects.push(rect);
        return rect;
      },
    },
  } as unknown as Phaser.Scene;
  const registry = {
    get: () => undefined,
  } as unknown as Phaser.Data.DataManager;
  const ctx: DebugMenuRowCtx = {
    scene,
    registry,
    rowH: 40,
    captureRow: (_y, build) => build(),
    label: (_x, _y, str, _size, color) => {
      const label = makeLabel(str, color);
      labels.push(label);
      return label as unknown as Phaser.GameObjects.Text;
    },
    zone: (_x, _y, _w, _h, onTap) => {
      taps.push(onTap);
    },
    infoButton: () => undefined,
  };
  return { ctx, scale, fills, circles, labels, taps, rects };
}

describe("debugMenuRows without the UI art", () => {
  it("draws the vector switch and flips it on with a tap", () => {
    const { ctx, fills, circles, labels, taps } = harness();
    let on = false;
    toggleRow(
      ctx,
      "test-toggle",
      100,
      "Hints",
      () => on,
      (next) => {
        on = next;
      },
    );
    // Off first, then the switch art again in gold once the row is tapped.
    expect(labels.map((l) => l.text)).toEqual(["Hints", "OFF"]);
    // The pill and its knob, both in their off colours.
    expect(fills).toEqual([0x2a2b26, 0x6b625a]);
    expect(circles).toHaveLength(1);
    const cx = 900 - 30 - W_TOGGLE / 2; // right edge minus half the switch width
    expect(circles[0]).toBeCloseTo(cx - 18);

    taps[0]!();
    expect(on).toBe(true);
    expect(labels[1]).toMatchObject({ text: "ON" });
    expect(fills).toHaveLength(4);
    expect(fills[2]).toBe(0x6b5a1e);
    expect(circles[1]).toBeCloseTo(cx + 18);
  });

  it("the fullscreen button reads Enter, then Exit after a press", () => {
    const { ctx, labels, rects } = harness();
    fullscreenRow(ctx, "fullscreen", 160);
    expect(labels[1]!.text).toBe("Enter");
    rects[0]!.handlers.pointerup!();
    expect(labels[1]!.text).toBe("Exit");
  });

  it("a footer button without the art draws a flat rectangle and taps", () => {
    const { ctx, labels, rects } = harness();
    let tapped = 0;
    footerButton(ctx, 40, 500, 120, "Close", "btnRed", () => {
      tapped += 1;
    });
    expect(labels[0]!.text).toBe("Close");
    expect(rects).toHaveLength(2);
    rects[1]!.handlers.pointerup!();
    expect(tapped).toBe(1);
  });
});
