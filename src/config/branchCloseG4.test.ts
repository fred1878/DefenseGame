import { describe, expect, it, vi } from "vitest";

describe("player tuning guard", () => {
  it("throws before Boot applies player tuning", async () => {
    vi.resetModules();
    const fresh = await import("./player");
    expect(() => fresh.playerTuning()).toThrow(/player tuning not loaded/);
  });
});
