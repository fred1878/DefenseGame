import type { DataStore } from "../core/data/DataStore";
import type {
  DayActivitiesConfig,
  DayActivityDef,
} from "../core/data/normalizeDayActivities";
import type { AdventureMapDef } from "../core/data/normalizeAdventureMaps";
import type { EncounterDef } from "../core/data/normalizeAdventureEncounters";
import type {
  AdventureRouteDef,
  AdventureRouteMapLeg,
} from "../core/data/normalizeAdventureRoutes";
import type { SaveGame } from "../core/save/saveTypes";
import { getDayActivitiesConfig } from "../content/dayActivitiesConfig";
import { routeMapLegAt } from "./adventureRouteRunner";

export type AdventureRouteBoot = {
  def: AdventureRouteDef;
  legIndex: number;
  objective?: string;
};

/**
 * Resolve the committed outing (`save.day.activeRun`) into the scene payload:
 * activity row, map definition, first matching encounter, and the full-heal HP
 * the scene starts with. Pure: the scene persists any later result.
 */
export type AdventureBootstrapOk = {
  ok: true;
  activityId: string;
  activity: DayActivityDef;
  map: AdventureMapDef;
  encounter: EncounterDef | undefined;
  route?: AdventureRouteBoot;
  playerHp: number;
  playerHpMax: number;
};

export type AdventureBootstrapResult =
  | AdventureBootstrapOk
  | { ok: false; reason: string };

export type AdventureStoreSlice = Pick<
  DataStore,
  "adventureMaps" | "adventureRoutes" | "adventureEncounters"
>;

function routeLegInfo(
  routeId: string,
  legIndex: number,
  store: AdventureStoreSlice,
):
  | {
      ok: true;
      route: AdventureRouteDef;
      mapLeg: AdventureRouteMapLeg;
    }
  | { ok: false; reason: string } {
  const route = store.adventureRoutes.routes.find((r) => r.id === routeId);
  if (!route) return { ok: false, reason: `Unknown route: ${routeId}` };
  const mapLeg = routeMapLegAt(route, legIndex);
  if (!mapLeg) {
    return {
      ok: false,
      reason: `Route leg not found: ${routeId} #${legIndex + 1}`,
    };
  }
  return { ok: true, route, mapLeg };
}

export function resolveAdventureBootstrap(
  save: SaveGame,
  store: AdventureStoreSlice,
  cfg: DayActivitiesConfig = getDayActivitiesConfig(),
): AdventureBootstrapResult {
  const run = save.day?.activeRun;
  if (!run) return { ok: false, reason: "No committed outing." };
  const activity = cfg.activities.find((a) => a.id === run.activityId);
  if (!activity) {
    return { ok: false, reason: `Unknown outing: ${run.activityId}` };
  }

  let mapId: string;
  let route: AdventureRouteBoot | undefined;
  if (activity.routeId) {
    const legIndex = run.routeLeg ?? 0;
    const routed = routeLegInfo(activity.routeId, legIndex, store);
    if (!routed.ok) return routed;
    mapId = routed.mapLeg.adventureMapId;
    route = {
      def: routed.route,
      legIndex,
      ...(routed.mapLeg.objective !== undefined
        ? { objective: routed.mapLeg.objective }
        : {}),
    };
  } else if (activity.adventureMapId) {
    mapId = activity.adventureMapId;
  } else {
    return { ok: false, reason: `Outing has no map: ${activity.id}` };
  }

  const map = store.adventureMaps.maps.find((m) => m.id === mapId);
  if (!map) return { ok: false, reason: `Unknown adventure map: ${mapId}` };
  const encounter = store.adventureEncounters.encounters.find(
    (e) => e.adventureMapId === map.id,
  );
  // Full heal at adventure start: the scene's hero starts at max HP; the
  // town save HP is not changed until the next night.
  const playerHp = save.player.hpMax;
  return {
    ok: true,
    activityId: activity.id,
    activity,
    map,
    encounter,
    ...(route ? { route } : {}),
    playerHp,
    playerHpMax: save.player.hpMax,
  };
}
