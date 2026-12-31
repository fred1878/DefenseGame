import {
  ConfigLoadError,
  requireRecord,
  requireString,
} from "./configValidation";
import {
  normalizeRows,
  optionalOneOf,
  optionalString,
  requireNonEmptyArray,
} from "./normalizeDaytimeRows";

export const ADVENTURE_ROUTES_FILE_BOOT_KEYS = ["routes"] as const;
export const ADVENTURE_ROUTE_ROW_BOOT_KEYS = ["id", "legs"] as const;
export const ADVENTURE_ROUTE_LEG_BOOT_KEYS = [
  "adventureMapId",
  "locationLabel",
  "objective",
  "travel",
  "label",
  "kind",
] as const;

export const ADVENTURE_TRAVEL_KINDS = ["cutscene", "menu", "townGate"] as const;
export type AdventureTravelKind = (typeof ADVENTURE_TRAVEL_KINDS)[number];

export type AdventureRouteMapLeg = {
  adventureMapId: string;
  locationLabel?: string;
  objective?: string;
};

export type AdventureRouteTravelLeg = {
  travel: {
    kind: AdventureTravelKind;
    label?: string;
  };
};

export type AdventureRouteLeg = AdventureRouteMapLeg | AdventureRouteTravelLeg;

export type AdventureRouteDef = {
  id: string;
  legs: AdventureRouteLeg[];
};

export type AdventureRoutesConfig = {
  routes: AdventureRouteDef[];
};

function normalizeTravel(raw: unknown, path: string): AdventureRouteTravelLeg {
  const travel = requireRecord(raw, `${path}.travel`);
  const kind =
    optionalOneOf(travel.kind, ADVENTURE_TRAVEL_KINDS, `${path}.travel.kind`) ??
    "cutscene";
  const label = optionalString(travel.label, `${path}.travel.label`);
  return {
    travel: {
      kind,
      ...(label !== undefined ? { label } : {}),
    },
  };
}

function normalizeLeg(
  row: Record<string, unknown>,
  path: string,
): AdventureRouteLeg {
  if (row.travel !== undefined) return normalizeTravel(row.travel, path);
  const locationLabel = optionalString(
    row.locationLabel,
    `${path}.locationLabel`,
  );
  const objective = optionalString(row.objective, `${path}.objective`);
  return {
    adventureMapId: requireString(row.adventureMapId, `${path}.adventureMapId`),
    ...(locationLabel !== undefined ? { locationLabel } : {}),
    ...(objective !== undefined ? { objective } : {}),
  };
}

function normalizeRoute(
  row: Record<string, unknown>,
  path: string,
): AdventureRouteDef {
  const rawLegs = requireNonEmptyArray(row.legs, `${path}.legs`);
  const legs: AdventureRouteLeg[] = [];
  let expectMap = true;
  for (const [index, rawLeg] of rawLegs.entries()) {
    const legPath = `${path}.legs[${index}]`;
    const leg = requireRecord(rawLeg, legPath);
    const isTravel = leg.travel !== undefined;
    if (expectMap === isTravel) {
      throw new ConfigLoadError(
        `Route legs must start with a map and alternate map and travel beats at ${legPath}`,
      );
    }
    expectMap = isTravel;
    legs.push(normalizeLeg(leg, legPath));
  }
  if (expectMap) {
    throw new ConfigLoadError(`Route must end with a map leg at ${path}.legs`);
  }
  return { id: requireString(row.id, `${path}.id`), legs };
}

/** Validate `public/data/adventure_routes.json`. */
export function normalizeAdventureRoutes(raw: unknown): AdventureRoutesConfig {
  const root = requireRecord(raw, "adventure_routes");
  return {
    routes: normalizeRows(
      root.routes,
      "adventure_routes.routes",
      normalizeRoute,
    ),
  };
}
