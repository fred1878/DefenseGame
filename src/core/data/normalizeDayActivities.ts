import type { DaySegment } from "../save/saveTypes";
import {
  ConfigLoadError,
  requireBoolean,
  requireOneOf,
  requirePositiveInt,
  requireRecord,
  requireString,
  requireWholeNumber,
} from "./configValidation";
import {
  normalizeRewardLines,
  normalizeRows,
  normalizeSegmentList,
  normalizeStringList,
  optionalPositiveInt,
  optionalString,
} from "./normalizeDaytimeRows";

/**
 * Day planner activities (`public/data/day_activities.json`): the rows the
 * Day Planner lists and commits. Every row costs calendar time from the current
 * day (`docs/ADVENTURE.md`).
 */
export const DAY_ACTIVITY_KINDS = [
  "adventure",
  "defense",
  "menu",
  "town",
  "shopSession",
  "meta",
] as const;
export type DayActivityKind = (typeof DAY_ACTIVITY_KINDS)[number];

export const DAY_ACTIVITY_MAP_SIZES = [
  "none",
  "tiny",
  "small",
  "medium",
  "large",
  "xlarge",
] as const;
export type DayActivityMapSize = (typeof DAY_ACTIVITY_MAP_SIZES)[number];

/** One reward line; `kind` selects the archetype, the other keys depend on it. */
export type DayReward = { kind: string; [key: string]: unknown };

export type DayActivityFlags = {
  requiresAll?: string[];
  requiresAny?: string[];
};

export type DayActivityDef = {
  id: string;
  kind: DayActivityKind;
  label: string;
  /** Segments in which the activity may start. */
  segments: DaySegment[];
  /** When true the row is hidden outside its listed segments. */
  exclusive: boolean;
  /** Time cost: 0 (instant), 1, 2, or 3 (morning start only). */
  durationSegments: number;
  /** First campaign night the row appears (inclusive). */
  nightMin: number;
  /** Last campaign night the row appears (inclusive); omitted = no cap. */
  nightMax?: number;
  mapSize: DayActivityMapSize;
  adventureMapId?: string;
  /** `defense-maps.json` id for a `defense` row (town daytime raid). */
  defenseMapId?: string;
  /** `day_defense_encounters.json` id for the wave plan. */
  defenseEncounterId?: string;
  routeId?: string;
  /** `day_shops.json` vendor opened by a `shopSession` row. */
  shopId?: string;
  requiresAreaId?: string;
  rewardsProfile?: string;
  rewards: DayReward[];
  cooldownNights?: number;
  setsFlagOnComplete?: string;
  flags?: DayActivityFlags;
};

export type DayActivitiesConfig = {
  activities: DayActivityDef[];
};

/** Boot-required top-level keys of `day_activities.json` (doc parity). */
export const DAY_ACTIVITIES_FILE_BOOT_KEYS = ["activities"] as const;

/** Boot-required / accepted row keys of one `day_activities.json` row. */
export const DAY_ACTIVITY_ROW_BOOT_KEYS = [
  "id",
  "kind",
  "label",
  "segments",
  "exclusive",
  "durationSegments",
  "nightMin",
  "nightMax",
  "mapSize",
  "adventureMapId",
  "defenseMapId",
  "defenseEncounterId",
  "routeId",
  "shopId",
  "requiresAreaId",
  "rewardsProfile",
  "rewards",
  "cooldownNights",
  "setsFlagOnComplete",
  "flags",
  "requiresAll",
  "requiresAny",
] as const;

function normalizeFlags(
  value: unknown,
  path: string,
): DayActivityFlags | undefined {
  if (value === undefined) return undefined;
  const row = requireRecord(value, path);
  const requiresAll =
    row.requiresAll === undefined
      ? undefined
      : normalizeStringList(row.requiresAll, `${path}.requiresAll`);
  const requiresAny =
    row.requiresAny === undefined
      ? undefined
      : normalizeStringList(row.requiresAny, `${path}.requiresAny`);
  const flags: DayActivityFlags = {
    ...(requiresAll ? { requiresAll } : {}),
    ...(requiresAny ? { requiresAny } : {}),
  };
  return Object.keys(flags).length > 0 ? flags : undefined;
}

function validateDurationRules(
  row: {
    durationSegments: number;
    segments: DaySegment[];
    kind: DayActivityKind;
    mapSize: DayActivityMapSize;
  },
  path: string,
): void {
  if (row.durationSegments === 3) {
    if (row.segments.length !== 1 || row.segments[0] !== "morning") {
      throw new ConfigLoadError(
        `A whole-day activity starts only in the morning at ${path}.segments`,
      );
    }
    if (
      row.kind !== "menu" &&
      row.mapSize !== "large" &&
      row.mapSize !== "xlarge"
    ) {
      throw new ConfigLoadError(
        `A whole-day activity needs a large or xlarge map at ${path}.mapSize`,
      );
    }
  }
  if (row.durationSegments === 2 && row.segments.includes("evening")) {
    throw new ConfigLoadError(
      `A two-segment activity cannot start in the evening at ${path}.segments`,
    );
  }
}

function validateKindRules(
  row: {
    kind: DayActivityKind;
    mapSize: DayActivityMapSize;
    adventureMapId: string | undefined;
    defenseMapId: string | undefined;
    defenseEncounterId: string | undefined;
    routeId: string | undefined;
  },
  path: string,
): void {
  if (row.kind === "adventure") {
    if (row.mapSize === "none") {
      throw new ConfigLoadError(
        `Adventure activities need a map size at ${path}.mapSize`,
      );
    }
    if (!row.adventureMapId && !row.routeId) {
      throw new ConfigLoadError(
        `Adventure activities need adventureMapId or routeId at ${path}`,
      );
    }
  }
  if (row.kind === "defense") {
    if (row.mapSize === "none") {
      throw new ConfigLoadError(
        `Defense activities need a map size at ${path}.mapSize`,
      );
    }
    if (!row.defenseMapId || !row.defenseEncounterId) {
      throw new ConfigLoadError(
        `Defense activities need defenseMapId and defenseEncounterId at ${path}`,
      );
    }
  }
  if (
    (row.kind === "menu" ||
      row.kind === "town" ||
      row.kind === "shopSession") &&
    row.mapSize !== "none"
  ) {
    throw new ConfigLoadError(
      `A ${row.kind} activity needs mapSize "none" at ${path}.mapSize`,
    );
  }
}

function normalizeActivity(
  row: Record<string, unknown>,
  path: string,
): DayActivityDef {
  const id = requireString(row.id, `${path}.id`);
  const kind = requireOneOf(row.kind, DAY_ACTIVITY_KINDS, `${path}.kind`);
  const label = requireString(row.label, `${path}.label`);
  const segments = normalizeSegmentList(row.segments, `${path}.segments`);
  const exclusive =
    row.exclusive === undefined
      ? false
      : requireBoolean(row.exclusive, `${path}.exclusive`);
  const durationSegments = requireWholeNumber(
    row.durationSegments,
    `${path}.durationSegments`,
  );
  if (durationSegments > 3) {
    throw new ConfigLoadError(
      `Expected durationSegments 0..3 at ${path}.durationSegments`,
    );
  }
  const nightMin = requirePositiveInt(row.nightMin, `${path}.nightMin`);
  const nightMax = optionalPositiveInt(row.nightMax, `${path}.nightMax`);
  if (nightMax !== undefined && nightMax < nightMin) {
    throw new ConfigLoadError(
      `nightMax must be >= nightMin at ${path}.nightMax`,
    );
  }
  const mapSize = requireOneOf(
    row.mapSize,
    DAY_ACTIVITY_MAP_SIZES,
    `${path}.mapSize`,
  );
  const adventureMapId = optionalString(
    row.adventureMapId,
    `${path}.adventureMapId`,
  );
  const defenseMapId = optionalString(row.defenseMapId, `${path}.defenseMapId`);
  const defenseEncounterId = optionalString(
    row.defenseEncounterId,
    `${path}.defenseEncounterId`,
  );
  const routeId = optionalString(row.routeId, `${path}.routeId`);
  const shopId = optionalString(row.shopId, `${path}.shopId`);
  const requiresAreaId = optionalString(
    row.requiresAreaId,
    `${path}.requiresAreaId`,
  );
  const rewardsProfile = optionalString(
    row.rewardsProfile,
    `${path}.rewardsProfile`,
  );
  const rewards =
    row.rewards === undefined
      ? []
      : normalizeRewardLines(row.rewards, `${path}.rewards`);
  const cooldownNights = optionalPositiveInt(
    row.cooldownNights,
    `${path}.cooldownNights`,
  );
  const setsFlagOnComplete = optionalString(
    row.setsFlagOnComplete,
    `${path}.setsFlagOnComplete`,
  );
  const flags = normalizeFlags(row.flags, `${path}.flags`);

  if (exclusive && segments.length !== 1) {
    throw new ConfigLoadError(
      `Exclusive activities need exactly one segment at ${path}.segments`,
    );
  }
  validateDurationRules({ durationSegments, segments, kind, mapSize }, path);
  validateKindRules(
    {
      kind,
      mapSize,
      adventureMapId,
      defenseMapId,
      defenseEncounterId,
      routeId,
    },
    path,
  );

  return {
    id,
    kind,
    label,
    segments,
    exclusive,
    durationSegments,
    nightMin,
    mapSize,
    rewards,
    ...(nightMax !== undefined ? { nightMax } : {}),
    ...(adventureMapId !== undefined ? { adventureMapId } : {}),
    ...(defenseMapId !== undefined ? { defenseMapId } : {}),
    ...(defenseEncounterId !== undefined ? { defenseEncounterId } : {}),
    ...(routeId !== undefined ? { routeId } : {}),
    ...(shopId !== undefined ? { shopId } : {}),
    ...(requiresAreaId !== undefined ? { requiresAreaId } : {}),
    ...(rewardsProfile !== undefined ? { rewardsProfile } : {}),
    ...(cooldownNights !== undefined ? { cooldownNights } : {}),
    ...(setsFlagOnComplete !== undefined ? { setsFlagOnComplete } : {}),
    ...(flags !== undefined ? { flags } : {}),
  };
}

export function normalizeDayActivities(raw: unknown): DayActivitiesConfig {
  const root = requireRecord(raw, "day_activities");
  return {
    activities: normalizeRows(
      root.activities,
      "day_activities.activities",
      normalizeActivity,
    ),
  };
}
