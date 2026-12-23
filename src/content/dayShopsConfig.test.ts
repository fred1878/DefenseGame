import { describe, expect, it } from "vitest";
import type { DayShopsConfig } from "../core/data/normalizeDayShops";
import { getDayShopsConfig, setDayShopsConfig } from "./dayShopsConfig";

describe("dayShopsConfig", () => {
  it("installs and returns the day shops config, throwing before load", () => {
    const original = getDayShopsConfig();
    try {
      setDayShopsConfig(null);
      expect(() => getDayShopsConfig()).toThrow(/not loaded/);
      const custom: DayShopsConfig = { shops: [] };
      setDayShopsConfig(custom);
      expect(getDayShopsConfig()).toBe(custom);
    } finally {
      setDayShopsConfig(original);
    }
  });
});
