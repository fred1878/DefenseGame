import type { WaveDef, WaveGroup } from "./DataStore";
import {
  ConfigLoadError,
  requireArray,
  requireNonNegative,
  requirePositiveInt,
  requireRecord,
  requireString,
} from "./configValidation";
import { normalizeRows } from "./normalizeDaytimeRows";

export const DAY_DEFENSE_ENCOUNTERS_FILE_BOOT_KEYS = ["encounters"] as const;
export const DAY_DEFENSE_ENCOUNTER_ROW_BOOT_KEYS = ["id", "wave"] as const;

export type DayDefenseEncounterDef = {
  id: string;
  wave: WaveDef;
};

export type DayDefenseEncountersConfig = {
  encounters: DayDefenseEncounterDef[];
};

function normalizeGroup(row: Record<string, unknown>, path: string): WaveGroup {
  const atMs = requireNonNegative(row.atMs, `${path}.atMs`);
  const enemyId = requireString(row.enemyId, `${path}.enemyId`);
  const count = requirePositiveInt(row.count, `${path}.count`);
  const intervalMs = requireNonNegative(row.intervalMs, `${path}.intervalMs`);
  const hpMul =
    row.hpMul === undefined
      ? undefined
      : requirePositiveInt(row.hpMul, `${path}.hpMul`);
  const damageMul =
    row.damageMul === undefined
      ? undefined
      : requirePositiveInt(row.damageMul, `${path}.damageMul`);
  return {
    atMs,
    enemyId,
    count,
    intervalMs,
    ...(hpMul !== undefined ? { hpMul } : {}),
    ...(damageMul !== undefined ? { damageMul } : {}),
  };
}

function normalizeWave(raw: unknown, path: string): WaveDef {
  const row = requireRecord(raw, path);
  const rewardGold = requireNonNegative(row.rewardGold, `${path}.rewardGold`);
  const groupsRaw = requireArray(row.groups, `${path}.groups`);
  if (groupsRaw.length < 1) {
    throw new ConfigLoadError(`Expected at least one group at ${path}.groups`);
  }
  const groups = groupsRaw.map((g, i) =>
    normalizeGroup(
      requireRecord(g, `${path}.groups[${i}]`),
      `${path}.groups[${i}]`,
    ),
  );
  return { rewardGold, groups };
}

function normalizeEncounter(
  row: Record<string, unknown>,
  path: string,
): DayDefenseEncounterDef {
  const id = requireString(row.id, `${path}.id`);
  const wave = normalizeWave(row.wave, `${path}.wave`);
  return { id, wave };
}

export function normalizeDayDefenseEncounters(
  raw: unknown,
): DayDefenseEncountersConfig {
  const root = requireRecord(raw, "day_defense_encounters");
  return {
    encounters: normalizeRows(
      root.encounters,
      "day_defense_encounters.encounters",
      normalizeEncounter,
    ),
  };
}
