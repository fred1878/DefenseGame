import {
  requireOneOf,
  requirePositiveInt,
  requireRecord,
  requireString,
} from "./configValidation";
import { normalizeRows } from "./normalizeDaytimeRows";

export const NIGHT_BUFFS_FILE_BOOT_KEYS = ["buffs"] as const;
export const NIGHT_BUFF_ROW_BOOT_KEYS = [
  "id",
  "label",
  "scope",
  "durationNights",
  "stackRule",
  "handler",
] as const;

export const NIGHT_BUFF_SCOPES = ["defense", "adventure", "both"] as const;
export type NightBuffScope = (typeof NIGHT_BUFF_SCOPES)[number];
export const NIGHT_BUFF_STACK_RULES = ["replace", "max", "sum"] as const;
export type NightBuffStackRule = (typeof NIGHT_BUFF_STACK_RULES)[number];

export type NightBuffDef = {
  id: string;
  label: string;
  scope: NightBuffScope;
  durationNights: number;
  stackRule: NightBuffStackRule;
  handler: string;
};

export type NightBuffsConfig = {
  buffs: NightBuffDef[];
};

function normalizeBuff(
  row: Record<string, unknown>,
  path: string,
): NightBuffDef {
  return {
    id: requireString(row.id, `${path}.id`),
    label: requireString(row.label, `${path}.label`),
    scope: requireOneOf(row.scope, NIGHT_BUFF_SCOPES, `${path}.scope`),
    durationNights: requirePositiveInt(
      row.durationNights,
      `${path}.durationNights`,
    ),
    stackRule: requireOneOf(
      row.stackRule,
      NIGHT_BUFF_STACK_RULES,
      `${path}.stackRule`,
    ),
    handler: requireString(row.handler, `${path}.handler`),
  };
}

/** Validate `public/data/night_buffs.json`. */
export function normalizeNightBuffs(raw: unknown): NightBuffsConfig {
  const root = requireRecord(raw, "night_buffs");
  return {
    buffs: normalizeRows(root.buffs, "night_buffs.buffs", normalizeBuff),
  };
}
