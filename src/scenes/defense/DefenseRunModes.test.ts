import { beforeEach, describe, expect, it, vi } from "vitest";

const nightEnd = vi.hoisted(() => ({
  runDefenseCampaignNightEnd: vi.fn(),
  runDefenseEndlessNightEnd: vi.fn(),
  runDefenseSimulatedNightEnd: vi.fn(),
  runDefenseReverseSiegeEnd: vi.fn(),
}));
vi.mock("./DefenseNightEnd", () => nightEnd);

import type { DataStore } from "../../core/data/DataStore";
import { NEUTRAL_NIGHT_MODS } from "../../systems/applyNightBuffMods";
import {
  type DefenseRunModeContext,
  defenseRunModeStrategy,
} from "./DefenseRunModes";
import type { DefenseRunState } from "./DefenseRunState";

function ctx(): DefenseRunModeContext {
  const telemetry = {
    dealt: {},
    taken: {},
    kills: {},
    spellSchools: {},
    landed: {},
    mitigation: { incoming: 0, landed: 0, dodged: 0, healed: 0, lifesteal: 0 },
  };
  const run = {
    save: { night: 4, townWallHpMax: 100 },
    nightMods: { ...NEUTRAL_NIGHT_MODS, wallHpMaxMul: 1.1 },
    wallHp: 30,
    wallHpStart: 50,
    rewardGold: 70,
    jackpotGold: 3,
    endlessSelections: [{ enemyId: "grunt" }],
    reverseSiegeActivityId: "reverse_siege",
    telemetry: { snapshot: () => telemetry, end: vi.fn() },
  } as unknown as DefenseRunState;
  const store = {
    enemies: { grunt: { displayName: "Grunt" } },
  } as unknown as DataStore;
  const shared = { tag: "shared" };
  return {
    run,
    store,
    progress: { slain: 2, spawned: 3 },
    nightEnd: () => shared as never,
  };
}

describe("defenseRunModeStrategy", () => {
  beforeEach(() => vi.clearAllMocks());

  it("formats a HUD header per mode", () => {
    const c = ctx();
    expect(defenseRunModeStrategy("campaign").hudHeader(c)).toBe("Night 4");
    expect(defenseRunModeStrategy("endless").hudHeader(c)).toBe(
      "Endless · Grunt",
    );
    expect(defenseRunModeStrategy("wavePlanner").hudHeader(c)).toBe(
      "Wave planner",
    );
    expect(defenseRunModeStrategy("reverseSiege").hudHeader(c)).toBe(
      "Reverse siege",
    );
    const reverseSubtitle = defenseRunModeStrategy("reverseSiege").hudSubtitle;
    expect(
      typeof reverseSubtitle === "function"
        ? reverseSubtitle(c)
        : reverseSubtitle,
    ).toBe("Market street");
    (
      c.run as { reverseSiegeActivityId: string | null }
    ).reverseSiegeActivityId = "reverse_siege_press";
    expect(defenseRunModeStrategy("reverseSiege").hudHeader(c)).toBe(
      "Street press",
    );
    expect(
      typeof reverseSubtitle === "function"
        ? reverseSubtitle(c)
        : reverseSubtitle,
    ).toBe("Lantern lane");
    (
      c.run as { reverseSiegeActivityId: string | null }
    ).reverseSiegeActivityId = null;
    expect(defenseRunModeStrategy("reverseSiege").hudHeader(c)).toBe(
      "Reverse siege",
    );
    (
      c.run as { reverseSiegeActivityId: string | null }
    ).reverseSiegeActivityId = "missing_raid";
    expect(defenseRunModeStrategy("reverseSiege").hudHeader(c)).toBe(
      "Reverse siege",
    );
  });

  it("campaign night end passes run totals and loss reason only on a loss", () => {
    const c = ctx();
    defenseRunModeStrategy("campaign").endNight(c, false, "wall");
    expect(nightEnd.runDefenseCampaignNightEnd).toHaveBeenCalledWith(
      { tag: "shared" },
      {
        won: false,
        lossReason: "wall",
        wallHp: 30,
        wallHpStart: 50,
        wallHpMax: 110,
        rewardGold: 70,
        jackpotGold: 3,
        save: c.run.save,
        progress: { slain: 2, spawned: 3 },
        telemetry: {
          dealt: {},
          taken: {},
          kills: {},
          spellSchools: {},
          landed: {},
          mitigation: {
            incoming: 0,
            landed: 0,
            dodged: 0,
            healed: 0,
            lifesteal: 0,
          },
        },
      },
    );
    defenseRunModeStrategy("endless").endNight(c, true, "wall");
    expect(nightEnd.runDefenseCampaignNightEnd).toHaveBeenLastCalledWith(
      { tag: "shared" },
      expect.not.objectContaining({ lossReason: "wall" }),
    );
  });

  it("wave planner ends and quits as a simulated night", () => {
    const c = ctx();
    const wp = defenseRunModeStrategy("wavePlanner");
    wp.endNight(c, true);
    wp.leave(c);
    expect(nightEnd.runDefenseSimulatedNightEnd).toHaveBeenNthCalledWith(
      1,
      { tag: "shared" },
      { won: true },
    );
    expect(nightEnd.runDefenseSimulatedNightEnd).toHaveBeenNthCalledWith(
      2,
      { tag: "shared" },
      { won: false, quit: true },
    );
  });

  it("reverse siege ends and leaves through the day-activity payout", () => {
    const c = ctx();
    const rs = defenseRunModeStrategy("reverseSiege");
    rs.endNight(c, false, "player");
    rs.leave(c);
    expect(nightEnd.runDefenseReverseSiegeEnd).toHaveBeenNthCalledWith(
      1,
      { tag: "shared" },
      {
        won: false,
        lossReason: "player",
        activityId: "reverse_siege",
        progress: { slain: 2, spawned: 3 },
      },
    );
    expect(nightEnd.runDefenseReverseSiegeEnd).toHaveBeenNthCalledWith(
      2,
      { tag: "shared" },
      {
        won: false,
        quit: true,
        activityId: "reverse_siege",
        progress: { slain: 2, spawned: 3 },
      },
    );
  });

  it("refuses a reverse siege end with no activity id", () => {
    const c = ctx();
    (
      c.run as { reverseSiegeActivityId: string | null }
    ).reverseSiegeActivityId = null;
    expect(() =>
      defenseRunModeStrategy("reverseSiege").endNight(c, true),
    ).toThrow(/activity id/);
  });

  it("campaign and endless leave as an endless quit", () => {
    const c = ctx();
    defenseRunModeStrategy("campaign").leave(c);
    defenseRunModeStrategy("endless").leave(c);
    expect(nightEnd.runDefenseEndlessNightEnd).toHaveBeenCalledTimes(2);
    expect(nightEnd.runDefenseEndlessNightEnd).toHaveBeenCalledWith(
      { tag: "shared" },
      "quit",
    );
  });
});
