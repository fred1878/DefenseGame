import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ frames: true, parts: true }));

type Stub = Record<string, unknown> & { alpha: number; destroyed?: boolean };

/** Chainable game-object stub: every setter returns the stub. */
function stub(extra: Record<string, unknown> = {}): Stub {
  const o: Stub = { alpha: 1, ...extra };
  o.setAlpha = vi.fn((a: number) => {
    o.alpha = a;
    return o;
  });
  o.setDisplaySize = vi.fn(() => o);
  o.setOrigin = vi.fn(() => o);
  o.setDepth = vi.fn(() => o);
  o.destroy = vi.fn(() => {
    o.destroyed = true;
  });
  return o;
}

vi.mock("../../ui/layout/uiFrame", () => ({
  addUiFrame: vi.fn(() => (state.frames ? stub({ frame: true }) : null)),
  hasUiPart: vi.fn(() => state.parts),
}));

vi.mock("../../ui/layout/uiTextStyle", () => ({
  uiTextStyle: (_s: unknown, style: object) => style,
  rerenderTextsWhenFontReady: vi.fn(
    (_font: string, texts: () => readonly unknown[]) => {
      texts();
    },
  ),
}));

vi.mock("../../ui/touch/touchButton", () => ({
  createTouchButton: vi.fn(
    (
      _scene: unknown,
      _x: number,
      _y: number,
      _label: string,
      onPress: () => void,
    ) => {
      const bg = stub({ bg: true });
      const list: unknown[] = [bg];
      const container = {
        list,
        add: vi.fn((o: unknown) => {
          list.push(...(Array.isArray(o) ? o : [o]));
          return container;
        }),
      };
      return { container, setLabel: vi.fn(), onPress };
    },
  ),
}));

import { createTownIconButton, createTownMenuButton } from "./townMenuButtons";

function fakeScene(): Phaser.Scene {
  return {
    add: {
      image: vi.fn(() => stub({ image: true })),
      text: vi.fn((_x: number, _y: number, text: string) => stub({ text })),
    },
  } as unknown as Phaser.Scene;
}

type Built = { container: { list: Stub[] } };

describe("town menu buttons", () => {
  beforeEach(() => {
    state.frames = true;
    state.parts = true;
  });

  it("menu button: frames hide the vector bg and add plate, slot, icon and label", () => {
    const btn = createTownMenuButton(fakeScene(), {
      pos: { x: 100, y: 1172 },
      width: 116,
      label: "Gear",
      icon: "dg-gear",
      onTap: () => {},
    }) as unknown as Built;
    const [bg, ...rest] = btn.container.list;
    expect(bg?.alpha).toBe(0);
    expect(rest.filter((o) => o.frame)).toHaveLength(2);
    expect(rest.some((o) => o.image)).toBe(true);
    expect(rest.some((o) => o.text === "Gear")).toBe(true);
  });

  it("menu button on Canvas: keeps the vector bg (no frames, still icon + label)", () => {
    state.frames = false;
    const btn = createTownMenuButton(fakeScene(), {
      pos: { x: 100, y: 1172 },
      width: 136,
      label: "Talents",
      icon: "dg-talents",
      onTap: () => {},
    }) as unknown as Built;
    const [bg, ...rest] = btn.container.list;
    expect(bg?.alpha).toBe(1);
    expect(rest.some((o) => o.frame)).toBe(false);
    expect(rest.some((o) => o.text === "Talents")).toBe(true);
  });

  it("icon button: iron frame replaces the bg; dim fades debug gently, unavailable icons more", () => {
    const debug = createTownIconButton(fakeScene(), {
      pos: { x: 40, y: 1172 },
      size: 40,
      icon: "dg-debug",
      onTap: () => {},
      dim: true,
    }) as unknown as Built;
    const [bg, frame, icon] = debug.container.list;
    expect(bg?.alpha).toBe(0);
    expect(frame?.alpha).toBeCloseTo(0.78);
    expect(icon?.alpha).toBeCloseTo(0.78);

    const fs = createTownIconButton(fakeScene(), {
      pos: { x: 371, y: 44 },
      size: 32,
      icon: "dg-fullscreen",
      onTap: () => {},
      activateOn: "pointerup",
      dim: true,
    }) as unknown as Built;
    expect(fs.container.list[2]?.alpha).toBeCloseTo(0.4);
  });

  it("icon button without textures: vector bg only, no icon", () => {
    state.frames = false;
    state.parts = false;
    const btn = createTownIconButton(fakeScene(), {
      pos: { x: 333, y: 44 },
      size: 32,
      icon: "dg-update",
      onTap: () => {},
    }) as unknown as Built;
    expect(btn.container.list).toHaveLength(1);
    expect(btn.container.list[0]?.alpha).toBe(1);
  });
});
