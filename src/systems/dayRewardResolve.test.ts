import { describe, expect, it } from "vitest";
import { normalizeDayActivities } from "../core/data/normalizeDayActivities";
import { normalizeDayRewardProfiles } from "../core/data/normalizeDayRewardProfiles";
import { resolveActivityRewards } from "./dayRewardResolve";

const ACTIVITIES = normalizeDayActivities({
  activities: [
    {
      id: "hunt",
      kind: "adventure",
      label: "Hunt",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "small",
      adventureMapId: "adv-a",
      rewardsProfile: "morning_hunt_standard",
      rewards: [
        { kind: "gold", amountNightScale: 25 },
        { kind: "loot", tableId: "hunt-t1", rolls: 1 },
      ],
    },
    {
      id: "delve",
      kind: "adventure",
      label: "Delve",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 3,
      nightMin: 12,
      mapSize: "large",
      routeId: "route-a",
      rewardsProfile: "whole_day_delve",
      rewards: [
        { kind: "loot", tableId: "delve", rolls: 1 },
        { kind: "permanentUpgrade", upgradeId: "relic_slot" },
        { kind: "unlockShop", shopId: "shop-ruin" },
      ],
    },
    {
      id: "plain",
      kind: "menu",
      label: "Plain",
      segments: ["morning"],
      exclusive: true,
      durationSegments: 1,
      nightMin: 1,
      mapSize: "none",
      rewards: [{ kind: "gold", amount: 5 }],
    },
  ],
});

const PROFILES = normalizeDayRewardProfiles({
  profiles: [
    {
      id: "morning_hunt_standard",
      bands: [
        {
          nightMin: 1,
          nightMax: 8,
          rewards: [
            { kind: "gold", amountNightScale: 20 },
            { kind: "loot", tableId: "hunt-t1", rolls: 1 },
          ],
        },
        {
          nightMin: 9,
          nightMax: 16,
          rewards: [
            { kind: "gold", amountNightScale: 35 },
            { kind: "loot", tableId: "hunt-t2", rolls: 1 },
          ],
        },
      ],
    },
    {
      id: "whole_day_delve",
      bands: [
        {
          nightMin: 12,
          nightMax: 20,
          rewards: [
            { kind: "loot", tableId: "delve", rolls: 2 },
            { kind: "permanentUpgrade" },
          ],
        },
      ],
    },
  ],
});

describe("resolveActivityRewards", () => {
  it("uses the activity rewards when no profile is named", () => {
    const plain = ACTIVITIES.activities.find((row) => row.id === "plain")!;
    expect(resolveActivityRewards(plain, 4, PROFILES)).toEqual(plain.rewards);
  });

  it("replaces matching kinds with the night band and keeps other kinds", () => {
    const hunt = ACTIVITIES.activities.find((row) => row.id === "hunt")!;
    expect(resolveActivityRewards(hunt, 4, PROFILES)).toEqual([
      { kind: "gold", amountNightScale: 20 },
      { kind: "loot", tableId: "hunt-t1", rolls: 1 },
    ]);
    expect(resolveActivityRewards(hunt, 9, PROFILES)).toEqual([
      { kind: "gold", amountNightScale: 35 },
      { kind: "loot", tableId: "hunt-t2", rolls: 1 },
    ]);
    const delve = ACTIVITIES.activities.find((row) => row.id === "delve")!;
    expect(resolveActivityRewards(delve, 12, PROFILES)).toEqual([
      { kind: "loot", tableId: "delve", rolls: 2 },
      { kind: "permanentUpgrade", upgradeId: "relic_slot" },
      { kind: "unlockShop", shopId: "shop-ruin" },
    ]);
  });

  it("keeps a permanent band line that names an upgrade", () => {
    const delve = ACTIVITIES.activities.find((row) => row.id === "delve")!;
    const profiles = normalizeDayRewardProfiles({
      profiles: [
        {
          id: "whole_day_delve",
          bands: [
            {
              nightMin: 12,
              nightMax: 20,
              rewards: [
                { kind: "permanentUpgrade", upgradeId: "relic_slot" },
                { kind: "permanentUpgrade", upgradeId: "" },
              ],
            },
          ],
        },
      ],
    });
    expect(resolveActivityRewards(delve, 12, profiles)).toEqual([
      { kind: "permanentUpgrade", upgradeId: "relic_slot" },
      { kind: "loot", tableId: "delve", rolls: 1 },
      { kind: "unlockShop", shopId: "shop-ruin" },
    ]);
  });

  it("falls back when the profile or band is missing", () => {
    const hunt = ACTIVITIES.activities.find((row) => row.id === "hunt")!;
    expect(resolveActivityRewards(hunt, 4, { profiles: [] })).toEqual(
      hunt.rewards,
    );
    expect(resolveActivityRewards(hunt, 20, PROFILES)).toEqual(hunt.rewards);
  });
});
