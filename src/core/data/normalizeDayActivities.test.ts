import { describe, expect, it } from "vitest";
import { normalizeDayActivities } from "./normalizeDayActivities";

const row = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "well_blessing",
  kind: "menu",
  label: "Well Blessing",
  segments: ["morning"],
  exclusive: true,
  durationSegments: 1,
  nightMin: 2,
  mapSize: "none",
  ...over,
});

const normalize = (rows: unknown[]) =>
  normalizeDayActivities({ activities: rows });

const bad = (rows: unknown[], pattern: RegExp) =>
  expect(() => normalize(rows)).toThrow(pattern);

describe("normalizeDayActivities", () => {
  it("normalizes a full row and drops duplicate segments and flag ids", () => {
    const cfg = normalize([
      row({
        id: "mist_hunt",
        kind: "adventure",
        label: "Mist Hunt",
        segments: ["morning", "morning", "afternoon"],
        exclusive: false,
        durationSegments: 2,
        nightMin: 2,
        nightMax: 9,
        mapSize: "small",
        adventureMapId: "adv-mist-grove",
        routeId: "route_road",
        requiresAreaId: "west_debt_road",
        rewardsProfile: "weapons",
        rewards: [
          { kind: "gold", amount: 20 },
          { kind: "nightBuff", buffId: "wall_repair_boost" },
        ],
        cooldownNights: 3,
        setsFlagOnComplete: "mist_done",
        flags: { requiresAll: ["a", "a"], requiresAny: ["b", "b"] },
      }),
    ]);
    expect(cfg.activities).toEqual([
      {
        id: "mist_hunt",
        kind: "adventure",
        label: "Mist Hunt",
        segments: ["morning", "afternoon"],
        exclusive: false,
        durationSegments: 2,
        nightMin: 2,
        nightMax: 9,
        mapSize: "small",
        adventureMapId: "adv-mist-grove",
        routeId: "route_road",
        requiresAreaId: "west_debt_road",
        rewardsProfile: "weapons",
        rewards: [
          { kind: "gold", amount: 20 },
          { kind: "nightBuff", buffId: "wall_repair_boost" },
        ],
        cooldownNights: 3,
        setsFlagOnComplete: "mist_done",
        flags: { requiresAll: ["a"], requiresAny: ["b"] },
      },
    ]);
  });

  it("defaults exclusive to false and rewards to empty, and omits absent options", () => {
    const cfg = normalize([
      {
        id: "scout_report",
        kind: "meta",
        label: "Scout Report",
        segments: ["morning"],
        durationSegments: 0,
        nightMin: 6,
        mapSize: "none",
      },
    ]);
    expect(cfg.activities[0]).toEqual({
      id: "scout_report",
      kind: "meta",
      label: "Scout Report",
      segments: ["morning"],
      exclusive: false,
      durationSegments: 0,
      nightMin: 6,
      mapSize: "none",
      rewards: [],
    });
    expect("nightMax" in cfg.activities[0]!).toBe(false);
    expect("requiresAreaId" in cfg.activities[0]!).toBe(false);
    expect("flags" in cfg.activities[0]!).toBe(false);
  });

  it("accepts a whole-day menu and a whole-day large/xlarge adventure", () => {
    const cfg = normalize([
      row({
        id: "festival",
        kind: "menu",
        durationSegments: 3,
        mapSize: "none",
      }),
      row({
        id: "barrow_whole",
        kind: "adventure",
        durationSegments: 3,
        mapSize: "large",
        routeId: "barrow",
      }),
      row({
        id: "barrow_xl",
        kind: "meta",
        durationSegments: 3,
        mapSize: "xlarge",
      }),
    ]);
    expect(cfg.activities.map((a) => a.durationSegments)).toEqual([3, 3, 3]);
  });

  it("accepts flags with only requiresAll, only requiresAny, or only unknown flags", () => {
    const cfg = normalize([
      row({
        id: "a",
        segments: ["morning", "afternoon"],
        exclusive: false,
        flags: { requiresAll: ["x"] },
      }),
      row({
        id: "b",
        segments: ["morning", "afternoon"],
        exclusive: false,
        flags: { requiresAny: ["y"] },
      }),
      row({
        id: "c",
        segments: ["morning", "afternoon"],
        exclusive: false,
        flags: {},
      }),
    ]);
    expect(cfg.activities[0]!.flags).toEqual({ requiresAll: ["x"] });
    expect(cfg.activities[1]!.flags).toEqual({ requiresAny: ["y"] });
    expect(cfg.activities[2]!.flags).toBeUndefined();
  });

  it("accepts town and shopSession with no map and adventure by route", () => {
    const cfg = normalize([
      row({ id: "t", kind: "town" }),
      row({ id: "s", kind: "shopSession" }),
      row({
        id: "r",
        kind: "adventure",
        mapSize: "tiny",
        routeId: "salt_road",
      }),
    ]);
    expect(cfg.activities.map((a) => a.kind)).toEqual([
      "town",
      "shopSession",
      "adventure",
    ]);
  });

  it("unwraps reward rows and requires a kind", () => {
    expect(() => normalize([row({ rewards: ["gold"] })])).toThrow(
      /Expected object at day_activities.activities\[0\].rewards\[0\]/,
    );
    expect(() => normalize([row({ rewards: [{ amount: 3 }] })])).toThrow(
      /Missing or invalid string at day_activities.activities\[0\].rewards\[0\].kind/,
    );
  });

  it("rejects malformed roots and rows", () => {
    expect(() => normalizeDayActivities(null)).toThrow(
      /Expected object at day_activities/,
    );
    expect(() => normalizeDayActivities({ activities: "x" })).toThrow(
      /Missing or invalid array at day_activities.activities/,
    );
    bad([null], /Expected object at day_activities.activities\[0\]/);
    bad([row({ id: "" })], /Missing or invalid string at .*\.id/);
    bad([row({ kind: "party" })], /Invalid value at .*\.kind/);
    bad([row({ exclusive: "yes" })], /Expected boolean at .*\.exclusive/);
  });

  it("rejects bad segments and empty segment lists", () => {
    bad([row({ segments: [] })], /Expected at least one entry/);
    bad([row({ segments: "morning" })], /Missing or invalid array/);
    bad([row({ segments: ["night"] })], /Invalid value at .*\.segments\[0\]/);
  });

  it("rejects bad durations, nights and map sizes", () => {
    bad([row({ durationSegments: -1 })], /Expected whole number >= 0/);
    bad([row({ durationSegments: 4 })], /Expected durationSegments 0\.\.3/);
    bad([row({ durationSegments: 1.5 })], /Expected whole number >= 0/);
    bad([row({ nightMin: 0 })], /Expected whole number >= 1/);
    bad([row({ nightMax: 1 })], /nightMax must be >= nightMin/);
    bad([row({ nightMax: 0 })], /Expected whole number >= 1/);
    bad([row({ mapSize: "huge" })], /Invalid value at .*\.mapSize/);
    bad(
      [row({ adventureMapId: 3 })],
      /Missing or invalid string at .*\.adventureMapId/,
    );
    bad([row({ routeId: "" })], /Missing or invalid string at .*\.routeId/);
    bad(
      [row({ requiresAreaId: "" })],
      /Missing or invalid string at .*\.requiresAreaId/,
    );
    bad(
      [row({ rewardsProfile: 2 })],
      /Missing or invalid string at .*\.rewardsProfile/,
    );
    bad([row({ cooldownNights: 0 })], /Expected whole number >= 1/);
    bad([row({ setsFlagOnComplete: "" })], /Missing or invalid string/);
    bad([row({ flags: "x" })], /Expected object at .*\.flags/);
    bad([row({ flags: { requiresAll: "x" } })], /Missing or invalid array/);
    bad([row({ flags: { requiresAny: [3] } })], /Missing or invalid string/);
    bad([row({ rewards: "gold" })], /Missing or invalid array/);
  });

  it("enforces exclusive, whole-day, two-segment and kind rules", () => {
    bad(
      [row({ segments: ["morning", "afternoon"] })],
      /Exclusive activities need exactly one segment/,
    );
    bad(
      [row({ durationSegments: 3, segments: ["afternoon"], exclusive: false })],
      /whole-day activity starts only in the morning/,
    );
    bad(
      [
        row({
          durationSegments: 3,
          segments: ["morning", "afternoon"],
          exclusive: false,
        }),
      ],
      /whole-day activity starts only in the morning/,
    );
    bad(
      [
        row({
          id: "day_hunt",
          kind: "adventure",
          durationSegments: 3,
          mapSize: "small",
          routeId: "r",
        }),
      ],
      /whole-day activity needs a large or xlarge map/,
    );
    bad(
      [
        row({
          segments: ["morning", "evening"],
          exclusive: false,
          durationSegments: 2,
        }),
      ],
      /two-segment activity cannot start in the evening/,
    );
    bad(
      [row({ kind: "defense", mapSize: "none" })],
      /Defense activities need a map size/,
    );
    bad(
      [row({ kind: "defense", mapSize: "medium" })],
      /Defense activities need defenseMapId and defenseEncounterId/,
    );
    bad(
      [row({ kind: "adventure", mapSize: "none", routeId: "r" })],
      /Adventure activities need a map size/,
    );
    bad(
      [
        row({
          kind: "adventure",
          mapSize: "small",
          segments: ["morning", "afternoon"],
          exclusive: false,
          durationSegments: 2,
        }),
      ],
      /Adventure activities need adventureMapId or routeId/,
    );
    for (const kind of ["menu", "town", "shopSession"]) {
      bad(
        [row({ kind, mapSize: "small" })],
        new RegExp(`A ${kind} activity needs mapSize "none"`),
      );
    }
  });

  it("rejects duplicate activity ids", () => {
    bad(
      [row({ id: "dup" }), row({ id: "dup" })],
      /Duplicate id "dup" at day_activities\.activities\[1\]/,
    );
  });
});
