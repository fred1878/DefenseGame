import { requireRecord, requireString } from "./configValidation";
import { normalizeRows } from "./normalizeDaytimeRows";

export const PERMANENTS_FILE_BOOT_KEYS = ["permanents"] as const;
export const PERMANENT_ROW_BOOT_KEYS = ["id", "unlocks"] as const;

export type PermanentDef = {
  id: string;
  unlocks: string;
};

export type PermanentsConfig = {
  permanents: PermanentDef[];
};

function normalizePermanent(
  row: Record<string, unknown>,
  path: string,
): PermanentDef {
  return {
    id: requireString(row.id, `${path}.id`),
    unlocks: requireString(row.unlocks, `${path}.unlocks`),
  };
}

/** Validate `public/data/permanents.json`. */
export function normalizePermanents(raw: unknown): PermanentsConfig {
  const root = requireRecord(raw, "permanents");
  return {
    permanents: normalizeRows(
      root.permanents,
      "permanents.permanents",
      normalizePermanent,
    ),
  };
}
