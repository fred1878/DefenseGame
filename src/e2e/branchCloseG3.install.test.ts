import { afterEach, describe, expect, it, vi } from "vitest";
import { getE2EState, seedE2EWindowStub } from "./e2eGlobal";
import { attachE2EGame, unsubscribeE2EGameEvents } from "./installE2E";

describe("installE2E branch closure", () => {
  afterEach(() => {
    unsubscribeE2EGameEvents();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("publishes Defense ready when the scene has no E2E host", () => {
    vi.stubEnv("VITE_E2E", "true");
    vi.stubGlobal("window", { location: { href: "http://localhost/?e2e=1" } });
    seedE2EWindowStub();
    const defense = {
      scene: { isActive: () => true, key: "Defense" },
      e2e: null,
    };
    const game = {
      events: { on: vi.fn() },
      scene: {
        getScene: (key: string) => (key === "Defense" ? defense : null),
        getScenes: () => [defense],
        start: vi.fn(),
      },
      registry: { get: vi.fn(), set: vi.fn() },
      textures: { exists: () => false, get: vi.fn() },
      loop: { actualFps: 60, time: 0 },
    };

    attachE2EGame(game as never);

    expect(getE2EState().scene).toBe("Defense");
    expect(getE2EState().ready).toBe(true);
  });
});
