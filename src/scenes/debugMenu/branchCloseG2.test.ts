import { beforeEach, describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { setShowFpsCounter } from "../../debug/DebugState";
import { DebugMenuFpsStrip } from "./debugMenuFpsStrip";
import {
  actionButtonRow,
  footerButton,
  type DebugMenuRowCtx,
} from "./debugMenuRows";
import { buildDebugTooltip } from "./debugMenuTooltip";

function frameStub() {
  const calls: string[] = [];
  const frame = {
    calls,
    setScrollFactor: () => {
      calls.push("scroll");
      return frame;
    },
    setDepth: () => {
      calls.push("depth");
      return frame;
    },
  };
  return frame;
}

vi.mock("../../ui/layout/uiFrame", () => ({
  addUiFrame: vi.fn(() => frameStub()),
  hasUiPart: () => false,
}));

function textStub(width = 0, height = 0) {
  const text = {
    width,
    height,
    setDepth: () => text,
    setOrigin: () => text,
    setWordWrapWidth: () => text,
  };
  return text as unknown as Phaser.GameObjects.Text;
}

function tooltipScene() {
  const rects: Array<{ handlers: Record<string, () => void> }> = [];
  const scene = {
    scale: { width: 540 },
    add: {
      rectangle: () => {
        const rect = {
          handlers: {} as Record<string, () => void>,
          setOrigin: () => rect,
          setScrollFactor: () => rect,
          setDepth: () => rect,
          setInteractive: () => rect,
          on: (event: string, fn: () => void) => {
            rect.handlers[event] = fn;
            return rect;
          },
        };
        rects.push(rect);
        return rect;
      },
    },
  } as unknown as Phaser.Scene;
  const labels: Phaser.GameObjects.Text[] = [];
  const ctx = {
    scene,
    label: () => {
      const label = textStub();
      labels.push(label);
      return label;
    },
  };
  return { ctx, rects, labels };
}

function rowHarness() {
  const labels: string[] = [];
  const taps: Array<() => void> = [];
  const info: string[] = [];
  const rects: Array<{ handlers: Record<string, () => void> }> = [];
  const scene = {
    scale: { width: 900 },
    add: {
      graphics: () => ({
        clear: () => undefined,
        fillStyle: () => undefined,
        fillRoundedRect: () => undefined,
        fillCircle: () => undefined,
        setScrollFactor: () => undefined,
        setDepth: () => undefined,
      }),
      rectangle: () => {
        const rect = {
          handlers: {} as Record<string, () => void>,
          setScrollFactor: () => rect,
          setDepth: () => rect,
          setInteractive: () => rect,
          on: (event: string, fn: () => void) => {
            rect.handlers[event] = fn;
            return rect;
          },
        };
        rects.push(rect);
        return rect;
      },
    },
  } as unknown as Phaser.Scene;
  const ctx: DebugMenuRowCtx = {
    scene,
    registry: { get: () => undefined } as unknown as Phaser.Data.DataManager,
    rowH: 40,
    captureRow: (_y, build) => build(),
    label: (_x, _y, str) => {
      labels.push(str);
      return textStub();
    },
    zone: (_x, _y, _w, _h, onTap) => {
      taps.push(onTap);
    },
    infoButton: (id) => {
      info.push(id);
    },
  };
  return { ctx, labels, taps, info, rects };
}

describe("G2 debug menu branches", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null for a row without tooltip copy", () => {
    const { ctx } = tooltipScene();
    expect(
      buildDebugTooltip(ctx, "__missing__", 10, () => undefined),
    ).toBeNull();
  });

  it("uses fallback text sizes and adds the ornate frame", () => {
    const { ctx, rects } = tooltipScene();
    const built = buildDebugTooltip(ctx, "filter", 10, () => undefined);

    expect(built).not.toBeNull();
    expect(built!.parts.length).toBeGreaterThan(8);
    expect(rects).toHaveLength(2);
    expect(built!.height).toBeGreaterThan(0);
  });

  it("places action buttons with and without an info button", () => {
    const { ctx, info } = rowHarness();
    actionButtonRow(ctx, "sfx", 100, "Sound", "Apply", () => undefined);
    actionButtonRow(ctx, "__missing__", 150, "Other", "Apply", () => undefined);

    expect(info).toEqual(["sfx"]);
  });

  it("uses the framed footer art when it exists", () => {
    const { ctx, rects } = rowHarness();
    footerButton(ctx, 20, 500, 120, "Close", "btnDark", () => undefined);

    expect(rects).toHaveLength(1);
  });

  it("does nothing before the FPS strip is created", () => {
    const strip = new DebugMenuFpsStrip();
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    expect(() => strip.tick(registry, 16, 60)).not.toThrow();
  });

  it("shows and hides the FPS strip with the overlay flag", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const strip = new DebugMenuFpsStrip();
    strip.create(asScene(scene), 10);
    const text = scene.made("text")[0]!;

    setShowFpsCounter(registry, false);
    strip.tick(registry, 16, 60);
    expect(text.last("setVisible")).toEqual([false]);

    setShowFpsCounter(registry, true);
    strip.tick(registry, 16, 60);
    expect(text.last("setVisible")).toEqual([true]);
  });
});
