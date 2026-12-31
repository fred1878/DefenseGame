import { describe, expect, it } from "vitest";
import type { AdventureRouteDef } from "../core/data/normalizeAdventureRoutes";
import {
  advanceRouteRunner,
  createRouteRunner,
  isRouteMapLeg,
  routeMapLegAt,
  routeMapLegCount,
  routeTravelAfter,
  routeTravelLocation,
  travelBeatLabel,
} from "./adventureRouteRunner";

const ROUTE: AdventureRouteDef = {
  id: "route_test",
  legs: [
    {
      adventureMapId: "adv-a",
      locationLabel: "Map A",
      objective: "Clear A",
    },
    { travel: { kind: "cutscene", label: "Walk to B" } },
    { adventureMapId: "adv-b", locationLabel: "Map B" },
    { travel: { kind: "menu" } },
    { adventureMapId: "adv-c" },
  ],
};

const MALFORMED: AdventureRouteDef = {
  id: "route_bad",
  legs: [{ adventureMapId: "adv-a" }, { adventureMapId: "adv-b" }],
};

describe("adventure route runner", () => {
  it("counts map legs and resolves map, travel and malformed positions", () => {
    expect(routeMapLegCount(ROUTE)).toBe(3);
    expect(routeMapLegAt(ROUTE, 0)).toEqual({
      adventureMapId: "adv-a",
      locationLabel: "Map A",
      objective: "Clear A",
    });
    expect(routeMapLegAt(ROUTE, 2)).toEqual({ adventureMapId: "adv-c" });
    expect(routeMapLegAt(ROUTE, 3)).toBeUndefined();
    expect(routeMapLegAt(ROUTE, -1)).toBeUndefined();
    expect(
      routeMapLegAt(
        { id: "route_travel_only", legs: [{ travel: { kind: "cutscene" } }] },
        0,
      ),
    ).toBeUndefined();
    expect(routeTravelAfter(ROUTE, 0)).toEqual({
      kind: "cutscene",
      label: "Walk to B",
    });
    expect(routeTravelAfter(ROUTE, 1)).toEqual({ kind: "menu" });
    expect(routeTravelAfter(ROUTE, 2)).toBeUndefined();
    expect(routeTravelAfter(MALFORMED, 0)).toBeUndefined();
    expect(isRouteMapLeg(ROUTE.legs[0]!)).toBe(true);
    expect(isRouteMapLeg(ROUTE.legs[1]!)).toBe(false);
  });

  it("creates the first-leg runner by default and advances through travel", () => {
    const first = createRouteRunner(ROUTE);
    expect(first).toEqual({
      legIndex: 0,
      legCount: 3,
      next: {
        legIndex: 1,
        mapLeg: { adventureMapId: "adv-b", locationLabel: "Map B" },
        travel: { kind: "cutscene", label: "Walk to B" },
      },
    });
    expect(advanceRouteRunner(first)).toEqual({
      nextRouteLeg: 1,
      legCount: 3,
      travel: { kind: "cutscene", label: "Walk to B" },
      nextMapLeg: { adventureMapId: "adv-b", locationLabel: "Map B" },
    });

    const middle = createRouteRunner(ROUTE, 1);
    expect(advanceRouteRunner(middle)).toEqual({
      nextRouteLeg: 2,
      legCount: 3,
      travel: { kind: "menu" },
      nextMapLeg: { adventureMapId: "adv-c" },
    });

    const last = createRouteRunner(ROUTE, 2);
    expect("next" in last).toBe(false);
    expect(advanceRouteRunner(last)).toBeUndefined();
  });

  it("rejects a leg index without a map leg", () => {
    expect(() => createRouteRunner(ROUTE, 3)).toThrow(
      "Route leg not found: route_test #4",
    );
    expect(() => createRouteRunner(ROUTE, -1)).toThrow(
      "Route leg not found: route_test #0",
    );
  });

  it("resolves travel destination labels and captions", () => {
    expect(
      routeTravelLocation(
        { adventureMapId: "adv-b", locationLabel: "Stop B" },
        { locationLabel: "Map B" },
      ),
    ).toBe("Stop B");
    expect(
      routeTravelLocation(
        { adventureMapId: "adv-b" },
        { locationLabel: "Map B" },
      ),
    ).toBe("Map B");
    expect(routeTravelLocation({ adventureMapId: "adv-b" }, undefined)).toBe(
      "adv-b",
    );
    expect(travelBeatLabel({ kind: "cutscene", label: "Walk" }, "Stop B")).toBe(
      "Walk",
    );
    expect(travelBeatLabel({ kind: "cutscene" }, "Stop B")).toBe(
      "Travel to Stop B",
    );
  });
});
