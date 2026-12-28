import type { DataStore } from "../core/data/DataStore";
import type {
  DayActivitiesConfig,
  DayActivityDef,
} from "../core/data/normalizeDayActivities";
import type { SaveGame } from "../core/save/saveTypes";
import { getDayActivitiesConfig } from "../content/dayActivitiesConfig";

export type ReverseSiegeBootstrapOk = {
  ok: true;
  activityId: string;
  activity: DayActivityDef;
  defenseMapId: string;
  defenseEncounterId: string;
};

export type ReverseSiegeBootstrapResult =
  | ReverseSiegeBootstrapOk
  | { ok: false; reason: string };

export function resolveReverseSiegeBootstrap(
  save: SaveGame,
  store: DataStore,
  cfg: DayActivitiesConfig = getDayActivitiesConfig(),
  activityId?: string,
): ReverseSiegeBootstrapResult {
  const runId = activityId ?? save.day?.activeRun?.activityId;
  if (!runId) return { ok: false, reason: "No committed defense outing." };
  const activity = cfg.activities.find((row) => row.id === runId);
  if (!activity || activity.kind !== "defense") {
    return { ok: false, reason: `Unknown defense outing: ${runId}` };
  }
  const defenseMapId = activity.defenseMapId;
  const defenseEncounterId = activity.defenseEncounterId;
  if (!defenseMapId || !defenseEncounterId) {
    return { ok: false, reason: `Defense outing missing map data: ${runId}` };
  }
  const map = store.defenseMaps?.maps.find((m) => m.id === defenseMapId);
  if (!map) {
    return { ok: false, reason: `Unknown defense map: ${defenseMapId}` };
  }
  const encounter = store.getDayDefenseEncounter(defenseEncounterId);
  if (!encounter) {
    return {
      ok: false,
      reason: `Unknown defense encounter: ${defenseEncounterId}`,
    };
  }
  return {
    ok: true,
    activityId: activity.id,
    activity,
    defenseMapId,
    defenseEncounterId,
  };
}