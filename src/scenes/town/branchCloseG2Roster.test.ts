import { beforeEach, describe, expect, it, vi } from "vitest";
import { TownRosterSetupScene } from "./TownRosterSetupScene";

const state = vi.hoisted(() => ({
  published: 0,
  pump: vi.fn(),
  sleep: vi.fn(),
  close: vi.fn(),
  showTouch: false,
  draw: null as null | {
    pointerUiBlocked?: (pointer: unknown) => boolean;
  },
}));

vi.mock("phaser", () => ({
  default: {
    Scene: class {},
  },
}));

vi.mock("../../input/inputTuning", () => ({
  configureSceneInput: () => undefined,
}));

vi.mock("../../debug/TouchInputDebugDraw", () => ({
  TouchInputDebugDraw: class {
    uiGraphics() {
      return {};
    }
    worldGraphics() {
      return {};
    }
    clear() {}
    draw(opts: { pointerUiBlocked?: (pointer: unknown) => boolean }) {
      state.draw = opts;
    }
    destroy() {}
  },
}));

vi.mock("../../debug/FpsDebugOverlay", () => ({
  FpsDebugOverlay: class {
    tick() {}
    destroy() {}
  },
}));

vi.mock("../../debug/collectInteractiveScreenRects", () => ({
  collectInteractiveScreenRects: () => [],
}));

vi.mock("../../debug/DebugState", () => ({
  showTouchInput: () => state.showTouch,
}));

vi.mock("../../e2e/e2eMode", () => ({
  isE2EEnabled: () => true,
}));

vi.mock("../../e2e/e2eGlobal", () => ({
  publishE2E: () => {
    state.published += 1;
  },
}));

vi.mock("../../core/registryKeys", () => ({
  getDataStore: () => ({}),
}));

vi.mock("../../input/pointerOverInteractive", () => ({
  isPointerOverInteractive: () => false,
}));

vi.mock("./townSetupSceneLifecycle", () => ({
  closeTownSetupScene: (...args: unknown[]) => state.close(...args),
  pumpPausedTownPrefetch: (...args: unknown[]) => state.pump(...args),
  sleepTownSetupScene: (...args: unknown[]) => state.sleep(...args),
}));

type Panel = {
  destroyed: boolean;
  reopened: number;
  close(): void;
  destroy(): void;
  reopen(): void;
};

function panel(): Panel {
  return {
    destroyed: false,
    reopened: 0,
    close: vi.fn(),
    destroy() {
      this.destroyed = true;
    },
    reopen() {
      this.reopened += 1;
    },
  };
}

class Events {
  private readonly handlers = new Map<
    string,
    Array<(...args: unknown[]) => void>
  >();

  on(event: string, fn: (...args: unknown[]) => void): void {
    const list = this.handlers.get(event) ?? [];
    list.push(fn);
    this.handlers.set(event, list);
  }

  emit(event: string, ...args: unknown[]): void {
    for (const fn of this.handlers.get(event) ?? []) fn(...args);
  }
}

class TestRoster extends TownRosterSetupScene<Panel, { tag: string }> {
  openCalls = 0;

  protected openSetup(): void {
    this.openCalls += 1;
  }

  setPanel(value: Panel | null): void {
    this.panel = value;
  }

  getPanel(): Panel | null {
    return this.panel;
  }
}

function makeScene(town: unknown) {
  const events = new Events();
  const roster = new TestRoster();
  Object.assign(roster, {
    scene: {
      key: "TestRoster",
      get: (key: string) => (key === "Town" ? town : null),
    },
    registry: {
      get: () => undefined,
      set: () => undefined,
    },
    events,
    game: {},
  });
  return { roster, events };
}

describe("G2 roster setup scene branches", () => {
  beforeEach(() => {
    state.published = 0;
    state.pump.mockReset();
    state.sleep.mockReset();
    state.close.mockReset();
    state.showTouch = false;
    state.draw = null;
  });

  it("handles a missing Town, a wake without a panel, and update after shutdown", () => {
    const { roster, events } = makeScene(undefined);
    roster.create();

    expect(roster.openCalls).toBe(1);
    expect(state.published).toBeGreaterThan(0);

    events.emit("wake", {}, { tag: "again" });
    expect(roster.openCalls).toBe(2);

    const kept = panel();
    roster.setPanel(kept);
    events.emit("wake", {}, { tag: "third" });
    expect(kept.reopened).toBe(1);

    events.emit("shutdown");
    expect(kept.destroyed).toBe(true);
    expect(roster.getPanel()).toBeNull();

    expect(() => roster.update(0, 16)).not.toThrow();
    expect(state.pump).not.toHaveBeenCalled();
  });

  it("pumps the paused Town while the scene is alive", () => {
    const town = { scene: { key: "Town" } };
    const { roster } = makeScene(town);
    roster.create();

    roster.update(0, 16);

    expect(state.pump).toHaveBeenCalledWith(town);
  });

  it("passes the touch-debug pointer blocker while touch input is shown", () => {
    const { roster } = makeScene(undefined);
    roster.create();
    state.showTouch = true;

    roster.update(0, 16);

    expect(state.draw?.pointerUiBlocked).toBeTypeOf("function");
    expect(state.draw?.pointerUiBlocked?.({})).toBe(false);
  });
});
