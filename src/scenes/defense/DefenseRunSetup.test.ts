import { describe, expect, it } from "vitest";
import type { DataStore } from "../../core/data/DataStore";
import { DEFENSE_RUN_MODE_KEY } from "../../core/defenseRunMode";
import { createNewSave } from "../../core/save/GameState";
import {
  ensureDefenseSaveSpellBar,
  resolveDefenseRunSetup,
} from "./DefenseRunSetup";
import { fakeScene } from "../../test/fakeScene";

const store = {
  getWaveForNight: (night: number) =>
    night === 2
      ? { rewardGold: 32, groups: [] }
      : { rewardGold: 10, groups: [] },
  getDayDefenseEncounter: (id: string) =>
    id === "reverse_siege_raid" || id === "reverse_siege_press"
      ? {
          id,
          wave: {
            rewardGold: 0,
            groups: [
              {
                atMs: 0,
                enemyId: "grunt",
                count: id === "reverse_siege_press" ? 4 : 2,
                intervalMs: 1000,
              },
            ],
          },
        }
      : undefined,
} as unknown as DataStore;

describe("resolveDefenseRunSetup", () => {
  it("resolves endless mode with zero reward", () => {
    const { registry } = fakeScene();
    registry.set(DEFENSE_RUN_MODE_KEY, {
      kind: "endless",
      selections: [{ enemyId: "grunt", concurrentCap: 2 }],
      infiniteHp: true,
    });
    const setup = resolveDefenseRunSetup(
      registry as import("phaser").Data.DataManager,
      store,
      3,
    );
    expect(setup.endless).toBe(true);
    expect(setup.wavePlanner).toBe(false);
    expect(setup.rewardGold).toBe(0);
    expect(setup.endlessInfiniteHp).toBe(true);
    expect(setup.wave).toBeUndefined();
  });

  it("resolves wave planner custom groups", () => {
    const { registry } = fakeScene();
    registry.set(DEFENSE_RUN_MODE_KEY, {
      kind: "wavePlanner",
      groups: [{ atMs: 0, enemyId: "grunt", count: 1, intervalMs: 100 }],
    });
    const setup = resolveDefenseRunSetup(
      registry as import("phaser").Data.DataManager,
      store,
      1,
    );
    expect(setup.wavePlanner).toBe(true);
    expect(setup.wave?.groups).toHaveLength(1);
    expect(setup.rewardGold).toBe(0);
  });

  it("loads the reverse siege wave from the day encounter", () => {
    const { registry } = fakeScene();
    registry.set(DEFENSE_RUN_MODE_KEY, {
      kind: "reverseSiege",
      activityId: "reverse_siege",
      defenseMapId: "town-market-street",
    });
    const setup = resolveDefenseRunSetup(
      registry as import("phaser").Data.DataManager,
      store,
      6,
    );
    expect(setup.reverseSiege).toBe(true);
    expect(setup.reverseSiegeActivityId).toBe("reverse_siege");
    expect(setup.wave?.groups).toHaveLength(1);
    expect(setup.rewardGold).toBe(0);
  });

  it("loads the street press wave from its own day encounter", () => {
    const { registry } = fakeScene();
    registry.set(DEFENSE_RUN_MODE_KEY, {
      kind: "reverseSiege",
      activityId: "reverse_siege_press",
      defenseMapId: "town-market-street",
    });
    const setup = resolveDefenseRunSetup(
      registry as import("phaser").Data.DataManager,
      store,
      10,
    );
    expect(setup.reverseSiege).toBe(true);
    expect(setup.reverseSiegeActivityId).toBe("reverse_siege_press");
    expect(setup.wave?.groups[0]?.count).toBe(4);
    expect(setup.rewardGold).toBe(0);
  });

  it("refuses a reverse siege with no encounter wave", () => {
    const { registry } = fakeScene();
    registry.set(DEFENSE_RUN_MODE_KEY, {
      kind: "reverseSiege",
      activityId: "missing",
      defenseMapId: "town-market-street",
    });
    expect(() =>
      resolveDefenseRunSetup(
        registry as import("phaser").Data.DataManager,
        store,
        6,
      ),
    ).toThrow(/no wave/);
  });

  it("loads campaign wave and reward gold by night", () => {
    const registry = fakeScene().registry;
    const setup = resolveDefenseRunSetup(
      registry as import("phaser").Data.DataManager,
      store,
      2,
    );
    expect(setup.endless).toBe(false);
    expect(setup.rewardGold).toBe(32);
    expect(setup.wave?.rewardGold).toBe(32);
  });
});

describe("ensureDefenseSaveSpellBar", () => {
  it("fills default spell bar when slots are missing", () => {
    const save = createNewSave();
    save.spellBar = { slots: [], autoCastSpellIds: [] };
    ensureDefenseSaveSpellBar(save);
    expect(save.spellBar.slots.filter(Boolean).length).toBe(8);
  });
});
