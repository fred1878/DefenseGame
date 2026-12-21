import { describe, expect, it } from "vitest";
import { normalizeDayActivities } from "../core/data/normalizeDayActivities";
import type { DayActivitiesConfig } from "../core/data/normalizeDayActivities";
import { createNewSave } from "../core/save/GameState";
import type { SaveDay, SaveGame } from "../core/save/saveTypes";
import {
  resolveAdventureBootstrap,
  type AdventureStoreSlice,
} from "./adventureBootstrap";

const CFG = normalizeDayActivities({
  activities: [
    {
      id: "hunt",
      kind: "adventure",
      label: "Mist Hunt",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      adventureMapId: "adv-a",
    },
    {
      id: "route",
      kind: "adventure",
      label: "Route",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      routeId: "route-a",
    },
  ],
});

const BASE_ACTIVITY = CFG.activities[0]!;
const CFG_NO_MAP: DayActivitiesConfig = {
  activities: [
    {
      id: "nomapless",
      kind: BASE_ACTIVITY.kind,
      label: BASE_ACTIVITY.label,
      segments: BASE_ACTIVITY.segments,
      exclusive: BASE_ACTIVITY.exclusive,
      durationSegments: BASE_ACTIVITY.durationSegments,
      nightMin: BASE_ACTIVITY.nightMin,
      mapSize: BASE_ACTIVITY.mapSize,
      rewards: BASE_ACTIVITY.rewards,
    },
  ],
};

const STORE: AdventureStoreSlice = {
  adventureMaps: {
    maps: [
      { id: "adv-a", locationLabel: "Map A", spawnZones: ["z"] },
      { id: "adv-b", locationLabel: "Map B", spawnZones: [] },
    ],
  },
  adventureRoutes: {
    routes: [
      {
        id: "route-a",
        legs: [
          {
            adventureMapId: "adv-a",
            locationLabel: "Map A Stop",
            objective: "Clear the road",
          },
          { travel: { kind: "cutscene" } },
          { adventureMapId: "adv-b" },
        ],
      },
    ],
  },
  adventureEncounters: {
    encounters: [
      {
        id: "enc-a",
        adventureMapId: "adv-a",
        objective: { kind: "clearGroups" },
        groups: [],
      },
    ],
  },
};

function saveWith(day: SaveDay | undefined): SaveGame {
  const base = createNewSave();
  return {
    ...base,
    player: { ...base.player, hp: 4, hpMax: 20 },
    ...(day ? { day } : {}),
  };
}

describe("resolveAdventureBootstrap", () => {
  it("rejects a save without an active run", () => {
    expect(resolveAdventureBootstrap(saveWith(undefined), STORE, CFG)).toEqual({
      ok: false,
      reason: "No committed outing.",
    });
  });

  it("rejects an unknown activity", () => {
    const save = saveWith({
      segment: "afternoon",
      spent: ["morning"],
      activeRun: { activityId: "ghost" },
    });
    expect(resolveAdventureBootstrap(save, STORE, CFG)).toEqual({
      ok: false,
      reason: "Unknown outing: ghost",
    });
  });

  it("resolves a single-map outing with its encounter and full-heal HP", () => {
    const save = saveWith({
      segment: "afternoon",
      spent: ["morning"],
      activeRun: { activityId: "hunt" },
    });
    const boot = resolveAdventureBootstrap(save, STORE, CFG);
    expect(boot).toMatchObject({
      ok: true,
      activityId: "hunt",
      playerHp: 20,
      playerHpMax: 20,
    });
    if (!boot.ok) throw new Error("expected ok");
    expect(boot.activity.label).toBe("Mist Hunt");
    expect(boot.map.id).toBe("adv-a");
    expect(boot.encounter?.id).toBe("enc-a");
    expect("route" in boot).toBe(false);
  });

  it("resolves route legs, defaulting to the first map leg", () => {
    const first = resolveAdventureBootstrap(
      saveWith({
        segment: "afternoon",
        spent: ["morning"],
        activeRun: { activityId: "route" },
      }),
      STORE,
      CFG,
    );
    expect(first).toMatchObject({
      ok: true,
      route: {
        def: { id: "route-a" },
        legIndex: 0,
        objective: "Clear the road",
      },
      map: { id: "adv-a" },
    });

    const second = resolveAdventureBootstrap(
      saveWith({
        segment: "afternoon",
        spent: ["morning"],
        activeRun: { activityId: "route", routeLeg: 1 },
      }),
      STORE,
      CFG,
    );
    expect(second).toMatchObject({
      ok: true,
      route: { def: { id: "route-a" }, legIndex: 1 },
      map: { id: "adv-b" },
    });
    if (!second.ok) throw new Error("expected ok");
    expect(second.route && "objective" in second.route).toBe(false);
    expect(second.encounter).toBeUndefined();
  });

  it("rejects a missing route, a missing leg, an outing with no map, and a missing map", () => {
    const missingRoute = resolveAdventureBootstrap(
      saveWith({
        segment: "afternoon",
        spent: ["morning"],
        activeRun: { activityId: "route" },
      }),
      { ...STORE, adventureRoutes: { routes: [] } },
      CFG,
    );
    expect(missingRoute).toEqual({
      ok: false,
      reason: "Unknown route: route-a",
    });

    const missingLeg = resolveAdventureBootstrap(
      saveWith({
        segment: "afternoon",
        spent: ["morning"],
        activeRun: { activityId: "route", routeLeg: 4 },
      }),
      STORE,
      CFG,
    );
    expect(missingLeg).toEqual({
      ok: false,
      reason: "Route leg not found: route-a #5",
    });

    const noMap = resolveAdventureBootstrap(
      saveWith({
        segment: "afternoon",
        spent: ["morning"],
        activeRun: { activityId: "nomapless" },
      }),
      STORE,
      CFG_NO_MAP,
    );
    expect(noMap).toEqual({
      ok: false,
      reason: "Outing has no map: nomapless",
    });

    const missingMap = resolveAdventureBootstrap(
      saveWith({
        segment: "afternoon",
        spent: ["morning"],
        activeRun: { activityId: "hunt" },
      }),
      { ...STORE, adventureMaps: { maps: [] } },
      CFG,
    );
    expect(missingMap).toEqual({
      ok: false,
      reason: "Unknown adventure map: adv-a",
    });
  });
});
