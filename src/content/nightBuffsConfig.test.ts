import { describe, expect, it } from "vitest";
import { getNightBuffsConfig, setNightBuffsConfig } from "./nightBuffsConfig";

describe("nightBuffsConfig", () => {
  it("returns the installed config and throws when none is loaded", () => {
    const saved = getNightBuffsConfig();
    expect(saved.buffs.length).toBeGreaterThan(0);
    try {
      setNightBuffsConfig(null);
      expect(() => getNightBuffsConfig()).toThrow(
        "night buffs config not loaded (call setNightBuffsConfig)",
      );
    } finally {
      setNightBuffsConfig(saved);
    }
    expect(getNightBuffsConfig()).toBe(saved);
  });
});
