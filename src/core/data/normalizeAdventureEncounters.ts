import {
  ConfigLoadError,
  requireArray,
  requireNonNegative,
  requireOneOf,
  requirePositiveInt,
  requireRecord,
  requireString,
  requireFiniteNumber,
} from "./configValidation";
import {
  normalizeRows,
  normalizeStringList,
  optionalPositive,
  optionalPositiveInt,
  optionalString,
} from "./normalizeDaytimeRows";

export const ADVENTURE_ENCOUNTERS_FILE_BOOT_KEYS = ["encounters"] as const;
export const ADVENTURE_ENCOUNTER_ROW_BOOT_KEYS = [
  "id",
  "adventureMapId",
  "objective",
  "groups",
  "chests",
  "lootOnComplete",
  "interactionPoints",
] as const;
export const ADVENTURE_ENCOUNTER_OBJECTIVE_BOOT_KEYS = [
  "kind",
  "bossEnemyId",
  "exitZone",
  "interactables",
  "durationSec",
  "escortHp",
] as const;
export const ADVENTURE_ENCOUNTER_GROUP_BOOT_KEYS = [
  "atSec",
  "enemyId",
  "count",
  "spawn",
  "trigger",
  "elite",
] as const;
export const ADVENTURE_ENCOUNTER_SPAWN_BOOT_KEYS = ["zone"] as const;
export const ADVENTURE_ENCOUNTER_ELITE_BOOT_KEYS = ["hpMul", "affix"] as const;
export const ADVENTURE_ENCOUNTER_CHEST_BOOT_KEYS = [
  "id",
  "loot",
  "trigger",
] as const;
export const ADVENTURE_ENCOUNTER_LOOT_BOOT_KEYS = [
  "tableId",
  "rolls",
  "level",
  "trigger",
] as const;

export const ENCOUNTER_OBJECTIVE_KINDS = [
  "clearGroups",
  "reachExit",
  "interact",
  "escortHp",
  "surviveSec",
  "boss",
] as const;
export type EncounterObjectiveKind = (typeof ENCOUNTER_OBJECTIVE_KINDS)[number];

export type EncounterObjective = {
  kind: EncounterObjectiveKind;
  bossEnemyId?: string;
  exitZone?: string;
  interactables?: string[];
  durationSec?: number;
  escortHp?: number;
};

export type EncounterSpawn = {
  zone: string;
};

export type EncounterElite = {
  hpMul?: number;
  affix?: string;
};

export type EncounterLoot = {
  tableId: string;
  rolls: number;
  level: number;
  trigger?: string;
};

export type EncounterGroup = {
  atSec: number;
  enemyId: string;
  count?: number;
  spawn?: EncounterSpawn;
  trigger?: string;
  elite?: EncounterElite;
};

export type EncounterChest = {
  id: string;
  loot: EncounterLoot;
  trigger?: string;
};

/**
 * Where an objective interaction (group trigger, chest, marking or exit zone)
 * sits on its map, as map fractions, with an optional button label.
 */
export type EncounterInteractionPoint = {
  x: number;
  y: number;
  label?: string;
};

export type EncounterDef = {
  id: string;
  adventureMapId: string;
  objective: EncounterObjective;
  groups: EncounterGroup[];
  chests?: EncounterChest[];
  lootOnComplete?: EncounterLoot;
  /** Keyed by trigger, chest, marking or exit-zone id. */
  interactionPoints?: Record<string, EncounterInteractionPoint>;
};

export type AdventureEncountersConfig = {
  encounters: EncounterDef[];
};

function normalizeObjective(raw: unknown, path: string): EncounterObjective {
  const objective = requireRecord(raw, path);
  const kind = requireOneOf(
    objective.kind,
    ENCOUNTER_OBJECTIVE_KINDS,
    `${path}.kind`,
  );
  const bossEnemyId = optionalString(
    objective.bossEnemyId,
    `${path}.bossEnemyId`,
  );
  const exitZone = optionalString(objective.exitZone, `${path}.exitZone`);
  const interactables =
    objective.interactables === undefined
      ? undefined
      : normalizeStringList(objective.interactables, `${path}.interactables`);
  const durationSec = optionalPositiveInt(
    objective.durationSec,
    `${path}.durationSec`,
  );
  const escortHp = optionalPositiveInt(objective.escortHp, `${path}.escortHp`);
  if (kind === "boss" && bossEnemyId === undefined) {
    throw new ConfigLoadError(
      `A boss objective needs bossEnemyId at ${path}.bossEnemyId`,
    );
  }
  if (kind === "reachExit" && exitZone === undefined) {
    throw new ConfigLoadError(
      `A reachExit objective needs exitZone at ${path}.exitZone`,
    );
  }
  if (kind === "escortHp" && escortHp === undefined) {
    throw new ConfigLoadError(
      `An escortHp objective needs escortHp at ${path}.escortHp`,
    );
  }
  if (
    kind === "escortHp" &&
    exitZone === undefined &&
    durationSec === undefined
  ) {
    throw new ConfigLoadError(
      `An escortHp objective needs exitZone or durationSec at ${path}`,
    );
  }
  if (kind === "surviveSec" && durationSec === undefined) {
    throw new ConfigLoadError(
      `A surviveSec objective needs durationSec at ${path}.durationSec`,
    );
  }
  return {
    kind,
    ...(bossEnemyId !== undefined ? { bossEnemyId } : {}),
    ...(exitZone !== undefined ? { exitZone } : {}),
    ...(interactables !== undefined ? { interactables } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
    ...(escortHp !== undefined ? { escortHp } : {}),
  };
}

function normalizeLoot(raw: unknown, path: string): EncounterLoot {
  const loot = requireRecord(raw, path);
  const trigger = optionalString(loot.trigger, `${path}.trigger`);
  return {
    tableId: requireString(loot.tableId, `${path}.tableId`),
    rolls: requirePositiveInt(loot.rolls, `${path}.rolls`),
    level: requirePositiveInt(loot.level, `${path}.level`),
    ...(trigger !== undefined ? { trigger } : {}),
  };
}

function normalizeSpawn(raw: unknown, path: string): EncounterSpawn {
  const spawn = requireRecord(raw, path);
  return { zone: requireString(spawn.zone, `${path}.zone`) };
}

function normalizeElite(raw: unknown, path: string): EncounterElite {
  const elite = requireRecord(raw, path);
  const hpMul = optionalPositive(elite.hpMul, `${path}.hpMul`);
  const affix = optionalString(elite.affix, `${path}.affix`);
  return {
    ...(hpMul !== undefined ? { hpMul } : {}),
    ...(affix !== undefined ? { affix } : {}),
  };
}

function normalizeGroup(raw: unknown, path: string): EncounterGroup {
  const group = requireRecord(raw, path);
  const count = optionalPositiveInt(group.count, `${path}.count`);
  const trigger = optionalString(group.trigger, `${path}.trigger`);
  const spawn =
    group.spawn === undefined
      ? undefined
      : normalizeSpawn(group.spawn, `${path}.spawn`);
  const elite =
    group.elite === undefined
      ? undefined
      : normalizeElite(group.elite, `${path}.elite`);

  return {
    atSec: requireNonNegative(group.atSec, `${path}.atSec`),
    enemyId: requireString(group.enemyId, `${path}.enemyId`),
    ...(count !== undefined ? { count } : {}),
    ...(spawn !== undefined ? { spawn } : {}),
    ...(trigger !== undefined ? { trigger } : {}),
    ...(elite !== undefined ? { elite } : {}),
  };
}

function normalizeChests(raw: unknown, path: string): EncounterChest[] {
  return requireArray(raw, path).map((entry, index) => {
    const chestPath = `${path}[${index}]`;
    const chest = requireRecord(entry, chestPath);
    const trigger = optionalString(chest.trigger, `${chestPath}.trigger`);
    return {
      id: requireString(chest.id, `${chestPath}.id`),
      loot: normalizeLoot(chest.loot, `${chestPath}.loot`),
      ...(trigger !== undefined ? { trigger } : {}),
    };
  });
}

function fraction(value: unknown, path: string): number {
  const n = requireFiniteNumber(value, path);
  if (n < 0 || n > 1) {
    throw new ConfigLoadError(`Expected a 0..1 fraction at ${path}`);
  }
  return n;
}

function normalizeInteractionPoints(
  raw: unknown,
  path: string,
): Record<string, EncounterInteractionPoint> {
  const row = requireRecord(raw, path);
  const out: Record<string, EncounterInteractionPoint> = {};
  for (const [id, value] of Object.entries(row)) {
    const pointPath = `${path}.${id}`;
    const point = requireRecord(value, pointPath);
    const label = optionalString(point.label, `${pointPath}.label`);
    out[id] = {
      x: fraction(point.x, `${pointPath}.x`),
      y: fraction(point.y, `${pointPath}.y`),
      ...(label !== undefined ? { label } : {}),
    };
  }
  return out;
}

function normalizeEncounter(
  row: Record<string, unknown>,
  path: string,
): EncounterDef {
  const groups = requireArray(row.groups, `${path}.groups`).map(
    (entry, index) => normalizeGroup(entry, `${path}.groups[${index}]`),
  );
  const chests =
    row.chests === undefined
      ? undefined
      : normalizeChests(row.chests, `${path}.chests`);
  const lootOnComplete =
    row.lootOnComplete === undefined
      ? undefined
      : normalizeLoot(row.lootOnComplete, `${path}.lootOnComplete`);
  const interactionPoints =
    row.interactionPoints === undefined
      ? undefined
      : normalizeInteractionPoints(
          row.interactionPoints,
          `${path}.interactionPoints`,
        );
  return {
    id: requireString(row.id, `${path}.id`),
    adventureMapId: requireString(row.adventureMapId, `${path}.adventureMapId`),
    objective: normalizeObjective(row.objective, `${path}.objective`),
    groups,
    ...(chests !== undefined ? { chests } : {}),
    ...(lootOnComplete !== undefined ? { lootOnComplete } : {}),
    ...(interactionPoints !== undefined ? { interactionPoints } : {}),
  };
}

/** Validate `public/data/adventure_encounters.json`. */
export function normalizeAdventureEncounters(
  raw: unknown,
): AdventureEncountersConfig {
  const root = requireRecord(raw, "adventure_encounters");
  return {
    encounters: normalizeRows(
      root.encounters,
      "adventure_encounters.encounters",
      normalizeEncounter,
    ),
  };
}
