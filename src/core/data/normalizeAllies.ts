import {
  ConfigLoadError,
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
  "role",
  "ai",
  "kit",
  "contractNightsDefault",
] as const;
export const ALLY_DEFENSE_SPAWN_BOOT_KEYS = ["lane", "offsetWu"] as const;
export const ALLY_KIT_BOOT_KEYS = [
  "interceptRangeWu",
  "healAmount",
  "healIntervalMs",
  "healRangeWu",
  "snareRadiusWu",
  "snareSlowPct",
  "snareSlowMs",
  "snareCooldownMs",
  "snareLifeMs",
  "maxSnares",
] as const;

export const ALLY_LANES = ["north", "south"] as const;
export type AllyLane = (typeof ALLY_LANES)[number];

export const ALLY_ROLES = ["tank", "healer", "trapper"] as const;
export type AllyRole = (typeof ALLY_ROLES)[number];

export const ALLY_AI_BY_ROLE = {
  tank: "tankHold",
  healer: "fieldHeal",
  trapper: "snareLine",
} as const;
export type AllyAi = (typeof ALLY_AI_BY_ROLE)[AllyRole];

export type AllyDefenseSpawn = {
  lane: AllyLane;
  offsetWu: number;
};

export type AllyTankKit = {
  interceptRangeWu: number;
};

export type AllyHealerKit = {
  healAmount: number;
  healIntervalMs: number;
  healRangeWu: number;
};

export type AllyTrapperKit = {
  snareRadiusWu: number;
  snareSlowPct: number;
  snareSlowMs: number;
  snareCooldownMs: number;
  snareLifeMs: number;
  maxSnares: number;
};

export type AllyKit = AllyTankKit | AllyHealerKit | AllyTrapperKit;

export type AllyDef = {
  id: string;
  displayName: string;
  defenseSpawn: AllyDefenseSpawn;
  enemyTemplateId: string;
  hpMul: number;
  damageMul: number;
  role: AllyRole;
  ai: AllyAi;
  kit: AllyKit;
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

function normalizeTankKit(
  raw: Record<string, unknown>,
  path: string,
): AllyTankKit {
  return {
    interceptRangeWu: requirePositive(
      raw.interceptRangeWu,
      `${path}.interceptRangeWu`,
    ),
  };
}

function normalizeHealerKit(
  raw: Record<string, unknown>,
  path: string,
): AllyHealerKit {
  return {
    healAmount: requirePositive(raw.healAmount, `${path}.healAmount`),
    healIntervalMs: requirePositiveInt(
      raw.healIntervalMs,
      `${path}.healIntervalMs`,
    ),
    healRangeWu: requirePositive(raw.healRangeWu, `${path}.healRangeWu`),
  };
}

function normalizeTrapperKit(
  raw: Record<string, unknown>,
  path: string,
): AllyTrapperKit {
  const snareSlowPct = requirePositive(
    raw.snareSlowPct,
    `${path}.snareSlowPct`,
  );
  if (snareSlowPct > 1) {
    throw new ConfigLoadError(`Expected number <= 1 at ${path}.snareSlowPct`);
  }
  return {
    snareRadiusWu: requirePositive(raw.snareRadiusWu, `${path}.snareRadiusWu`),
    snareSlowPct,
    snareSlowMs: requirePositiveInt(raw.snareSlowMs, `${path}.snareSlowMs`),
    snareCooldownMs: requirePositiveInt(
      raw.snareCooldownMs,
      `${path}.snareCooldownMs`,
    ),
    snareLifeMs: requirePositiveInt(raw.snareLifeMs, `${path}.snareLifeMs`),
    maxSnares: requirePositiveInt(raw.maxSnares, `${path}.maxSnares`),
  };
}

function normalizeKit(role: AllyRole, raw: unknown, path: string): AllyKit {
  const kit = requireRecord(raw, path);
  if (role === "tank") return normalizeTankKit(kit, path);
  if (role === "healer") return normalizeHealerKit(kit, path);
  return normalizeTrapperKit(kit, path);
}

function normalizeAlly(row: Record<string, unknown>, path: string): AllyDef {
  const role = requireOneOf(row.role, ALLY_ROLES, `${path}.role`);
  const ai = requireString(row.ai, `${path}.ai`);
  const expectedAi = ALLY_AI_BY_ROLE[role];
  if (ai !== expectedAi) {
    throw new ConfigLoadError(
      `Expected ai "${expectedAi}" for role "${role}" at ${path}.ai`,
    );
  }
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
    role,
    ai: expectedAi,
    kit: normalizeKit(role, row.kit, `${path}.kit`),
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

export function isTankKit(kit: AllyKit): kit is AllyTankKit {
  return "interceptRangeWu" in kit;
}

export function isHealerKit(kit: AllyKit): kit is AllyHealerKit {
  return "healAmount" in kit;
}

export function isTrapperKit(kit: AllyKit): kit is AllyTrapperKit {
  return "snareRadiusWu" in kit;
}
