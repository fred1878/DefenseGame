import { describe, expect, it } from "vitest";
import type { Player } from "../../entities/Player";
import { fakeGameObject } from "../../test/fakeScene";
import {
  FROST_ARMOR_PLAYER_TINT,
  syncFrostArmorPlayerFx,
} from "./frostArmorPlayerFx";

describe("syncFrostArmorPlayerFx", () => {
  it("tints and breathes alpha while frost armor is active", () => {
    const sprite = fakeGameObject("sprite");
    const player = { sprite } as unknown as Player;
    syncFrostArmorPlayerFx(player, true, 0);
    expect(sprite.last("setTint")).toEqual([FROST_ARMOR_PLAYER_TINT]);
    expect(sprite.callsTo("setAlpha").length).toBe(1);
    syncFrostArmorPlayerFx(player, false, 0);
    expect(sprite.callsTo("clearTint").length).toBe(1);
    expect(sprite.last("setAlpha")).toEqual([1]);
  });
});
