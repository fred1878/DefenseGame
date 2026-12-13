import { describe, expect, it } from "vitest";
import {
  debugDisablePlayerAggro,
  debugZeroSpellCooldown,
  setDebugDisablePlayerAggro,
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

describe("debugDisablePlayerAggro", () => {
  it("defaults off and toggles through the registry", () => {
    const reg = fakeRegistry();
    expect(debugDisablePlayerAggro(reg)).toBe(false);
    setDebugDisablePlayerAggro(reg, true);
    expect(debugDisablePlayerAggro(reg)).toBe(true);
  });

  it("is false when the registry is missing", () => {
    expect(debugDisablePlayerAggro(undefined)).toBe(false);
  });
});
