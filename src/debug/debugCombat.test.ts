import { describe, expect, it } from "vitest";
import {
  debugZeroSpellCooldown,
  setDebugZeroSpellCooldown,
} from "./debugCombat";

function fakeRegistry(store: Record<string, unknown> = {}) {
  return {
    get: (key: string) => store[key],
    set: (key: string, value: unknown) => {
      store[key] = value;
    },
  } as Phaser.Data.DataManager;
}

describe("debugZeroSpellCooldown", () => {
  it("defaults off and toggles through the registry", () => {
    const reg = fakeRegistry();
    expect(debugZeroSpellCooldown(reg)).toBe(false);
    setDebugZeroSpellCooldown(reg, true);
    expect(debugZeroSpellCooldown(reg)).toBe(true);
  });
});
