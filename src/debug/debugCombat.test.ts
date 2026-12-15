import { describe, expect, it } from "vitest";
import {
  debugDisablePlayerAggro,
  debugInfiniteStructureHp,
  debugInfiniteWallHp,
  debugZeroSpellCooldown,
  setDebugDisablePlayerAggro,
  setDebugInfiniteStructureHp,
  setDebugInfiniteWallHp,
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

describe("debugInfiniteWallHp", () => {
  it("defaults off and toggles through the registry", () => {
    const reg = fakeRegistry();
    expect(debugInfiniteWallHp(reg)).toBe(false);
    setDebugInfiniteWallHp(reg, true);
    expect(debugInfiniteWallHp(reg)).toBe(true);
  });

  it("is false when the registry is missing", () => {
    expect(debugInfiniteWallHp(undefined)).toBe(false);
  });
});

describe("debugInfiniteStructureHp", () => {
  it("defaults off and toggles through the registry", () => {
    const reg = fakeRegistry();
    expect(debugInfiniteStructureHp(reg)).toBe(false);
    setDebugInfiniteStructureHp(reg, true);
    expect(debugInfiniteStructureHp(reg)).toBe(true);
  });

  it("is false when the registry is missing", () => {
    expect(debugInfiniteStructureHp(undefined)).toBe(false);
  });
});
