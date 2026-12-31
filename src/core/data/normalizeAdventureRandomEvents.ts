import { requireOneOf, requireRecord, requireString } from "./configValidation";
import {
  normalizeRows,
  optionalPositiveInt,
  optionalString,
} from "./normalizeDaytimeRows";

export const ADVENTURE_RANDOM_EVENTS_FILE_BOOT_KEYS = ["events"] as const;
export const ADVENTURE_RANDOM_EVENT_ROW_BOOT_KEYS = [
  "id",
  "activityId",
  "kind",
  "enemyId",
  "count",
  "buffId",
  "tableId",
  "rolls",
] as const;

export const ADVENTURE_RANDOM_EVENT_KINDS = [
  "ambush",
  "shrine",
  "cache",
] as const;
export type AdventureRandomEventKind =
  (typeof ADVENTURE_RANDOM_EVENT_KINDS)[number];

export type AdventureRandomEventDef = {
  id: string;
  activityId: string;
  kind?: AdventureRandomEventKind;
  enemyId?: string;
  count?: number;
  buffId?: string;
  tableId?: string;
  rolls?: number;
};

export type AdventureRandomEventsConfig = {
  events: AdventureRandomEventDef[];
};

function inferKind(id: string): AdventureRandomEventKind {
  if (id.includes("shrine")) return "shrine";
  if (id.includes("cache")) return "cache";
  return "ambush";
}

function normalizeEvent(
  row: Record<string, unknown>,
  path: string,
): AdventureRandomEventDef {
  const id = requireString(row.id, `${path}.id`);
  const kind =
    row.kind === undefined
      ? inferKind(id)
      : requireOneOf(row.kind, ADVENTURE_RANDOM_EVENT_KINDS, `${path}.kind`);
  const enemyId = optionalString(row.enemyId, `${path}.enemyId`);
  const count = optionalPositiveInt(row.count, `${path}.count`);
  const buffId = optionalString(row.buffId, `${path}.buffId`);
  const tableId = optionalString(row.tableId, `${path}.tableId`);
  const rolls = optionalPositiveInt(row.rolls, `${path}.rolls`);
  return {
    id,
    activityId: requireString(row.activityId, `${path}.activityId`),
    kind,
    ...(enemyId !== undefined ? { enemyId } : {}),
    ...(count !== undefined ? { count } : {}),
    ...(buffId !== undefined ? { buffId } : {}),
    ...(tableId !== undefined ? { tableId } : {}),
    ...(rolls !== undefined ? { rolls } : {}),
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
