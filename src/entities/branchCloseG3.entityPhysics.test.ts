import { describe, expect, it, vi } from "vitest";

vi.mock("../test/bootPublicConfig", () => ({}));

describe("entityPhysics branch closure", () => {
  it("throws before the enemy body radii are loaded", async () => {
    vi.resetModules();
    const { enemyCollisionBodyRadius } = await import("./entityPhysics");

    expect(() => enemyCollisionBodyRadius("grunt")).toThrow(/not loaded/);
  });
});
