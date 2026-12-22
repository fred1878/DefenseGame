import type { DaySegment } from "../save/saveTypes";
import type { DayReward } from "./normalizeDayActivities";
import {
  ConfigLoadError,
  requireArray,
  requireBoolean,
  requireOneOf,
  requirePositive,
  requirePositiveInt,
  requireRecord,
  requireString,
} from "./configValidation";

/** Day planner segments in calendar order. */
export const DAY_SEGMENTS: readonly DaySegment[] = [
  "morning",
  "afternoon",
  "evening",
];

/** Non-empty array; throws `ConfigLoadError` with the JSON path. */
export function requireNonEmptyArray(value: unknown, path: string): unknown[] {
  const rows = requireArray(value, path);
  if (rows.length === 0) {
    throw new ConfigLoadError(`Expected at least one entry at ${path}`);
  }
  return rows;
}

/** Normalize rows keyed by unique `id`, each at `path[index]`. */
export function normalizeRows<T extends { id: string }>(
  value: unknown,
  path: string,
  normalizeRow: (row: Record<string, unknown>, rowPath: string) => T,
): T[] {
  const rows = requireArray(value, path);
  const seen = new Set<string>();
  return rows.map((entry, index) => {
    const rowPath = `${path}[${index}]`;
    const item = normalizeRow(requireRecord(entry, rowPath), rowPath);
    if (seen.has(item.id)) {
      throw new ConfigLoadError(`Duplicate id "${item.id}" at ${rowPath}`);
    }
    seen.add(item.id);
    return item;
  });
}

function optional<T>(
  value: unknown,
  path: string,
  parse: (value: unknown, path: string) => T,
): T | undefined {
  return value === undefined ? undefined : parse(value, path);
}

export function optionalString(
  value: unknown,
  path: string,
): string | undefined {
  return optional(value, path, requireString);
}

export function optionalBoolean(
  value: unknown,
  path: string,
): boolean | undefined {
  return optional(value, path, requireBoolean);
}

export function optionalPositiveInt(
  value: unknown,
  path: string,
): number | undefined {
  return optional(value, path, requirePositiveInt);
}

export function optionalPositive(
  value: unknown,
  path: string,
): number | undefined {
  return optional(value, path, requirePositive);
}

export function optionalOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  path: string,
): T | undefined {
  return optional(value, path, (v, p) => requireOneOf(v, allowed, p));
}

/** Required list of non-empty strings with duplicates removed. */
export function normalizeStringList(value: unknown, path: string): string[] {
  return [
    ...new Set(
      requireArray(value, path).map((entry, index) =>
        requireString(entry, `${path}[${index}]`),
      ),
    ),
  ];
}

/** Required non-empty day segment list with duplicates removed. */
export function normalizeSegmentList(
  value: unknown,
  path: string,
): DaySegment[] {
  const rows = requireNonEmptyArray(value, path);
  return [
    ...new Set(
      rows.map((entry, index) =>
        requireOneOf(entry, DAY_SEGMENTS, `${path}[${index}]`),
      ),
    ),
  ];
}

export function optionalSegmentList(
  value: unknown,
  path: string,
): DaySegment[] | undefined {
  return optional(value, path, normalizeSegmentList);
}

/** Reward lines keep their authored keys; `kind` is required. */
export function normalizeRewardLines(
  value: unknown,
  path: string,
): DayReward[] {
  return requireArray(value, path).map((entry, index) => {
    const row = requireRecord(entry, `${path}[${index}]`);
    const kind = requireString(row.kind, `${path}[${index}].kind`);
    return { ...row, kind };
  });
}
