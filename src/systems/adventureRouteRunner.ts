import type { AdventureMapDef } from "../core/data/normalizeAdventureMaps";
import type {
  AdventureRouteDef,
  AdventureRouteLeg,
  AdventureRouteMapLeg,
  AdventureRouteTravelLeg,
} from "../core/data/normalizeAdventureRoutes";

export type AdventureTravelBeat = AdventureRouteTravelLeg["travel"];

export type AdventureRouteNextLeg = {
  legIndex: number;
  mapLeg: AdventureRouteMapLeg;
  travel: AdventureTravelBeat;
};

/**
 * Pure position in one multi-map route (`docs/ADVENTURE.md` WP9). `legIndex`
 * is the zero-based map-leg index stored in `save.day.activeRun.routeLeg`;
 * travel beats sit between map legs and are not counted.
 */
export type AdventureRouteRunnerState = {
  legIndex: number;
  legCount: number;
  next?: AdventureRouteNextLeg;
};

export type AdventureRouteTravel = {
  nextRouteLeg: number;
  legCount: number;
  travel: AdventureTravelBeat;
  nextMapLeg: AdventureRouteMapLeg;
};

export function isRouteMapLeg(
  leg: AdventureRouteLeg,
): leg is AdventureRouteMapLeg {
  return "adventureMapId" in leg;
}

/** Number of playable map legs in a normalized route (travel beats excluded). */
export function routeMapLegCount(route: AdventureRouteDef): number {
  return route.legs.filter(isRouteMapLeg).length;
}

/** Map leg at `legIndex`, or undefined when the index has no map leg. */
export function routeMapLegAt(
  route: AdventureRouteDef,
  legIndex: number,
): AdventureRouteMapLeg | undefined {
  const leg = route.legs[legIndex * 2];
  return leg && isRouteMapLeg(leg) ? leg : undefined;
}

/** Travel beat between map leg `legIndex` and the next map leg, if any. */
export function routeTravelAfter(
  route: AdventureRouteDef,
  legIndex: number,
): AdventureTravelBeat | undefined {
  const leg = route.legs[legIndex * 2 + 1];
  return leg && !isRouteMapLeg(leg) ? leg.travel : undefined;
}

/** Build the runner for one route at `startLeg` (defaults to the first map). */
export function createRouteRunner(
  route: AdventureRouteDef,
  startLeg = 0,
): AdventureRouteRunnerState {
  if (!routeMapLegAt(route, startLeg)) {
    throw new Error(`Route leg not found: ${route.id} #${startLeg + 1}`);
  }
  const nextLegIndex = startLeg + 1;
  const nextMapLeg = routeMapLegAt(route, nextLegIndex);
  const next = nextMapLeg
    ? {
        legIndex: nextLegIndex,
        mapLeg: nextMapLeg,
        travel: routeTravelAfter(route, startLeg)!,
      }
    : undefined;
  return {
    legIndex: startLeg,
    legCount: routeMapLegCount(route),
    ...(next ? { next } : {}),
  };
}

/** Outcome of clearing the current map leg: show travel or finish the route. */
export function advanceRouteRunner(
  state: AdventureRouteRunnerState,
): AdventureRouteTravel | undefined {
  const next = state.next;
  if (!next) return undefined;
  return {
    nextRouteLeg: next.legIndex,
    legCount: state.legCount,
    travel: next.travel,
    nextMapLeg: next.mapLeg,
  };
}

/** Player-facing destination for a travel card (route label, map label, id). */
export function routeTravelLocation(
  mapLeg: AdventureRouteMapLeg,
  map: Pick<AdventureMapDef, "locationLabel"> | undefined,
): string {
  return mapLeg.locationLabel ?? map?.locationLabel ?? mapLeg.adventureMapId;
}

/** Caption on the travel card: authored label or a destination fallback. */
export function travelBeatLabel(
  travel: AdventureTravelBeat,
  nextLocation: string,
): string {
  return travel.label ?? `Travel to ${nextLocation}`;
}
