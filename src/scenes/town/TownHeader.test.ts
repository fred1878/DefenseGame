import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  native: true,
  frames: true,
  taps: {} as Record<string, () => void>,
  dims: {} as Record<string, boolean | undefined>,
  run: vi.fn(),
  toggle: vi.fn(),
}));

vi.mock("../../appUpdate/isNativeApp", () => ({
  isNativeApp: () => state.native,
}));
vi.mock("../../appUpdate/runCheckForUpdate", () => ({
  runCheckForUpdate: state.run,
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

function fakeScene() {
  const texts: Record<string, unknown>[] = [];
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
  return { scene: scene as unknown as Phaser.Scene, texts, rects };
}

const growth = {
  townLevel: 2,
  stage: 0,
  nextStageTownLevel: 3,
  progress: 0.5,
} as never;

describe("TownHeader", () => {
  beforeEach(() => {
    state.native = true;
    state.frames = true;
    state.taps = {};
    state.run.mockReset();
    state.toggle.mockReset();
  });

  it("night plate centres 'Night' + number and only redraws on change", () => {
    const { scene, texts } = fakeScene();
    const hud = createTownHeader(scene);
    const save = { night: 7, gold: 120 } as never;
    hud.update(save, growth);
    const num = texts.find((t) => t.text === "7");
    const label = texts.find((t) => t.text === "Night");
    expect(num).toBeDefined();
    // Plate x 34, width 136: label + 10 px gap + number centred on x 102.
    const total = 50 + 10 + 10;
    expect(label?.x).toBe(Math.round(34 + (136 - total) / 2));
    // Body centre under the 15 px crest / 6 px rim, then 4 px lower in the box.
    expect(label?.y).toBe(70 + 15 + (46 - 21) / 2 + 4);
    expect(num?.y).toBe(label?.y);
    const gold = texts.find((t) => t.text === "120");
    expect(gold).toBeDefined();
    // Same values: nothing re-set (the number keeps its x).
    (num as Record<string, unknown>).x = -1;
    hud.update(save, growth);
    expect(num?.x).toBe(-1);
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

  it("night plate falls back to a vector box on the Canvas renderer", () => {
    state.frames = false;
    const { scene, rects } = fakeScene();
    createTownHeader(scene);
    // Growth bar track + the night plate fallback.
    expect(rects.length).toBe(2);
  });

  it("buttons wire their handlers; fullscreen dims without the API; native update runs once at a time", async () => {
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
    expect(b.updateButton).toBeDefined();
    state.taps["dg-debug"]?.();
    state.taps["dg-gear"]?.();
    state.taps["dg-talents"]?.();
    state.taps["dg-fullscreen"]?.();
    expect(onDebug).toHaveBeenCalledOnce();
    expect(onGear).toHaveBeenCalledOnce();
    expect(onTalents).toHaveBeenCalledOnce();
    expect(state.toggle).toHaveBeenCalledOnce();
    expect(state.dims["dg-fullscreen"]).toBe(true);

    const status = texts.at(-1) as Record<string, unknown>;
    let finish: () => void = () => {};
    state.run.mockImplementation(
      (onStatus: (s: { kind: string }) => void) =>
        new Promise<void>((resolve) => {
          onStatus({ kind: "checking" });
          finish = resolve;
        }),
    );
    state.taps["dg-update"]?.();
    await vi.waitFor(() => expect(state.run).toHaveBeenCalledOnce());
    state.taps["dg-update"]?.(); // in flight: ignored
    expect(state.run).toHaveBeenCalledOnce();
    expect(status.text).toBe("Checking for updates…");
    finish();
    await new Promise((r) => setTimeout(r, 0));

    state.run.mockRejectedValueOnce(new Error("offline"));
    state.taps["dg-update"]?.();
    await vi.waitFor(() => expect(status.text).toContain("offline"));
    state.run.mockRejectedValueOnce("boom");
    state.taps["dg-update"]?.();
    await vi.waitFor(() =>
      expect(status.text).toContain("Update check failed"),
    );
  });

  it("web build has no update button", () => {
    state.native = false;
    const { scene } = fakeScene();
    const b = createTownHeaderButtons(scene, {
      onDebug: () => {},
      onGear: () => {},
      onTalents: () => {},
    });
    expect(b.updateButton).toBeUndefined();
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
