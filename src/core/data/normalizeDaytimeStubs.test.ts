import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeAdventureEncounters } from "./normalizeAdventureEncounters";
import { normalizeAdventureMaps } from "./normalizeAdventureMaps";
import { normalizeAdventureRandomEvents } from "./normalizeAdventureRandomEvents";
import { normalizeAdventureRoutes } from "./normalizeAdventureRoutes";
import { normalizeAllies } from "./normalizeAllies";
import { normalizeDayActivities } from "./normalizeDayActivities";
import { normalizeDayDefenseEncounters } from "./normalizeDayDefenseEncounters";
import {
  normalizeDefenseMaps,
  type DefenseMapsFileInput,
} from "./normalizeDefenseMaps";
import { normalizeDayRewardProfiles } from "./normalizeDayRewardProfiles";
import { normalizeDayShops } from "./normalizeDayShops";
import { normalizeNightBuffs } from "./normalizeNightBuffs";
import { normalizePermanents } from "./normalizePermanents";
import { normalizeQuests } from "./normalizeQuests";
import { normalizeTownMaterials } from "./normalizeTownMaterials";

const dataDir = path.join(process.cwd(), "public/data");

function shipped(name: string): unknown {
  return JSON.parse(readFileSync(path.join(dataDir, name), "utf8"));
}

describe("shipped daytime stub files", () => {
  it("normalizes every stub file that Boot loads", () => {
    const maps = normalizeAdventureMaps(shipped("adventure-maps.json"));
    expect(maps.maps.find((m) => m.id === "adv-mist-grove")).toMatchObject({
      id: "adv-mist-grove",
      locationLabel: "Morrow Copse",
      spawnZones: ["north_thicket"],
      ground: "#14231b",
      accent: "#3f6b52",
      artImage: "assets/adventure/mist_hunt_map.webp",
      tileset: "assets/adventure/tilesets/forest.webp",
      propSprites: [
        "assets/adventure/props/mossy_boulder.webp",
        "assets/adventure/props/pine_stump.webp",
      ],
    });
    expect(
      maps.maps.find((m) => m.id === "adv-mist-grove")?.props,
    ).toHaveLength(3);

    const routes = normalizeAdventureRoutes(shipped("adventure_routes.json"));
    expect(
      routes.routes.find((r) => r.id === "route_caravan_escort")?.legs,
    ).toHaveLength(3);

    const encounters = normalizeAdventureEncounters(
      shipped("adventure_encounters.json"),
    );
    expect(
      encounters.encounters.find((e) => e.id === "enc_mist_grove"),
    ).toMatchObject({
      adventureMapId: "adv-mist-grove",
      objective: { kind: "clearGroups" },
      chests: [{ id: "grove_cache" }],
      lootOnComplete: { tableId: "adventure-hunt-t1" },
    });

    const events = normalizeAdventureRandomEvents(
      shipped("adventure_random_events.json"),
    );
    expect(
      normalizeAdventureRandomEvents({
        events: [{ id: "trap_cache", activityId: "mist_hunt" }],
      }).events[0],
    ).toMatchObject({ kind: "cache" });
    expect(
      normalizeAdventureRandomEvents({
        events: [{ id: "grave_shrine", activityId: "mist_hunt" }],
      }).events[0],
    ).toMatchObject({ kind: "shrine" });
    expect(
      normalizeAdventureRandomEvents({
        events: [{ id: "pine_ambush", activityId: "mist_hunt" }],
      }).events[0],
    ).toMatchObject({ kind: "ambush" });
    expect(() =>
      normalizeAdventureRandomEvents({
        events: [{ id: "x", activityId: "mist_hunt", kind: "nope" }],
      }),
    ).toThrow();
    expect(events.events).toEqual(
      expect.arrayContaining([
        {
          id: "ambush",
          activityId: "mist_hunt",
          kind: "ambush",
          enemyId: "skirmisher",
          count: 2,
        },
        {
          id: "shrine_choice",
          activityId: "mist_hunt",
          kind: "shrine",
          buffId: "wall_repair_boost",
        },
        {
          id: "quarry_ambush",
          activityId: "quarry_run",
          kind: "ambush",
          enemyId: "grunt",
          count: 2,
        },
        {
          id: "refugee_ambush",
          activityId: "refugee_column",
          kind: "ambush",
          enemyId: "skirmisher",
          count: 2,
        },
      ]),
    );

    const profiles = normalizeDayRewardProfiles(
      shipped("day_reward_profiles.json"),
    );
    expect(profiles.profiles.map((p) => p.id)).toContain(
      "morning_hunt_standard",
    );

    const quests = normalizeQuests(shipped("quests.json"));
    expect(quests.quests.map((q) => q.id)).toEqual([
      "quest_courier_lost",
      "quest_talent_lecture",
      "quest_pilgrimage_relic",
      "quest_memorial_name",
      "quest_beacon_kindling",
      "quest_caravan_rights",
      "quest_churchyard_tags",
      "quest_refugee_escort",
      "quest_barrow_witness",
      "quest_well_patron",
      "quest_trader_intro_want",
      "quest_smuggler_debt",
      "quest_first_oath",
      "quest_duel_champion",
      "quest_quarry_charter",
      "quest_clinic_sample",
      "quest_hive_fumigation",
      "quest_lost_hamlet_deed",
      "quest_siege_drill",
      "quest_elite_hunter",
      "quest_scout_network",
      "quest_street_raids",
    ]);

    const buffs = normalizeNightBuffs(shipped("night_buffs.json"));
    expect(buffs.buffs.map((b) => b.id)).toContain("wall_repair_boost");

    const materials = normalizeTownMaterials(shipped("town_materials.json"));
    expect(materials.materials.map((m) => m.id)).toEqual([
      "heartwood",
      "stone",
      "mortar",
      "resin",
    ]);

    const allies = normalizeAllies(shipped("allies.json"));
    expect(allies.allies.map((a) => a.id)).toEqual([
      "militia-captain",
      "chapel-medic",
      "snare-setter",
      "squire",
    ]);
    expect(allies.allies.map((a) => a.role)).toEqual([
      "tank",
      "healer",
      "trapper",
      "tank",
    ]);

    const shops = normalizeDayShops(shipped("day_shops.json"));
    expect(shops.shops.map((s) => s.id)).toContain("shop-itinerant");

    const permanents = normalizePermanents(shipped("permanents.json"));
    expect(permanents.permanents.map((p) => p.id)).toContain("relic_slot");

    const activities = normalizeDayActivities(shipped("day_activities.json"));
    const questsForPermanents = normalizeQuests(shipped("quests.json"));
    const granted = [
      ...activities.activities.flatMap((a) => a.rewards),
      ...questsForPermanents.quests.flatMap((quest) =>
        quest.steps.flatMap((step) => step.rewards),
      ),
    ].flatMap((r) =>
      r.kind === "permanentUpgrade" && r.upgradeId ? [r.upgradeId] : [],
    );
    expect([...new Set(granted)].sort()).toEqual(
      permanents.permanents.map((p) => p.id).sort(),
    );
  });
});

describe("shipped talent point content", () => {
  it("grants talent points from activities and quest rewards", () => {
    const activities = normalizeDayActivities(shipped("day_activities.json"));
    const quests = normalizeQuests(shipped("quests.json"));
    const talentActivities = activities.activities
      .filter((a) => a.rewards.some((r) => r.kind === "talentPoint"))
      .map((a) => a.id);
    expect(talentActivities).toEqual([
      "talent_lecture",
      "evening_vigil",
      "pilgrimage_loop",
    ]);
    for (const id of ["talent_lecture", "evening_vigil", "pilgrimage_loop"]) {
      const activity = activities.activities.find((a) => a.id === id)!;
      expect(activity.rewards).toContainEqual({
        kind: "talentPoint",
        amount: 1,
      });
    }
    for (const id of ["quest_talent_lecture", "quest_pilgrimage_relic"]) {
      const quest = quests.quests.find((q) => q.id === id)!;
      const rewards = quest.steps.flatMap((step) => step.rewards);
      expect(rewards).toContainEqual({ kind: "talentPoint", amount: 1 });
    }
  });
});

describe("normalizeAdventureMaps", () => {
  it("dedupes spawn zones and rejects duplicate ids", () => {
    const cfg = normalizeAdventureMaps({
      maps: [
        {
          id: "adv-test",
          locationLabel: "Test",
          spawnZones: ["z", "z"],
        },
      ],
    });
    expect(cfg.maps[0]!.spawnZones).toEqual(["z"]);

    expect(() =>
      normalizeAdventureMaps({
        maps: [
          { id: "a", locationLabel: "A", spawnZones: [] },
          { id: "a", locationLabel: "B", spawnZones: [] },
        ],
      }),
    ).toThrow(/Duplicate id "a"/);
  });

  it("parses stage layout, colours and backdrop art", () => {
    const cfg = normalizeAdventureMaps({
      maps: [
        {
          id: "adv-full",
          locationLabel: "Full",
          spawnZones: ["north"],
          zonePositions: { north: { x: 0.5, y: 0.1 } },
          playerStart: { x: 0.2, y: 0.8 },
          props: [{ x: 0.5, y: 0.5, w: 0.1, h: 0.2 }],
          ground: "#102030",
          accent: "#A0B0C0",
          artImage: "assets/adventure/full.webp",
          tileset: "assets/adventure/tilesets/forest.webp",
          propSprites: ["assets/adventure/props/mossy_boulder.webp"],
        },
      ],
    });
    expect(cfg.maps[0]).toEqual({
      id: "adv-full",
      locationLabel: "Full",
      spawnZones: ["north"],
      zonePositions: { north: { x: 0.5, y: 0.1 } },
      playerStart: { x: 0.2, y: 0.8 },
      props: [{ x: 0.5, y: 0.5, w: 0.1, h: 0.2 }],
      ground: "#102030",
      accent: "#A0B0C0",
      artImage: "assets/adventure/full.webp",
      tileset: "assets/adventure/tilesets/forest.webp",
      propSprites: ["assets/adventure/props/mossy_boulder.webp"],
    });
  });

  it("rejects malformed layout fields", () => {
    const base = {
      id: "adv-bad",
      locationLabel: "Bad",
      spawnZones: ["north"],
    };
    const run = (over: Record<string, unknown>) =>
      normalizeAdventureMaps({ maps: [{ ...base, ...over }] });

    expect(() => run({ playerStart: { x: 1.2, y: 0.5 } })).toThrow(
      /0\.\.1 fraction/,
    );
    expect(() => run({ zonePositions: { south: { x: 0.5, y: 0.5 } } })).toThrow(
      /Unknown spawn zone "south"/,
    );
    expect(() => run({ props: [{ x: 0.5, y: 0.5, w: 0, h: 0.1 }] })).toThrow(
      /positive prop size/,
    );
    expect(() => run({ props: [{ x: 0.05, y: 0.5, w: 0.2, h: 0.1 }] })).toThrow(
      /stay inside the stage/,
    );
    expect(() => run({ ground: "green" })).toThrow(/#rrggbb colour/);
    expect(() => run({ accent: "#12345" })).toThrow(/#rrggbb colour/);
    expect(() => run({ trailWidth: 0.2 })).toThrow(/trailWidth 0\.4\.\.1\.5/);
    expect(() => run({ trailWidth: 2 })).toThrow(/trailWidth 0\.4\.\.1\.5/);
    expect(run({ trailWidth: 0.75 }).maps[0]!.trailWidth).toBe(0.75);
    expect(() =>
      run({ buildingBlocks: [{ col: -1, row: 0, cols: 2, rows: 2 }] }),
    ).toThrow(/non-negative integer/);
    expect(() =>
      run({ buildingBlocks: [{ col: 0, row: 0, cols: 0, rows: 2 }] }),
    ).toThrow(/non-negative integer/);
    expect(
      run({ buildingBlocks: [{ col: 1, row: 2, cols: 3, rows: 4 }] }).maps[0]!
        .buildingBlocks,
    ).toEqual([{ col: 1, row: 2, cols: 3, rows: 4 }]);
  });
});

describe("normalizeAdventureRoutes", () => {
  const mapLeg = { adventureMapId: "adv-a" };
  const travel = { travel: { kind: "cutscene" } };
  const run = (legs: unknown[]) =>
    normalizeAdventureRoutes({
      routes: [{ id: "route_test", legs }],
    });

  it("defaults travel kind to cutscene and omits absent labels", () => {
    const cfg = normalizeAdventureRoutes({
      routes: [
        {
          id: "route_test",
          legs: [mapLeg, { travel: {} }, { adventureMapId: "adv-b" }],
        },
      ],
    });
    expect(cfg.routes[0]).toEqual({
      id: "route_test",
      legs: [
        { adventureMapId: "adv-a" },
        { travel: { kind: "cutscene" } },
        { adventureMapId: "adv-b" },
      ],
    });
  });

  it("rejects bad leg order, missing map ids and invalid travel kinds", () => {
    expect(() => run([])).toThrow(/Expected at least one entry/);
    expect(() => run([travel, mapLeg])).toThrow(
      /must start with a map and alternate/,
    );
    expect(() => run([mapLeg, mapLeg])).toThrow(
      /must start with a map and alternate/,
    );
    expect(() => run([mapLeg, travel])).toThrow(
      /Route must end with a map leg/,
    );
    expect(() => run([{}, mapLeg])).toThrow(
      /Missing or invalid string at .*adventureMapId/,
    );
    expect(() => run([mapLeg, { travel: { kind: "warp" } }, mapLeg])).toThrow(
      /Invalid value at adventure_routes\.routes\[0\]\.legs\[1\]\.travel\.kind/,
    );
  });
});

describe("normalizeAdventureEncounters", () => {
  it("normalizes interaction points and rejects out-of-range fractions", () => {
    const row = (interactionPoints: unknown) => ({
      encounters: [
        {
          id: "enc_inline",
          adventureMapId: "adv-inline",
          objective: { kind: "clearGroups" },
          groups: [],
          interactionPoints,
        },
      ],
    });
    const cfg = normalizeAdventureEncounters(
      row({
        postsLit: { x: 0.5, y: 0.25, label: "Light the posts" },
        cache: { x: 0, y: 1 },
      }),
    );
    expect(cfg.encounters[0]!.interactionPoints).toEqual({
      postsLit: { x: 0.5, y: 0.25, label: "Light the posts" },
      cache: { x: 0, y: 1 },
    });
    expect(() =>
      normalizeAdventureEncounters(row({ cache: { x: 1.5, y: 0.2 } })),
    ).toThrow(/0\.\.1 fraction/);
  });

  it("normalizes optional group, chest and loot fields", () => {
    const cfg = normalizeAdventureEncounters({
      encounters: [
        {
          id: "enc_test",
          adventureMapId: "adv-a",
          objective: { kind: "clearGroups" },
          groups: [
            {
              atSec: 0,
              enemyId: "grunt",
              count: 1,
              spawn: { zone: "z" },
              trigger: "t",
              elite: { hpMul: 1.5 },
            },
            {
              atSec: 0,
              enemyId: "ward",
              elite: { affix: "thorn" },
            },
          ],
          chests: [
            {
              id: "c1",
              loot: { tableId: "t1", rolls: 1, level: 1 },
            },
          ],
        },
        {
          id: "enc_boss",
          adventureMapId: "adv-a",
          objective: { kind: "boss", bossEnemyId: "shaman" },
          groups: [],
          lootOnComplete: { tableId: "t2", rolls: 2, level: 3 },
        },
        {
          id: "enc_route",
          adventureMapId: "adv-a",
          objective: {
            kind: "escortHp",
            escortHp: 40,
            exitZone: "gate",
            durationSec: 90,
            interactables: ["lever", "lever"],
          },
          groups: [],
        },
      ],
    });
    expect(cfg.encounters[0]!.groups[0]).toEqual({
      atSec: 0,
      enemyId: "grunt",
      count: 1,
      spawn: { zone: "z" },
      trigger: "t",
      elite: { hpMul: 1.5 },
    });
    expect(cfg.encounters[0]!.groups[1]).toEqual({
      atSec: 0,
      enemyId: "ward",
      elite: { affix: "thorn" },
    });
    expect(cfg.encounters[1]).toEqual({
      id: "enc_boss",
      adventureMapId: "adv-a",
      objective: { kind: "boss", bossEnemyId: "shaman" },
      groups: [],
      lootOnComplete: { tableId: "t2", rolls: 2, level: 3 },
    });
    expect(cfg.encounters[2]!.objective).toEqual({
      kind: "escortHp",
      escortHp: 40,
      exitZone: "gate",
      durationSec: 90,
      interactables: ["lever"],
    });
  });

  it("rejects objectives missing their required parameters", () => {
    const run = (objective: Record<string, unknown>) => () =>
      normalizeAdventureEncounters({
        encounters: [
          {
            id: "enc_test",
            adventureMapId: "adv-a",
            objective,
            groups: [],
          },
        ],
      });
    expect(run({ kind: "boss" })).toThrow(/A boss objective needs bossEnemyId/);
    expect(run({ kind: "reachExit" })).toThrow(
      /A reachExit objective needs exitZone/,
    );
    expect(run({ kind: "escortHp", exitZone: "gate" })).toThrow(
      /An escortHp objective needs escortHp/,
    );
    expect(run({ kind: "escortHp", escortHp: 10 })).toThrow(
      /An escortHp objective needs exitZone or durationSec/,
    );
    expect(run({ kind: "surviveSec" })).toThrow(
      /A surviveSec objective needs durationSec/,
    );
  });
});

describe("normalizeDayRewardProfiles", () => {
  it("accepts empty rewards and rejects inverted bands", () => {
    const cfg = normalizeDayRewardProfiles({
      profiles: [
        {
          id: "p1",
          bands: [{ nightMin: 1, nightMax: 1, rewards: [] }],
        },
      ],
    });
    expect(cfg.profiles[0]!.bands[0]!.rewards).toEqual([]);

    expect(() =>
      normalizeDayRewardProfiles({
        profiles: [
          {
            id: "p1",
            bands: [{ nightMin: 5, nightMax: 4, rewards: [] }],
          },
        ],
      }),
    ).toThrow(/nightMax must be >= nightMin/);
  });
});

describe("normalizeQuests", () => {
  it("normalizes optional fields, expiresAtNight and dedupes id lists", () => {
    const cfg = normalizeQuests({
      quests: [
        {
          id: "quest_test",
          label: "Test",
          giver: "evening_board",
          nightMin: 2,
          expiresAtNight: 5,
          expiresOnAbandon: true,
          prerequisiteQuestIds: ["q0", "q0"],
          requiresFlags: [],
          chainId: "chain_trade",
          chainRole: "short",
          activate: "side",
          steps: [
            {
              id: "s1",
              kind: "completeActivity",
              activityId: "mist_hunt",
              rewards: [],
            },
          ],
        },
      ],
    });
    expect(cfg.quests[0]).toEqual({
      id: "quest_test",
      label: "Test",
      giver: "evening_board",
      nightMin: 2,
      expiresAtNight: 5,
      expiresOnAbandon: true,
      prerequisiteQuestIds: ["q0"],
      requiresFlags: [],
      chainId: "chain_trade",
      chainRole: "short",
      activate: "side",
      steps: [
        {
          id: "s1",
          kind: "completeActivity",
          activityId: "mist_hunt",
          rewards: [],
        },
      ],
    });
  });

  it("rejects bad windows, expiry and completeActivity steps", () => {
    const base = {
      id: "quest_test",
      label: "Test",
      giver: "evening_board",
      nightMin: 2,
      expiresAfterNights: 4,
      prerequisiteQuestIds: [],
      requiresFlags: [],
      activate: "side",
      steps: [{ id: "s1", kind: "eveningTurnIn", rewards: [] }],
    };
    const run = (quests: unknown[]) => normalizeQuests({ quests });

    expect(() => run([{ ...base, nightMax: 1 }])).toThrow(
      /nightMax must be >= nightMin/,
    );
    expect(() => run([{ ...base, expiresAfterNights: undefined }])).toThrow(
      /exactly one of expiresAfterNights or expiresAtNight/,
    );
    expect(() => run([{ ...base, expiresAtNight: 6 }])).toThrow(
      /exactly one of expiresAfterNights or expiresAtNight/,
    );
    expect(() =>
      run([
        {
          ...base,
          steps: [{ id: "s1", kind: "completeActivity", rewards: [] }],
        },
      ]),
    ).toThrow(/A completeActivity step needs activityId/);
    expect(() =>
      run([
        {
          ...base,
          steps: [{ id: "s1", kind: "deliverItem", rewards: [] }],
        },
      ]),
    ).toThrow(/A deliverItem step needs itemId/);
    expect(() =>
      run([
        {
          ...base,
          steps: [{ id: "s1", kind: "deliverMaterial", rewards: [] }],
        },
      ]),
    ).toThrow(/A deliverMaterial step needs materialId and qty/);
    expect(() =>
      run([
        {
          ...base,
          steps: [{ id: "s1", kind: "collectFlag", rewards: [] }],
        },
      ]),
    ).toThrow(/A collectFlag step needs flagId/);
  });

  it("keeps itemId on deliverItem steps", () => {
    const cfg = normalizeQuests({
      quests: [
        {
          id: "quest_test",
          label: "Test",
          giver: "evening_board",
          nightMin: 2,
          expiresAtNight: 5,
          prerequisiteQuestIds: [],
          requiresFlags: [],
          activate: "side",
          steps: [
            {
              id: "s1",
              kind: "deliverItem",
              itemId: "unique_barrow_relic",
              rewards: [],
            },
          ],
        },
      ],
    });
    expect(cfg.quests[0]?.steps[0]).toEqual({
      id: "s1",
      kind: "deliverItem",
      itemId: "unique_barrow_relic",
      rewards: [],
    });
  });
});

describe("shipped adventure route activities", () => {
  it("points a day activity at every route and gives every leg map an encounter", () => {
    const routes = normalizeAdventureRoutes(shipped("adventure_routes.json"));
    const activities = normalizeDayActivities(shipped("day_activities.json"));
    const encounters = normalizeAdventureEncounters(
      shipped("adventure_encounters.json"),
    );
    const encounterMaps = new Set(
      encounters.encounters.map((encounter) => encounter.adventureMapId),
    );
    const activityRoutes = new Set(
      activities.activities
        .map((activity) => activity.routeId)
        .filter((routeId): routeId is string => routeId !== undefined),
    );
    for (const route of routes.routes) {
      expect(
        activityRoutes.has(route.id),
        `no activity reaches ${route.id}`,
      ).toBe(true);
      for (const leg of route.legs) {
        if (!("adventureMapId" in leg)) continue;
        const mapId = leg.adventureMapId;
        expect(encounterMaps.has(mapId), `no encounter on ${mapId}`).toBe(true);
      }
    }

    const byId = new Map(
      activities.activities.map((activity) => [activity.id, activity]),
    );
    const expected = [
      ["caravan_escort", "route_caravan_escort", "afternoon", 2],
      ["smugglers_crawl", "route_smuggler_crawl", "afternoon", 2],
      ["burn_the_hive", "route_hive_burn", "morning", 3],
      ["lost_settlement", "route_cinderford", "morning", 3],
      ["pilgrimage_loop", "route_pilgrimage", "morning", 3],
    ] as const;
    for (const [id, routeId, segment, duration] of expected) {
      expect(byId.get(id), id).toMatchObject({
        kind: "adventure",
        routeId,
        segments: [segment],
        durationSegments: duration,
      });
      expect(byId.get(id)?.rewards.length, id).toBeGreaterThan(0);
    }
  });
});

describe("shipped defense day activities", () => {
  it("points every defense row at a shipped map and encounter", () => {
    const activities = normalizeDayActivities(shipped("day_activities.json"));
    const maps = normalizeDefenseMaps(
      shipped("defense-maps.json") as DefenseMapsFileInput,
    );
    const encounters = normalizeDayDefenseEncounters(
      shipped("day_defense_encounters.json"),
    );
    const mapIds = new Set(maps.maps.map((map) => map.id));
    const encounterIds = new Set(encounters.encounters.map((row) => row.id));
    const defense = activities.activities.filter(
      (row) => row.kind === "defense",
    );
    expect(defense.map((row) => row.id)).toEqual(
      expect.arrayContaining(["reverse_siege", "reverse_siege_press"]),
    );
    for (const activity of defense) {
      expect(activity.defenseMapId, activity.id).toBeDefined();
      expect(activity.defenseEncounterId, activity.id).toBeDefined();
      expect(
        mapIds.has(activity.defenseMapId!),
        `${activity.id} uses unknown map ${activity.defenseMapId}`,
      ).toBe(true);
      expect(
        encounterIds.has(activity.defenseEncounterId!),
        `${activity.id} uses unknown encounter ${activity.defenseEncounterId}`,
      ).toBe(true);
      const map = maps.maps.find((row) => row.id === activity.defenseMapId);
      expect(map?.gameplay?.noWall, activity.id).toBe(true);
    }
    const raid = activities.activities.find(
      (row) => row.id === "reverse_siege",
    );
    expect(raid).toMatchObject({
      kind: "defense",
      label: "Reverse siege (L)",
      segments: ["afternoon"],
      durationSegments: 2,
      mapSize: "medium",
      defenseMapId: "town-market-street",
      defenseEncounterId: "reverse_siege_raid",
    });
    expect(raid?.rewards.length).toBeGreaterThan(0);
    const press = activities.activities.find(
      (row) => row.id === "reverse_siege_press",
    );
    expect(press).toMatchObject({
      kind: "defense",
      label: "Street press (XL)",
      segments: ["afternoon"],
      durationSegments: 2,
      nightMin: 10,
      mapSize: "large",
      defenseMapId: "town-lantern-lane",
      defenseEncounterId: "reverse_siege_press",
    });
    expect(press?.rewards.length).toBeGreaterThan(0);
    const pressWave = encounters.encounters.find(
      (row) => row.id === "reverse_siege_press",
    );
    const raidWave = encounters.encounters.find(
      (row) => row.id === "reverse_siege_raid",
    );
    const bodyCount = (groups: { count: number }[] | undefined) =>
      (groups ?? []).reduce((sum, group) => sum + group.count, 0);
    expect(bodyCount(pressWave?.wave.groups)).toBeGreaterThan(
      bodyCount(raidWave?.wave.groups),
    );
  });
});

describe("shipped single-map activities", () => {
  it("points every single-map activity at a shipped map with an encounter", () => {
    const maps = normalizeAdventureMaps(shipped("adventure-maps.json"));
    const activities = normalizeDayActivities(shipped("day_activities.json"));
    const encounters = normalizeAdventureEncounters(
      shipped("adventure_encounters.json"),
    );
    const mapIds = new Set(maps.maps.map((map) => map.id));
    const encounterMaps = new Set(
      encounters.encounters.map((encounter) => encounter.adventureMapId),
    );
    for (const activity of activities.activities) {
      const mapId = activity.adventureMapId;
      if (mapId === undefined) continue;
      expect(
        mapIds.has(mapId),
        `${activity.id} uses unknown map ${mapId}`,
      ).toBe(true);
      expect(
        encounterMaps.has(mapId),
        `no encounter on ${mapId} (${activity.id})`,
      ).toBe(true);
    }

    const byId = new Map(
      activities.activities.map((activity) => [activity.id, activity]),
    );
    const expected = [
      ["heartwood_cutting", "adv-pine-edge", "morning", 1, "small", 3, 14],
      ["grave_plot_survey", "adv-churchyard", "morning", 1, "tiny", 8, 18],
      ["quarry_run", "adv-quarry-pit", "afternoon", 2, "medium", 5, 16],
      ["duelling_pit", "adv-pit-circle", "afternoon", 1, "tiny", 10, 22],
      [
        "witching_hour_delve",
        "adv-witching-crypt",
        "evening",
        1,
        "small",
        10,
        18,
      ],
      [
        "siege_rehearsal",
        "adv-rehearsal-field",
        "morning",
        3,
        "xlarge",
        10,
        18,
      ],
    ] as const;
    for (const [id, mapId, segment, duration, mapSize, min, max] of expected) {
      expect(byId.get(id), id).toMatchObject({
        kind: "adventure",
        adventureMapId: mapId,
        segments: [segment],
        durationSegments: duration,
        mapSize,
        nightMin: min,
        nightMax: max,
      });
      expect(byId.get(id)?.rewards.length, id).toBeGreaterThan(0);
    }
  });
});

describe("shipped adventure map layouts and encounters", () => {
  it("gives every map stage layout and a point for each spawn zone", () => {
    const maps = normalizeAdventureMaps(shipped("adventure-maps.json"));
    for (const map of maps.maps) {
      expect(map.props?.length, map.id).toBeGreaterThan(0);
      expect(map.playerStart, map.id).toBeDefined();
      expect(map.ground, map.id).toMatch(/^#[0-9a-f]{6}$/i);
      expect(map.accent, map.id).toMatch(/^#[0-9a-f]{6}$/i);
      for (const zone of map.spawnZones) {
        expect(map.zonePositions?.[zone], `${map.id}.${zone}`).toBeDefined();
      }
    }
  });

  it("points each backdrop at a distinct existing image", () => {
    const maps = normalizeAdventureMaps(shipped("adventure-maps.json"));
    expect(maps.maps).toHaveLength(23);
    expect(new Set(maps.maps.map((map) => map.artImage)).size).toBe(
      maps.maps.length,
    );
    for (const map of maps.maps) {
      expect(map.artImage, map.id).toMatch(
        /^assets\/adventure\/[a-z0-9_]+\.webp$/,
      );
      const file = path.join(process.cwd(), "public", map.artImage!);
      expect(existsSync(file), `${map.id}: ${map.artImage}`).toBe(true);
      expect(map.tileset, map.id).toMatch(
        /^assets\/adventure\/tilesets\/[a-z0-9_]+\.webp$/,
      );
      const tsFile = path.join(process.cwd(), "public", map.tileset!);
      expect(existsSync(tsFile), `${map.id}: ${map.tileset}`).toBe(true);
      expect(map.propSprites?.length, map.id).toBeGreaterThan(0);
      for (const prop of map.propSprites ?? []) {
        expect(prop, map.id).toMatch(
          /^assets\/adventure\/props\/[a-z0-9_]+\.webp$/,
        );
        const propFile = path.join(process.cwd(), "public", prop);
        expect(existsSync(propFile), `${map.id}: ${prop}`).toBe(true);
      }
    }
  });

  it("uses all objective kinds, valid zones and non-empty groups", () => {
    const maps = normalizeAdventureMaps(shipped("adventure-maps.json"));
    const encounters = normalizeAdventureEncounters(
      shipped("adventure_encounters.json"),
    );
    const byMap = new Map(maps.maps.map((map) => [map.id, map]));
    const kinds = new Set<string>();
    for (const encounter of encounters.encounters) {
      kinds.add(encounter.objective.kind);
      expect(encounter.groups.length, encounter.id).toBeGreaterThan(0);
      const map = byMap.get(encounter.adventureMapId);
      expect(map, encounter.id).toBeDefined();
      const zones = new Set(map!.spawnZones);
      for (const group of encounter.groups) {
        if (group.spawn) {
          expect(
            zones.has(group.spawn.zone),
            `${encounter.id}: ${group.spawn.zone}`,
          ).toBe(true);
        }
      }
      if (encounter.objective.exitZone) {
        expect(zones.has(encounter.objective.exitZone), encounter.id).toBe(
          true,
        );
      }
    }
    expect([...kinds].sort()).toEqual([
      "boss",
      "clearGroups",
      "escortHp",
      "interact",
      "reachExit",
      "surviveSec",
    ]);
  });
});

describe("normalizeDayShops", () => {
  it("dedupes shop segments and defaults optional fields", () => {
    const cfg = normalizeDayShops({
      shops: [
        {
          id: "shop-test",
          unlock: "quest_test",
          segments: ["morning", "morning"],
          stock: [
            { kind: "item", baseId: "copper_ring" },
            { kind: "consumable", id: "healing_potion", qty: 2 },
          ],
        },
      ],
    });
    expect(cfg.shops[0]).toMatchObject({
      title: "shop-test",
      priceMulPct: 100,
      segments: ["morning"],
      stock: [
        { kind: "item", baseId: "copper_ring", qty: 1 },
        { kind: "consumable", id: "healing_potion", qty: 2 },
      ],
    });
  });
});

describe("adventure map size and trails", () => {
  const base = {
    id: "adv-fixture",
    locationLabel: "Fixture",
    spawnZones: ["north"],
  };
  it("preserves layout coordinates from the supplied map", () => {
    const layout = {
      zonePositions: { north: { x: 0.7, y: 0.2 } },
      playerStart: { x: 0.2, y: 0.8 },
    };
    const maps = normalizeAdventureMaps({
      maps: [
        {
          ...base,
          zonePositions: layout.zonePositions,
          playerStart: layout.playerStart,
        },
      ],
    });
    expect(maps.maps[0]).toMatchObject(layout);
  });
  it("accepts tile size and trail polylines", () => {
    const maps = normalizeAdventureMaps({
      maps: [
        {
          ...base,
          size: { cols: 20, rows: 24 },
          trails: [
            [
              { x: 0.1, y: 0.8 },
              { x: 0.5, y: 0.2 },
            ],
          ],
        },
      ],
    });
    expect(maps.maps[0]?.size).toEqual({ cols: 20, rows: 24 });
    expect(maps.maps[0]?.trails?.[0]).toHaveLength(2);
  });
  it("rejects invalid sizes and short trails", () => {
    expect(() =>
      normalizeAdventureMaps({
        maps: [{ ...base, size: { cols: 4, rows: 20 } }],
      }),
    ).toThrow(/tile size/);
    expect(() =>
      normalizeAdventureMaps({
        maps: [{ ...base, size: { cols: 20.5, rows: 20 } }],
      }),
    ).toThrow(/tile size/);
    expect(() =>
      normalizeAdventureMaps({
        maps: [{ ...base, size: { cols: 100, rows: 20 } }],
      }),
    ).toThrow(/tile size/);
    expect(() =>
      normalizeAdventureMaps({
        maps: [{ ...base, size: { cols: 20, rows: 4 } }],
      }),
    ).toThrow(/tile size/);
    expect(() =>
      normalizeAdventureMaps({
        maps: [{ ...base, size: { cols: 20, rows: 100 } }],
      }),
    ).toThrow(/tile size/);
    expect(() =>
      normalizeAdventureMaps({
        maps: [{ ...base, trails: [[{ x: 0.2, y: 0.2 }]] }],
      }),
    ).toThrow(/at least two/);
  });
});
