import { describe, expect, it } from "vitest";
import {
  getDayActivitiesConfig,
  setDayActivitiesConfig,
} from "./dayActivitiesConfig";

describe("dayActivitiesConfig", () => {
  it("returns the installed config and throws when none is loaded", () => {
    const saved = getDayActivitiesConfig();
    expect(saved.activities.length).toBeGreaterThan(0);
    try {
      setDayActivitiesConfig(null);
      expect(() => getDayActivitiesConfig()).toThrow(
        "day activities config not loaded (call setDayActivitiesConfig)",
      );
    } finally {
      setDayActivitiesConfig(saved);
    }
    expect(getDayActivitiesConfig()).toBe(saved);
  });
});
