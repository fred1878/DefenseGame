import { afterEach, describe, expect, it, vi } from "vitest";
import {
  e2eCampaignWavesFromQuery,
  e2eHeroAnimationOverlayFromQuery,
  e2eManualReturnFromQuery,
  isE2EEnabled,
} from "./e2eMode";

describe("e2eMode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is enabled when VITE_E2E is true", () => {
    vi.stubEnv("VITE_E2E", "true");
    expect(isE2EEnabled()).toBe(true);
  });

  it("is disabled without window when the env flag is off", () => {
    vi.stubEnv("VITE_E2E", "false");
    vi.stubGlobal("window", undefined);
    expect(isE2EEnabled()).toBe(false);
    expect(e2eManualReturnFromQuery()).toBe(false);
    expect(e2eCampaignWavesFromQuery()).toBe(false);
    expect(e2eHeroAnimationOverlayFromQuery()).toBe(false);
  });

  it("reads e2e, manualReturn, campaignWaves and heroAnim from the query string", () => {
    vi.stubEnv("VITE_E2E", "false");
    vi.stubGlobal("window", {
      location: {
        href: "http://localhost/?e2e=1&manualReturn=1&campaignWaves=1&heroAnim=1",
      },
    });
    expect(isE2EEnabled()).toBe(true);
    expect(e2eManualReturnFromQuery()).toBe(true);
    expect(e2eCampaignWavesFromQuery()).toBe(true);
    expect(e2eHeroAnimationOverlayFromQuery()).toBe(true);
  });

  it("ignores other query values", () => {
    vi.stubEnv("VITE_E2E", "false");
    vi.stubGlobal("window", {
      location: {
        href: "http://localhost/?e2e=0&manualReturn=0&campaignWaves=0&heroAnim=0",
      },
    });
    expect(isE2EEnabled()).toBe(false);
    expect(e2eManualReturnFromQuery()).toBe(false);
    expect(e2eCampaignWavesFromQuery()).toBe(false);
    expect(e2eHeroAnimationOverlayFromQuery()).toBe(false);
  });
  it("parses the query once per href and re-reads when it changes", () => {
    vi.stubEnv("VITE_E2E", "false");
    const location = { href: "http://localhost/?e2e=1" };
    vi.stubGlobal("window", { location });
    const urlSpy = vi.spyOn(globalThis, "URL");
    expect(isE2EEnabled()).toBe(true);
    expect(isE2EEnabled()).toBe(true);
    expect(e2eManualReturnFromQuery()).toBe(false);
    expect(e2eHeroAnimationOverlayFromQuery()).toBe(false);
    expect(urlSpy).toHaveBeenCalledTimes(1);
    location.href = "http://localhost/?e2e=0";
    expect(isE2EEnabled()).toBe(false);
    expect(urlSpy).toHaveBeenCalledTimes(2);
    urlSpy.mockRestore();
  });
});
