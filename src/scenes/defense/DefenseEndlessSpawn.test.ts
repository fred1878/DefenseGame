import { describe, expect, it, vi } from "vitest";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  endlessHudHeader,
  ensureEndlessSpawnCap,
  livingCountByEndlessEnemyId,
  type EndlessSpawnCapInput,
} from "./DefenseEndlessSpawn";

const store = () =>
  ({
    enemies: {
      goblin: { id: "goblin", displayName: "Goblin" },
      orc: { id: "orc", displayName: "Orc" },
    },
  }) as never;

const registry = () => ({ get: () => undefined, set: () => undefined });

function capInput(
  patch: Partial<EndlessSpawnCapInput> = {},
): EndlessSpawnCapInput {
  return {
    selections: [{ enemyId: "goblin", concurrentCap: 2 }],
    nightEnded: false,
    store: store(),
    enemies: [],
    e2e: true,
    registry: registry() as never,
    spawnEnemyAt: vi.fn(),
    ...patch,
  };
}

describe("endlessHudHeader", () => {
  it("names the run when no selection is stored", () => {
    expect(endlessHudHeader(store(), null)).toBe("Endless");
    expect(endlessHudHeader(store(), [])).toBe("Endless");
  });

  it("says one name, then counts the rest", () => {
    expect(
      endlessHudHeader(store(), [{ enemyId: "goblin", concurrentCap: 1 }]),
    ).toBe("Endless · Goblin");
    expect(
      endlessHudHeader(store(), [
        { enemyId: "goblin", concurrentCap: 1 },
        { enemyId: "orc", concurrentCap: 1 },
      ]),
    ).toBe("Endless · Goblin +1");
  });

  it("falls back to the id for an enemy the store does not hold", () => {
    expect(
      endlessHudHeader(store(), [{ enemyId: "ghost", concurrentCap: 1 }]),
    ).toBe("Endless · ghost");
  });
});

describe("livingCountByEndlessEnemyId", () => {
  it("returns an empty map for no selection", () => {
    expect(livingCountByEndlessEnemyId(null, []).size).toBe(0);
  });
});

describe("ensureEndlessSpawnCap", () => {
  it("does nothing without a selection", () => {
    const input = capInput({ selections: null });
    ensureEndlessSpawnCap(input);
    expect(input.spawnEnemyAt).not.toHaveBeenCalled();
  });

  it("does nothing after the night ended", () => {
    const input = capInput({ nightEnded: true });
    ensureEndlessSpawnCap(input);
    expect(input.spawnEnemyAt).not.toHaveBeenCalled();
  });

  it("does nothing when the cap is already met", () => {
    const living = mockEnemyInstance({
      behavior: "meleeChaser",
      defId: "goblin",
    });
    const input = capInput({
      selections: [{ enemyId: "goblin", concurrentCap: 1 }],
      enemies: [living],
    });
    ensureEndlessSpawnCap(input);
    expect(input.spawnEnemyAt).not.toHaveBeenCalled();
  });

  it("skips an enemy the store does not hold", () => {
    const input = capInput({
      selections: [{ enemyId: "ghost", concurrentCap: 2 }],
    });
    ensureEndlessSpawnCap(input);
    expect(input.spawnEnemyAt).not.toHaveBeenCalled();
  });

  it("spawns up to the cap", () => {
    const input = capInput();
    ensureEndlessSpawnCap(input);
    expect(input.spawnEnemyAt).toHaveBeenCalledTimes(2);
    expect(input.spawnEnemyAt).toHaveBeenCalledWith(
      0,
      expect.any(Number),
      expect.objectContaining({ id: "goblin" }),
      "goblin",
    );
  });
});
