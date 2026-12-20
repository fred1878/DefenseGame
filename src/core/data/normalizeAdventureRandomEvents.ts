import { requireRecord, requireString } from "./configValidation";
import { normalizeRows } from "./normalizeDaytimeRows";

export const ADVENTURE_RANDOM_EVENTS_FILE_BOOT_KEYS = ["events"] as const;
export const ADVENTURE_RANDOM_EVENT_ROW_BOOT_KEYS = [
  "id",
  "activityId",
] as const;

export type AdventureRandomEventDef = {
  id: string;
  activityId: string;
};

export type AdventureRandomEventsConfig = {
  events: AdventureRandomEventDef[];
};

function normalizeEvent(
  row: Record<string, unknown>,
  path: string,
): AdventureRandomEventDef {
  return {
    id: requireString(row.id, `${path}.id`),
    activityId: requireString(row.activityId, `${path}.activityId`),
  };
}

/** Validate `public/data/adventure_random_events.json`. */
export function normalizeAdventureRandomEvents(
  raw: unknown,
): AdventureRandomEventsConfig {
  const root = requireRecord(raw, "adventure_random_events");
  return {
    events: normalizeRows(
      root.events,
      "adventure_random_events.events",
      normalizeEvent,
    ),
  };
}
