import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  dayRewardProfilesOrEmpty,
  getDayRewardProfilesConfig,
  setDayRewardProfilesConfig,
} from "./dayRewardProfilesConfig";

beforeEach(() => {
  setDayRewardProfilesConfig(null);
});

afterEach(() => {
  setDayRewardProfilesConfig(null);
});

describe("dayRewardProfilesConfig", () => {
  it("throws until boot installs the catalog", () => {
    expect(() => getDayRewardProfilesConfig()).toThrow(/not loaded/);
    expect(dayRewardProfilesOrEmpty()).toEqual({ profiles: [] });
  });

  it("returns the installed catalog", () => {
    const cfg = { profiles: [{ id: "p", bands: [] }] };
    setDayRewardProfilesConfig(cfg);
    expect(getDayRewardProfilesConfig()).toBe(cfg);
    expect(dayRewardProfilesOrEmpty()).toBe(cfg);
  });
});
