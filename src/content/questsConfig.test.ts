import { describe, expect, it } from "vitest";
import { getQuestsConfig, setQuestsConfig } from "./questsConfig";

describe("questsConfig", () => {
  it("returns the installed config and throws when none is loaded", () => {
    const saved = getQuestsConfig();
    expect(saved.quests.length).toBeGreaterThan(0);
    try {
      setQuestsConfig(null);
      expect(() => getQuestsConfig()).toThrow(
        "quests config not loaded (call setQuestsConfig)",
      );
    } finally {
      setQuestsConfig(saved);
    }
    expect(getQuestsConfig()).toBe(saved);
  });
});
