import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  frames: true,
  taps: {} as Record<string, () => void>,
  dims: {} as Record<string, boolean | undefined>,
  toggle: vi.fn(),
  fontReady: [] as Array<() => void>,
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
vi.mock("../../ui/layout/uiTextStyle", () => ({
  uiTextStyle: (_s: unknown, style: Record<string, unknown>) => style,
  rerenderTextsWhenFontReady: (
    _font: string,
    _texts: () => readonly unknown[],
    onReady?: () => void,
  ) => {
    if (onReady) state.fontReady.push(onReady);
  },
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

import { GAME } from "../../config";
import {
  createTownHeader,
  createTownHeaderButtons,
  townStatusView,
} from "./TownHeader";
import {
  TOWN_NIGHT_COUNTER,
  townBottomContentLeft,
  townBottomContentRight,
  townNightCounterLeft,
} from "../../ui/hud/townHudLayout";
import { uiPartKey } from "../../content/uiParts";

function fakeScene() {
  const texts: Record<string, unknown>[] = [];
  const images: Record<string, unknown>[] = [];
  const rects: unknown[] = [];
  const scene = {
    registry: { get: () => undefined },
    textures: {
      exists: () => true,
      get: () => ({
        has: () => true,
        add: () => undefined,
        setFilter: () => undefined,
      }),
    },
    cameras: { main: chain() },
    scale: {},
    add: {
      nineslice: () => chain(),
      image: (x: number, y: number, key: string) => {
        const i = chain({ x, y, key });
        images.push(i);
        return i;
      },
      graphics: () => chain(),
      container: () => chain(),
      rectangle: (x: number, y: number, width: number, height: number) => {
        const r = chain({ x, y, width, height });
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
  return { scene: scene as unknown as Phaser.Scene, texts, images, rects };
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
    state.fontReady = [];
  });

  it("puts the NIGHT column left of the moon and re-centres when the font lands", () => {
    const { scene, texts, images } = fakeScene();
    const hud = createTownHeader(scene);
    const save = { night: 7, gold: 120 } as never;
    hud.update(save, growth);
    const label = texts.find((t) => t.text === "NIGHT") as Record<
      string,
      unknown
    >;
    const num = texts.find((t) => t.text === "7") as Record<string, unknown>;
    const moon = images.find((i) => i.key === uiPartKey("ed-moon"));
    expect(label).toBeDefined();
    expect(num).toBeDefined();
    expect(moon).toBeDefined();
    const C = TOWN_NIGHT_COUNTER;
    expect(label.y).toBe(C.labelY);
    expect(num.y).toBe(C.numY);
    // Measured left edge; the number centres under it and the moon follows.
    expect(label.x).toBe(townNightCounterLeft(label.width as number));
    expect(num.x).toBe((label.x as number) + (label.width as number) / 2);
    expect(moon?.x).toBe(
      (label.x as number) +
        (label.width as number) +
        C.gap +
        C.ruleWidth +
        C.gap,
    );
    // A wider label (the pixel face replacing the fallback) re-lays it out.
    label.width = 74;
    for (const ready of state.fontReady) ready();
    expect(label.x).toBe(townNightCounterLeft(74));
    expect(num.x).toBe((label.x as number) + 37);
    expect(moon?.x).toBe(
      (label.x as number) + 74 + C.gap + C.ruleWidth + C.gap,
    );
    const gold = texts.find((t) => t.text === "120") as Record<string, unknown>;
    hud.update(
      { night: 12, gold: 5 } as never,
      { ...(growth as object), progress: 1 } as never,
    );
    expect(num?.text).toBe("12");
    expect(gold?.text).toBe("5");
    expect(texts.some((t) => String(t.text) === "Ruined Camp")).toBe(true);
    expect(texts.some((t) => String(t.text).includes("Grows at Town Lv"))).toBe(
      false,
    );
    hud.update(
      { night: 12, gold: 5 } as never,
      { ...(growth as object), nextStageTownLevel: null } as never,
    );
    expect(texts.some((t) => String(t.text).includes("Max stage"))).toBe(true);
  });

  it("keeps the town level line and growth bar inside the bar's framed panel", () => {
    const { scene, texts, rects } = fakeScene();
    const hud = createTownHeader(scene);
    hud.update({ night: 1, gold: 0 } as never, growth);
    // The level line starts where the Debug cog does, not on the frame ornament.
    const noInset = { top: 0, right: 0, bottom: 0, left: 0 };
    const lv = texts.find((t) => t.text === "Town Lv 2") as Record<
      string,
      unknown
    >;
    expect(lv).toBeDefined();
    expect(lv.x).toBe(townBottomContentLeft(noInset));
    // The growth bar spans that column and ends over the Gear plate's outer
    // edge, so neither end runs on to the frame's side trim.
    const track = rects.find(
      (r) => ((r as Record<string, unknown>).width as number) > 100,
    ) as Record<string, unknown>;
    expect(track.x).toBe(townBottomContentLeft(noInset));
    expect((track.x as number) + (track.width as number)).toBe(
      townBottomContentRight(GAME.width, noInset),
    );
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

  it("townStatusView keeps the wall line, its cost and the build id apart", () => {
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
    const view = townStatusView(save, store);
    expect(view.wall).toBe("Wall L1 (HP 80/120) — next");
    expect(view.cost).toBe("100g");
    expect(`${view.wall} ${view.cost} ${view.build}`).not.toMatch(/Night|Gold/);
  });

  it("paints the wall cost as its own amount after the wall line", () => {
    const { scene, texts } = fakeScene();
    const hud = createTownHeader(scene);
    const store = {
      buildings: { wall: { maxLevel: 3, costByLevel: [50, 100, 200] } },
    } as never;
    const save = {
      night: 1,
      gold: 0,
      buildings: { wall: 1 },
      townWallHp: 80,
      townWallHpMax: 120,
    } as never;
    hud.showStatus(save, store);
    const wall = texts.find(
      (t) => t.text === "Wall L1 (HP 80/120) — next",
    ) as Record<string, unknown>;
    const amount = texts.find((t) => t.text === "100g") as Record<
      string,
      unknown
    >;
    expect(wall).toBeDefined();
    expect(amount).toBeDefined();
    // The amount starts past the wall line: the coin sits in that gap.
    expect(amount.x as number).toBeGreaterThan(
      (wall.x as number) + (wall.width as number),
    );

    // A message takes the block over; the next showStatus brings it back.
    hud.showMessage("Need 100g (have 10g)");
    expect(texts.some((t) => t.text === "Need 100g (have 10g)")).toBe(true);
    hud.showStatus(save, store);
    expect(texts.some((t) => t.text === "100g")).toBe(true);
  });

  it("keeps a max-level wall's line free of a cost", () => {
    const { scene, texts } = fakeScene();
    const hud = createTownHeader(scene);
    const store = {
      buildings: { wall: { maxLevel: 2, costByLevel: [50, 100] } },
    } as never;
    hud.showStatus(
      {
        night: 1,
        gold: 0,
        buildings: { wall: 2 },
        townWallHp: 80,
        townWallHpMax: 120,
      } as never,
      store,
    );
    expect(texts.some((t) => t.text === "Wall L2 (HP 80/120)")).toBe(true);
    expect(texts.some((t) => String(t.text).endsWith("g"))).toBe(false);
  });

  it("shrinks a big purse number so it cannot run under the coin", () => {
    const { scene, texts } = fakeScene();
    const hud = createTownHeader(scene);
    hud.update({ night: 1, gold: 123456789 } as never, growth);
    const trimmed = texts.find((t) => String(t.text).endsWith("…"));
    expect(trimmed).toBeDefined();
    expect(trimmed?.width as number).toBeLessThanOrEqual(64);
    // Spending the gold lets the number grow back to its full size.
    hud.update({ night: 1, gold: 5 } as never, growth);
    expect(texts.some((t) => t.text === "5")).toBe(true);
  });
});
