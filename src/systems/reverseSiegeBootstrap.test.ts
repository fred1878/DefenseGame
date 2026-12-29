import { describe, expect, it } from "vitest";
import type { DataStore } from "../core/data/DataStore";
import { createNewSave } from "../core/save/GameState";
import { resolveReverseSiegeBootstrap } from "./reverseSiegeBootstrap";

const cfg = {
  activities: [
    {
      id: "reverse_siege",
      kind: "defense" as const,
      label: "Reverse siege (L)",
      segments: ["afternoon" as const],
      exclusive: true,
      durationSegments: 2,
      nightMin: 5,
      mapSize: "medium" as const,
      defenseMapId: "town-market-street",
      defenseEncounterId: "reverse_siege_raid",
      rewards: [],
    },
  ],
};

function store(partial: Partial<DataStore> = {}): DataStore {
  return {
    defenseMaps: { maps: [{ id: "town-market-street" }] },
    getDayDefenseEncounter: (id: string) =>
      id === "reverse_siege_raid"
        ? { id, wave: { rewardGold: 0, groups: [] } }
        : undefined,
    ...partial,
  } as unknown as DataStore;
}

describe("resolveReverseSiegeBootstrap", () => {
  it("resolves a committed defense outing", () => {
    const save = createNewSave();
    save.day = {
      segment: "afternoon",
      spent: ["morning"],
      activeRun: { activityId: "reverse_siege" },
    };
    const boot = resolveReverseSiegeBootstrap(save, store(), cfg);
    expect(boot).toMatchObject({
      ok: true,
      activityId: "reverse_siege",
      defenseMapId: "town-market-street",
      defenseEncounterId: "reverse_siege_raid",
    });
  });

  it("fails cleanly when defense maps are not loaded yet", () => {
    const save = createNewSave();
    save.day = {
      segment: "afternoon",
      spent: [],
      activeRun: { activityId: "reverse_siege" },
    };
    const unloaded = store();
    delete (unloaded as { defenseMaps?: unknown }).defenseMaps;
    const boot = resolveReverseSiegeBootstrap(save, unloaded, cfg);
    expect(boot).toEqual({
      ok: false,
      reason: "Unknown defense map: town-market-street",
    });
  });

  it("fails cleanly when town boot has not loaded encounters", () => {
    const save = createNewSave();
    save.day = {
      segment: "afternoon",
      spent: [],
      activeRun: { activityId: "reverse_siege" },
    };
    const boot = resolveReverseSiegeBootstrap(
      save,
      store({
        getDayDefenseEncounter: () => undefined,
      }),
      cfg,
    );
    expect(boot).toEqual({
      ok: false,
      reason: "Unknown defense encounter: reverse_siege_raid",
    });
  });

  it("fails when no outing is committed", () => {
    const boot = resolveReverseSiegeBootstrap(createNewSave(), store(), cfg);
    expect(boot).toEqual({
      ok: false,
      reason: "No committed defense outing.",
    });
  });

  it("fails when the defense row is missing map data", () => {
    const save = createNewSave();
    const boot = resolveReverseSiegeBootstrap(
      save,
      store(),
      {
        activities: [
          {
            id: "reverse_siege",
            kind: "defense" as const,
            label: "Reverse siege (L)",
            segments: ["afternoon" as const],
            exclusive: true,
            durationSegments: 2,
            nightMin: 5,
            mapSize: "medium" as const,
            defenseEncounterId: "reverse_siege_raid",
            rewards: [],
          },
        ],
      },
      "reverse_siege",
    );
    expect(boot).toEqual({
      ok: false,
      reason: "Defense outing missing map data: reverse_siege",
    });
  });

  it("reads the committed outing from the shipped day activities", () => {
    const save = createNewSave();
    save.day = {
      segment: "afternoon",
      spent: ["morning"],
      activeRun: { activityId: "reverse_siege" },
    };
    const boot = resolveReverseSiegeBootstrap(save, store());
    expect(boot).toMatchObject({
      ok: true,
      activityId: "reverse_siege",
      defenseMapId: "town-market-street",
    });
  });

  it("rejects an adventure activity id", () => {
    const save = createNewSave();
    const boot = resolveReverseSiegeBootstrap(
      save,
      store(),
      {
        activities: [
          {
            ...cfg.activities[0]!,
            id: "mist_hunt",
            kind: "adventure",
          },
        ],
      },
      "mist_hunt",
    );
    expect(boot.ok).toBe(false);
  });
});
