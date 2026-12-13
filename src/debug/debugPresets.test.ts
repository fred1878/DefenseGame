import { afterEach, describe, expect, it } from "vitest";
import { getSfxVolumePercent, setSfxVolumePercent } from "../audio/sfxVolume";
import {
  debugDisablePlayerAggro,
  debugInfiniteWallHp,
  debugZeroSpellCooldown,
} from "./debugCombat";
import { debugInfiniteGold } from "./debugEconomy";
import { applySandboxNightCheats } from "./debugPresets";

function fakeRegistry(store: Record<string, unknown> = {}) {
  return {
    get: (key: string) => store[key],
    set: (key: string, value: unknown) => {
      store[key] = value;
    },
  } as Phaser.Data.DataManager;
}

afterEach(() => {
  setSfxVolumePercent(100);
});

describe("applySandboxNightCheats", () => {
  it("enables sandbox combat cheats, economy cheat, and full SFX", () => {
    setSfxVolumePercent(40);
    const reg = fakeRegistry();
    applySandboxNightCheats(reg);
    expect(debugInfiniteGold(reg)).toBe(true);
    expect(debugZeroSpellCooldown(reg)).toBe(true);
    expect(debugDisablePlayerAggro(reg)).toBe(true);
    expect(debugInfiniteWallHp(reg)).toBe(true);
    expect(getSfxVolumePercent()).toBe(100);
  });
});
