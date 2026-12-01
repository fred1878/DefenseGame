import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  frames: true,
  taps: {} as Record<string, () => void>,
  dims: {} as Record<string, boolean | undefined>,
  toggle: vi.fn(),
}));

vi.mock("../../ui/layout/fullscreen", () => ({
  fullscreenAvailable: () => false,
  toggleFullscreen: state.toggle,
}));
vi.mock("../../ui/layout/uiFrame", () => ({
  addUiFrame: vi.fn(() => (state.frames ? chain() : null)),
}));
vi.mock("./townMenuButtons", () => ({
  createTownIconButton: vi.fn(
    (_s: unknown, o: { icon: string; onTap: () => void; dim?: boolean }) => {
      state.taps[o.icon] = o.onTap;
      state.dims[o.icon] = o.dim;
      return { container: chain(), setLabel: vi.fn() };
    },
  ),
  createTownMenuButton: vi.fn(
    (_s: unknown, o: { icon: string; onTap: () => void }) => {
      state.taps[o.icon] = o.onTap;
      return { container: chain(), setLabel: vi.fn() };
    },
  ),
}));
/** Chainable stub: any method returns the stub; `text` / `width` are tracked. */
function chain(init: Record<string, unknown> = {}): Record<string, unknown> {
  const target: Record<string, unknown> = { width: 20, x: 0, ...init };
  const proxy: Record<string, unknown> = new Proxy(target, {
    get(t, key: string) {
      if (key in t) return t[key];
      if (key === "setText")
        return (v: string) => {
          t.text = v;
          t.width = v.length * 10;
          return proxy;
        };
      if (key === "setX")
        return (v: number) => {
          t.x = v;
          return proxy;
        };
      if (key === "then") return undefined;
      return () => proxy;
    },
  });
  return proxy;
}

import {
  createTownHeader,
  createTownHeaderButtons,
  formatTownStatus,
} from "./TownHeader";
import { TOWN_NIGHT_COUNTER } from "../../ui/hud/townHudLayout";

function fakeScene() {
  const texts: Record<string, unknown>[] = [];
  const circles: unknown[] = [];
  const rects: unknown[] = [];
  const scene = {
    registry: { get: () => undefined },
    textures: { exists: () => true },
    cameras: { main: chain() },
    scale: {},
    add: {
      nineslice: () => chain(),
      image: () => chain(),
      graphics: () => chain(),
      container: () => chain(),
      circle: (x: number, y: number, radius: number) => {
        const c = chain({ x, y, radius });
        circles.push(c);
        return c;
      },
      rectangle: () => {
        const r = chain();
        rects.push(r);
        return r;
      },
      text: (x: number, y: number, text: string) => {
        const t = chain({ x, y, text, width: text.length * 10 });
        texts.push(t);
        return t;
      },
    },
  };
  return { scene: scene as unknown as Phaser.Scene, texts, circles, rects };
}

const growth = {
  townLevel: 2,
  stage: 0,
  nextStageTownLevel: 3,
  progress: 0.5,
} as never;

describe("TownHeader", () => {
  beforeEach(() => {
    state.frames = true;
    state.taps = {};
    state.toggle.mockReset();
  });

  it("draws the night as a round counter centred in the bar", () => {
    const { scene, texts, circles } = fakeScene();
    const hud = createTownHeader(scene);
    const save = { night: 7, gold: 120 } as never;
    hud.update(save, growth);
    // Two arcs on the box centre: the badge and its inner hairline ring.
    expect(circles).toHaveLength(2);
    const [badge, ring] = circles as Record<string, unknown>[];
    expect(badge?.x).toBe(TOWN_NIGHT_COUNTER.centerX);
    expect(badge?.y).toBe(TOWN_NIGHT_COUNTER.centerY);
    expect(badge?.radius).toBe(TOWN_NIGHT_COUNTER.radius);
    expect(ring?.radius).toBe(TOWN_NIGHT_COUNTER.innerRadius);
    const num = texts.find((t) => t.text === "7") as Record<string, unknown>;
    expect(num).toBeDefined();
    expect(num?.x).toBe(TOWN_NIGHT_COUNTER.centerX);
    expect(num?.y).toBe(TOWN_NIGHT_COUNTER.centerY);
    // No icon and no label: the number is the whole counter.
    expect(texts.some((t) => t.text === "NIGHT")).toBe(false);
    const gold = texts.find((t) => t.text === "120") as Record<string, unknown>;
    hud.update(
      { night: 12, gold: 5 } as never,
      { ...(growth as object), progress: 1 } as never,
    );
    expect(num?.text).toBe("12");
    expect(gold?.text).toBe("5");
    expect(
      texts.some((t) => String(t.text).includes("Grows at Town Lv 3")),
    ).toBe(true);
    hud.update(
      { night: 12, gold: 5 } as never,
      { ...(growth as object), nextStageTownLevel: null } as never,
    );
    expect(texts.some((t) => String(t.text).includes("Max stage"))).toBe(true);
  });

  it("drops the Town — Day title line", () => {
    const { scene, texts } = fakeScene();
    createTownHeader(scene);
    expect(texts.some((t) => t.text === "Town — Day")).toBe(false);
  });

  it("buttons wire their handlers; fullscreen dims without the API", () => {
    const { scene, texts } = fakeScene();
    const onDebug = vi.fn();
    const onGear = vi.fn();
    const onTalents = vi.fn();
    const b = createTownHeaderButtons(scene, {
      onDebug,
      onGear,
      onTalents,
      vigils: 2,
    });
    // Two unspent vigils badge the Talents button.
    expect(texts.some((t) => t.text === "2")).toBe(true);
    b.setTalentVigils(0);
    expect(texts.some((t) => t.text === "2")).toBe(false);
    expect(b).not.toHaveProperty("updateButton");
    state.taps["dg-debug"]?.();
    state.taps["dg-gear"]?.();
    state.taps["dg-talents"]?.();
    state.taps["dg-fullscreen"]?.();
    expect(onDebug).toHaveBeenCalledOnce();
    expect(onGear).toHaveBeenCalledOnce();
    expect(onTalents).toHaveBeenCalledOnce();
    expect(state.toggle).toHaveBeenCalledOnce();
    expect(state.dims["dg-fullscreen"]).toBe(true);
  });

  it("formatTownStatus keeps wall and build lines only", () => {
    const store = {
      buildings: { wall: { maxLevel: 3, costByLevel: [50, 100, 200] } },
    } as never;
    const save = {
      night: 4,
      gold: 99,
      buildings: { wall: 1 },
      townWallHp: 80,
      townWallHpMax: 120,
    } as never;
    const text = formatTownStatus(save, store);
    expect(text).toContain("Wall L1 (HP 80/120) — next 100g");
    expect(text).not.toMatch(/Night|Gold/);
    expect(text.split("\n")).toHaveLength(2);
  });
});
