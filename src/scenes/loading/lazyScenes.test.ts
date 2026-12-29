import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureAdventureScene,
  ensureDebugMenuScene,
  ensureEndlessModeSetupScene,
  ensureFortifyScene,
  ensureTownShopInteriorScene,
  ensureWavePlannerSetupScene,
  resetLazyScenesForTests,
} from "./lazyScenes";

vi.mock("../DebugMenuScene", () => ({
  DebugMenuScene: class DebugMenuScene {},
}));

vi.mock("../EndlessModeSetupScene", () => ({
  EndlessModeSetupScene: class EndlessModeSetupScene {},
}));

vi.mock("../WavePlannerSetupScene", () => ({
  WavePlannerSetupScene: class WavePlannerSetupScene {},
}));

vi.mock("../FortifyScene", () => ({
  FortifyScene: class FortifyScene {},
}));

vi.mock("../TownShopInteriorScene", () => ({
  TownShopInteriorScene: class TownShopInteriorScene {},
}));

vi.mock("../AdventureScene", () => ({
  AdventureScene: class AdventureScene {},
}));

describe("ensureDebugMenuScene", () => {
  beforeEach(() => {
    resetLazyScenesForTests();
  });

  it("registers DebugMenu when not yet on the game", async () => {
    const add = vi.fn();
    const game = {
      scene: {
        getScene: vi.fn(() => null),
        add,
      },
    } as unknown as Phaser.Game;

    await ensureDebugMenuScene(game);

    expect(game.scene.getScene).toHaveBeenCalledWith("DebugMenu");
    expect(add).toHaveBeenCalledWith("DebugMenu", expect.any(Function), false);
  });

  it("is a no-op when DebugMenu is already registered", async () => {
    const add = vi.fn();
    const game = {
      scene: {
        getScene: vi.fn(() => ({})),
        add,
      },
    } as unknown as Phaser.Game;

    await ensureDebugMenuScene(game);

    expect(add).not.toHaveBeenCalled();
  });

  // Regression: Defense debug must call ensureDebugMenuScene before launch (see TownScene).
  // PR #277 removed DebugMenu from the initial scene list; launching without ensure crashes.
});

describe("ensureAdventureScene", () => {
  beforeEach(() => {
    resetLazyScenesForTests();
  });

  it("registers Adventure once and no-ops when it is already present", async () => {
    const add = vi.fn();
    const game = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;
    const first = ensureAdventureScene(game);
    const second = ensureAdventureScene(game);
    await Promise.all([first, second]);
    expect(add).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledWith("Adventure", expect.any(Function), false);

    resetLazyScenesForTests();
    const already = {
      scene: { getScene: vi.fn(() => ({})), add: vi.fn() },
    } as unknown as Phaser.Game;
    await ensureAdventureScene(already);
    expect(already.scene.add).not.toHaveBeenCalled();
  });

  it("skips add when the scene registers while the chunk lands", async () => {
    let calls = 0;
    const add = vi.fn();
    const game = {
      scene: {
        getScene: vi.fn(() => (++calls === 1 ? null : {})),
        add,
      },
    } as unknown as Phaser.Game;
    await ensureAdventureScene(game);
    expect(add).not.toHaveBeenCalled();
  });

  it("retries the chunk after a registration failure", async () => {
    let attempts = 0;
    const add = vi.fn(() => {
      attempts++;
      if (attempts === 1) throw new Error("chunk failed");
    });
    const game = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;
    await expect(ensureAdventureScene(game)).rejects.toThrow("chunk failed");
    await ensureAdventureScene(game);
    expect(add).toHaveBeenCalledTimes(2);
  });
});

describe("ensureDefenseScene leftover branches", () => {
  it("registers Defense once and no-ops when it is already present", async () => {
    vi.resetModules();
    vi.doMock("../DefenseScene", () => ({
      DefenseScene: class DefenseScene {},
    }));
    const { ensureDefenseScene, resetLazyScenesForTests } = await import(
      "./lazyScenes"
    );
    resetLazyScenesForTests();
    const add = vi.fn();
    const game = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;
    const first = ensureDefenseScene(game);
    const second = ensureDefenseScene(game);
    await Promise.all([first, second]);
    expect(add).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledWith("Defense", expect.any(Function), false);

    resetLazyScenesForTests();
    const already = {
      scene: { getScene: vi.fn(() => ({})), add: vi.fn() },
    } as unknown as Phaser.Game;
    await ensureDefenseScene(already);
    expect(already.scene.add).not.toHaveBeenCalled();
  });
});

describe("ensureEndlessModeSetupScene", () => {
  beforeEach(() => {
    resetLazyScenesForTests();
  });

  it("registers TownEndlessSetup when not yet on the game", async () => {
    const add = vi.fn();
    const game = {
      scene: {
        getScene: vi.fn(() => null),
        add,
      },
    } as unknown as Phaser.Game;

    await ensureEndlessModeSetupScene(game);

    expect(game.scene.getScene).toHaveBeenCalledWith("TownEndlessSetup");
    expect(add).toHaveBeenCalledWith(
      "TownEndlessSetup",
      expect.any(Function),
      false,
    );
  });
});

describe("ensureWavePlannerSetupScene", () => {
  beforeEach(() => {
    resetLazyScenesForTests();
  });

  it("registers TownWavePlannerSetup when not yet on the game", async () => {
    const add = vi.fn();
    const game = {
      scene: {
        getScene: vi.fn(() => null),
        add,
      },
    } as unknown as Phaser.Game;

    await ensureWavePlannerSetupScene(game);

    expect(game.scene.getScene).toHaveBeenCalledWith("TownWavePlannerSetup");
    expect(add).toHaveBeenCalledWith(
      "TownWavePlannerSetup",
      expect.any(Function),
      false,
    );
  });

  it("retries the wave planner chunk after a failure instead of caching the rejection", async () => {
    let attempts = 0;
    const add = vi.fn(() => {
      attempts++;
      if (attempts === 1) throw new Error("chunk failed");
    });
    const game = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;

    await expect(ensureWavePlannerSetupScene(game)).rejects.toThrow(
      "chunk failed",
    );
    await ensureWavePlannerSetupScene(game);

    expect(add).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenLastCalledWith(
      "TownWavePlannerSetup",
      expect.any(Function),
      false,
    );
  });
});

describe("ensureTownShopInteriorScene", () => {
  beforeEach(() => {
    resetLazyScenesForTests();
  });

  it("does nothing when TownShopInterior is already registered", async () => {
    const add = vi.fn();
    const game = {
      scene: { getScene: vi.fn(() => ({})), add },
    } as unknown as Phaser.Game;
    await ensureTownShopInteriorScene(game);
    expect(add).not.toHaveBeenCalled();
  });

  it("registers TownShopInterior once and reuses the in-flight import", async () => {
    const add = vi.fn();
    const game = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;
    const first = ensureTownShopInteriorScene(game);
    const second = ensureTownShopInteriorScene(game);
    await Promise.all([first, second]);
    expect(add).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledWith(
      "TownShopInterior",
      expect.any(Function),
      false,
    );
  });

  it("skips add when another caller registered TownShopInterior during import", async () => {
    const add = vi.fn();
    const seen = { registered: false };
    const game = {
      scene: {
        getScene: vi.fn((key: string) =>
          key === "TownShopInterior" && seen.registered ? {} : null,
        ),
        add: (...args: unknown[]) => {
          seen.registered = true;
          add(...args);
        },
      },
    } as unknown as Phaser.Game;
    await ensureTownShopInteriorScene(game);
    expect(add).toHaveBeenCalledOnce();
  });

  it("retries the shop-interior chunk after a failure", async () => {
    let attempts = 0;
    const add = vi.fn(() => {
      attempts++;
      if (attempts === 1) throw new Error("chunk failed");
    });
    const game = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;

    await expect(ensureTownShopInteriorScene(game)).rejects.toThrow(
      "chunk failed",
    );
    await ensureTownShopInteriorScene(game);

    expect(add).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenLastCalledWith(
      "TownShopInterior",
      expect.any(Function),
      false,
    );
  });
});

describe("ensureFortifyScene", () => {
  beforeEach(() => {
    resetLazyScenesForTests();
  });

  // Regression: the Yard's tap opens Fortify through this chunk. A failed fetch
  // (offline blip, stale cached chunk after an update) used to be memoised, so
  // every later tap awaited a promise that could only reject: the Yard stayed
  // dead for the session while the rest of the town kept working.
  it("retries the chunk after a failure instead of caching the rejection", async () => {
    let attempts = 0;
    const add = vi.fn(() => {
      attempts++;
      if (attempts === 1) throw new Error("chunk failed");
    });
    const game = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;

    await expect(ensureFortifyScene(game)).rejects.toThrow("chunk failed");
    await ensureFortifyScene(game);

    expect(add).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenLastCalledWith(
      "TownFortify",
      expect.any(Function),
      false,
    );
  });
});

describe("lazy setup scene leftover branches", () => {
  beforeEach(() => {
    resetLazyScenesForTests();
  });

  it("no-ops when TownEndlessSetup is already registered and reuses an in-flight import", async () => {
    const add = vi.fn();
    const missing = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;
    const first = ensureEndlessModeSetupScene(missing);
    const second = ensureEndlessModeSetupScene(missing);
    await Promise.all([first, second]);
    expect(add).toHaveBeenCalledOnce();

    const already = {
      scene: { getScene: vi.fn(() => ({})), add: vi.fn() },
    } as unknown as Phaser.Game;
    await ensureEndlessModeSetupScene(already);
    expect(already.scene.add).not.toHaveBeenCalled();
  });

  it("no-ops when TownWavePlannerSetup is already registered and reuses an in-flight import", async () => {
    const add = vi.fn();
    const missing = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;
    const first = ensureWavePlannerSetupScene(missing);
    const second = ensureWavePlannerSetupScene(missing);
    await Promise.all([first, second]);
    expect(add).toHaveBeenCalledOnce();

    const already = {
      scene: { getScene: vi.fn(() => ({})), add: vi.fn() },
    } as unknown as Phaser.Game;
    await ensureWavePlannerSetupScene(already);
    expect(already.scene.add).not.toHaveBeenCalled();
  });

  it("reuses an in-flight DebugMenu import", async () => {
    const add = vi.fn();
    const game = {
      scene: { getScene: vi.fn(() => null), add },
    } as unknown as Phaser.Game;
    const first = ensureDebugMenuScene(game);
    const second = ensureDebugMenuScene(game);
    await Promise.all([first, second]);
    expect(add).toHaveBeenCalledOnce();
  });
});

describe("ensureFortifyScene when the chunk stalls", () => {
  // Regression: a chunk fetch that neither resolves nor rejects (a WebView that
  // loses the network mid-request) used to be memoised forever. Every later
  // Yard tap then awaited that dead promise, so the button stayed a silent
  // no-op for the session. The attempt must end at the stall deadline and the
  // next call must fetch the chunk again.
  it("ends the attempt at the stall deadline and retries on the next call", async () => {
    vi.resetModules();
    let openChunk: () => void = () => {};
    const chunk = new Promise<void>((resolve) => {
      openChunk = resolve;
    });
    vi.doMock("../FortifyScene", async () => {
      await chunk;
      return { FortifyScene: class FortifyScene {} };
    });
    const { ensureFortifyScene, resetLazyScenesForTests, LAZY_SCENE_STALL_MS } =
      await import("./lazyScenes");
    resetLazyScenesForTests();

    let registered: unknown = null;
    const add = vi.fn((_key: string, scene: unknown) => {
      registered = scene;
    });
    const game = {
      scene: { getScene: vi.fn(() => registered), add },
    } as unknown as Phaser.Game;

    vi.useFakeTimers();
    try {
      const stalled = ensureFortifyScene(game);
      const rejected = expect(stalled).rejects.toThrow(
        "Timed out loading the scene",
      );
      await vi.advanceTimersByTimeAsync(LAZY_SCENE_STALL_MS + 1);
      await rejected;
      expect(add).not.toHaveBeenCalled();

      // The forgotten attempt no longer answers: the next tap fetches the
      // chunk and registers the Yard scene once it lands.
      const retried = ensureFortifyScene(game);
      openChunk();
      await vi.advanceTimersByTimeAsync(0);
      await retried;
      expect(add).toHaveBeenCalledTimes(1);
      expect(add).toHaveBeenCalledWith(
        "TownFortify",
        expect.any(Function),
        false,
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
