import { describe, expect, it } from "vitest";
import { getPermanentsConfig, setPermanentsConfig } from "./permanentsConfig";

describe("permanentsConfig", () => {
  it("returns the installed config and throws when none is loaded", () => {
    const saved = getPermanentsConfig();
    expect(saved.permanents.length).toBeGreaterThan(0);
    try {
      setPermanentsConfig(null);
      expect(() => getPermanentsConfig()).toThrow(
        "permanents config not loaded (call setPermanentsConfig)",
      );
    } finally {
      setPermanentsConfig(saved);
    }
    expect(getPermanentsConfig()).toBe(saved);
  });
});
