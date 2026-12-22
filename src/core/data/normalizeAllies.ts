import {
  requireFiniteNumber,
  requireOneOf,
  requirePositive,
  requirePositiveInt,
  requireRecord,
  requireString,
} from "./configValidation";
import { normalizeRows } from "./normalizeDaytimeRows";

export const ALLIES_FILE_BOOT_KEYS = ["allies"] as const;
export const ALLY_ROW_BOOT_KEYS = [
  "id",
  "displayName",
  "defenseSpawn",
  "enemyTemplateId",
  "hpMul",
  "damageMul",
  "ai",
  "contractNightsDefault",
] as const;
export const ALLY_DEFENSE_SPAWN_BOOT_KEYS = ["lane", "offsetWu"] as const;

export const ALLY_LANES = ["north", "south"] as const;
export type AllyLane = (typeof ALLY_LANES)[number];

export type AllyDefenseSpawn = {
  lane: AllyLane;
  offsetWu: number;
};

export type AllyDef = {
  id: string;
  displayName: string;
  defenseSpawn: AllyDefenseSpawn;
  enemyTemplateId: string;
  hpMul: number;
  damageMul: number;
  ai: string;
  contractNightsDefault: number;
};

export type AlliesConfig = {
  allies: AllyDef[];
};

function normalizeDefenseSpawn(raw: unknown, path: string): AllyDefenseSpawn {
  const spawn = requireRecord(raw, path);
  return {
    lane: requireOneOf(spawn.lane, ALLY_LANES, `${path}.lane`),
    offsetWu: requireFiniteNumber(spawn.offsetWu, `${path}.offsetWu`),
  };
}

function normalizeAlly(row: Record<string, unknown>, path: string): AllyDef {
  return {
    id: requireString(row.id, `${path}.id`),
    displayName: requireString(row.displayName, `${path}.displayName`),
    defenseSpawn: normalizeDefenseSpawn(
      row.defenseSpawn,
      `${path}.defenseSpawn`,
    ),
    enemyTemplateId: requireString(
      row.enemyTemplateId,
      `${path}.enemyTemplateId`,
    ),
    hpMul: requirePositive(row.hpMul, `${path}.hpMul`),
    damageMul: requirePositive(row.damageMul, `${path}.damageMul`),
    ai: requireString(row.ai, `${path}.ai`),
    contractNightsDefault: requirePositiveInt(
      row.contractNightsDefault,
      `${path}.contractNightsDefault`,
    ),
  };
}

/** Validate `public/data/allies.json`. */
export function normalizeAllies(raw: unknown): AlliesConfig {
  const root = requireRecord(raw, "allies");
  return {
    allies: normalizeRows(root.allies, "allies.allies", normalizeAlly),
  };
}
