import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTownHeader,
  createTownHeaderButtons,
  townStatusView,
} from "./TownHeader";

const state = vi.hoisted(() => ({
  iconFrame: true,
  taps: {} as Record<string, () => void>,
  dims: {} as Record<string, boolean | undefined>,
}));

vi.mock("../../ui/icons/uiIcons", () => ({
  uiIconFrame: () => (state.iconFrame ? { key: "coins", frame: "0" } : null),
}));

vi.mock("../../ui/layout/uiFrame", () => ({
  addUiFrame: () => chain(),
}));

vi.mock("../../ui/layout/fullscreen", () => ({
  fullscreenAvailable: () => false,
  toggleFullscreen: vi.fn(),
}));

vi.mock("../../ui/layout/uiTextStyle", () => ({
  uiTextStyle: (_scene: unknown, style: Record<string, unknown>) => style,
  rerenderTextsWhenFontReady: () => undefined,
}));

vi.mock("./townMenuButtons", () => ({
  createTownIconButton: vi.fn(
    (
      _scene: unknown,
      opts: { icon: string; onTap: () => void; dim?: boolean },
    ) => {
      state.taps[opts.icon] = opts.onTap;
      state.dims[opts.icon] = opts.dim;
      return { container: chain() };
    },
  ),
  createTownMenuButton: vi.fn(
    (_scene: unknown, opts: { icon: string; onTap: () => void }) => {
      state.taps[opts.icon] = opts.onTap;
      return { container: chain() };
    },
  ),
}));

function chain(init: Record<string, unknown> = {}): Record<string, unknown> {
  const target: Record<string, unknown> = { width: 20, x: 0, ...init };
  const proxy: Record<string, unknown> = new Proxy(target, {
    get(t, key: string) {
      if (key in t) return t[key];
      if (key === "setText")
        return (value: string) => {
          t.text = value;
          t.width = value.length * 10;
          return proxy;
        };
      if (key === "setX")
        return (value: number) => {
          t.x = value;
          return proxy;
        };
      if (key === "then") return undefined;
      return () => proxy;
    },
  });
  return proxy;
}

function fakeScene(opts: { textures?: boolean; nineslice?: boolean } = {}) {
  const texts: Record<string, unknown>[] = [];
  const images: Record<string, unknown>[] = [];
  const nineslices: unknown[] = [];
  const scene = {
    textures: { exists: () => opts.textures ?? true },
    cameras: { main: chain() },
    scale: {},
    add: {
      ...(opts.nineslice === false
        ? {}
        : {
            nineslice: (...args: unknown[]) => {
              nineslices.push(args);
              return chain();
            },
          }),
      image: (x: number, y: number, key: string) => {
        const image = chain({ x, y, key });
        images.push(image);
        return image;
      },
      graphics: () => chain(),
      container: () => chain(),
      rectangle: () => chain(),
      text: (x: number, y: number, text: string) => {
        const label = chain({ x, y, text, width: text.length * 10 });
        texts.push(label);
        return label;
      },
    },
  };
  return { scene: scene as unknown as Phaser.Scene, texts, images, nineslices };
}

describe("G2 TownHeader branches", () => {
  beforeEach(() => {
    state.iconFrame = true;
    state.taps = {};
    state.dims = {};
  });

  it("skips a HUD bar when its texture is missing", () => {
    const { scene, nineslices } = fakeScene({ textures: false });
    createTownHeader(scene);
    expect(nineslices).toHaveLength(0);
  });

  it("skips a HUD bar when nineslice is unavailable", () => {
    const { scene, nineslices } = fakeScene({ nineslice: false });
    createTownHeader(scene);
    expect(nineslices).toHaveLength(0);
  });

  it("draws the cost and purse coins when the icon frame exists", () => {
    const { scene, images } = fakeScene();
    createTownHeader(scene);
    expect(images.filter((image) => image.key === "coins")).toHaveLength(2);
  });

  it("skips both coin images when the icon frame is missing", () => {
    state.iconFrame = false;
    const { scene, images } = fakeScene();
    createTownHeader(scene);
    expect(images.filter((image) => image.key === "coins")).toHaveLength(0);
  });

  it("hides the talent badge for a non-finite count", () => {
    const { scene, texts } = fakeScene();
    createTownHeaderButtons(scene, {
      onDebug: vi.fn(),
      onGear: vi.fn(),
      onTalents: vi.fn(),
      vigils: Number.NaN,
    });
    expect(texts.some((text) => text.text === "9+")).toBe(false);
  });

  it("defaults a missing vigil count to zero", () => {
    const { scene, texts } = fakeScene();
    createTownHeaderButtons(scene, {
      onDebug: vi.fn(),
      onGear: vi.fn(),
      onTalents: vi.fn(),
    });
    expect(texts.some((text) => text.text === "0")).toBe(false);
  });

  it("reads a missing wall level as zero", () => {
    const save = {
      night: 1,
      gold: 0,
      buildings: {},
      townWallHp: 80,
      townWallHpMax: 120,
    } as never;
    expect(townStatusView(save, {} as never).wall).toBe("Wall L0 (HP 80/120)");
  });
});
