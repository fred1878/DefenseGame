import { describe, expect, it } from "vitest";
import { PlayerStatusMap } from "./playerDebuffs";
import {
  playerStatusHealingMult,
  playerStatusIsSilenced,
  playerStatusMoveSpeedMult,
  playerStatusSnapshot,
  playerStatusWeaponDamageMult,
  setPlayerStatusMap,
  tickPlayerStatus,
} from "./playerStatusRuntime";

describe("playerStatusRuntime", () => {
  it("defaults to neutral when no map is set", () => {
    setPlayerStatusMap(null);
    expect(playerStatusHealingMult()).toBe(1);
    expect(playerStatusMoveSpeedMult()).toBe(1);
    expect(playerStatusWeaponDamageMult()).toBe(1);
    expect(playerStatusIsSilenced()).toBe(false);
    expect(playerStatusSnapshot()).toBeNull();
    tickPlayerStatus(1000);
  });

  it("delegates to the active map", () => {
    const map = new PlayerStatusMap();
    map.applyDebuffs([{ kind: "silence", ms: 2000 }]);
    setPlayerStatusMap(map);
    expect(playerStatusIsSilenced()).toBe(true);
    tickPlayerStatus(2000);
    expect(playerStatusIsSilenced()).toBe(false);
    setPlayerStatusMap(null);
  });
});
