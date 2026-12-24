import consumablesJson from "../../../public/data/consumables.json";
import buildingsJson from "../../../public/data/buildings.json";
import enemiesJson from "../../../public/data/enemies.json";
import itemsJson from "../../../public/data/items.json";
import lootJson from "../../../public/data/loot.json";
import playerJson from "../../../public/data/player.json";
import shopsJson from "../../../public/data/shops.json";
import spellsJson from "../../../public/data/spells.json";
import talentsJson from "../../../public/data/talents.json";
import structuresJson from "../../../public/data/structures.json";
import wallDefensesJson from "../../../public/data/wall_defenses.json";
import wavesJson from "../../../public/data/waves.json";
import { applyPlayerTuning } from "../../config/player";
import { applyGameplay } from "../../config/gameplay";
import { normalizeGameplay } from "../../core/data/normalizeGameplay";
import gameplayJson from "../../../public/data/gameplay.json";
import { setSpellCatalog, type SpellDefinition } from "../../content/spells";
import type { BuildingDef } from "../../core/data/DataStore";
import { normalizeConsumables } from "../../core/data/normalizeConsumables";
import { normalizeItems } from "../../core/data/normalizeItems";
import { normalizeLoot } from "../../core/data/normalizeLoot";
import { normalizePlayerConfig } from "../../core/data/normalizePlayer";
import { normalizeShops } from "../../core/data/normalizeShops";
import { normalizeSpellCatalog } from "../../core/data/normalizeSpells";
import { normalizeTalents } from "../../core/data/normalizeTalents";
import { normalizeStructures } from "../../core/data/normalizeStructures";
import { normalizeWallDefenses } from "../../core/data/normalizeWallDefenses";
import { setStructuresConfig } from "../../structures/structuresConfig";
import type { StructuresConfig } from "../../structures/structureTypes";
import { setWallDefensesConfig } from "../../wallDefenses/wallDefensesConfig";
import type { WallDefensesConfig } from "../../wallDefenses/wallDefenseTypes";
import { setTalentCatalog } from "../../talents/talentCatalog";
import type { TalentCatalog } from "../../talents/talentTypes";
import { setConsumablesConfig } from "../../gear/consumables";
import type { ConsumablesConfig } from "../../gear/consumableTypes";
import { setGearCatalog } from "../../gear/gearCatalog";
import type { GearCatalog } from "../../gear/gearTypes";
import { setLootConfig, type LootConfig } from "../../gear/loot";
import { setShopsConfig, type ShopsConfig } from "../../gear/shops";

/** Data files the simulator reads (keys are the `--set` prefixes). */
export const SIM_FILE_IDS = [
  "items",
  "loot",
  "shops",
  "consumables",
  "waves",
  "buildings",
  "player",
  "enemies",
  "spells",
  "talents",
  "structures",
  "wall_defenses",
] as const;
export type SimFileId = (typeof SIM_FILE_IDS)[number];
export type SimRawData = Record<SimFileId, unknown>;

/** Fresh deep copy of the shipped `public/data` files. */
export function defaultRawData(): SimRawData {
  return structuredClone({
    items: itemsJson,
    loot: lootJson,
    shops: shopsJson,
    consumables: consumablesJson,
    waves: wavesJson,
    buildings: buildingsJson,
    player: playerJson,
    enemies: enemiesJson,
    spells: spellsJson,
    talents: talentsJson,
    structures: structuresJson,
    wall_defenses: wallDefensesJson,
  });
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** `"3"` → 3, `"true"` → true, `'{"a":1}'` → object; anything else stays a string. */
export function parseOverrideValue(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/**
 * Apply one `file.path.to.key=value` override in place, e.g.
 * `loot.tables.nightWon.maxRolls=3` or `waves.5.rewardGold=90`.
 * Array indices are plain numbers (`shops.trader.consumables.0.qty=5`).
 */
export function applySetOverride(raw: SimRawData, expr: string): void {
  const eq = expr.indexOf("=");
  if (eq <= 0) throw new Error(`Bad --set "${expr}" (expected path=value)`);
  const path = expr.slice(0, eq).trim().split(".");
  const value = parseOverrideValue(expr.slice(eq + 1).trim());
  const file = path.shift() as SimFileId;
  if (!SIM_FILE_IDS.includes(file)) {
    throw new Error(
      `Unknown data file "${file}" in --set (use ${SIM_FILE_IDS.join(", ")})`,
    );
  }
  const last = path.pop();
  if (last === undefined) throw new Error(`--set "${expr}" needs a key path`);
  let node: unknown = raw[file];
  for (const key of path) {
    const next = (node as Record<string, unknown>)[key];
    if (!next || typeof next !== "object") {
      throw new Error(`--set "${expr}": "${key}" not found`);
    }
    node = next;
  }
  (node as Record<string, unknown>)[last] = value;
}

/** Deep-merge `patch` into `target` (objects merge, arrays and scalars replace). */
export function deepMerge(target: unknown, patch: unknown): unknown {
  if (!isRecord(target) || !isRecord(patch)) return structuredClone(patch);
  const out: Record<string, unknown> = { ...target };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = k in target ? deepMerge(target[k], v) : structuredClone(v);
  }
  return out;
}

/** Apply an overrides object shaped like `{ "loot": { ... }, "waves": { ... } }`. */
export function applyOverridesObject(raw: SimRawData, patch: unknown): void {
  if (!isRecord(patch)) throw new Error("Overrides file must be a JSON object");
  for (const [file, value] of Object.entries(patch)) {
    if (!SIM_FILE_IDS.includes(file as SimFileId)) {
      throw new Error(`Unknown data file "${file}" in overrides`);
    }
    const id = file as SimFileId;
    raw[id] = deepMerge(raw[id], value);
  }
}

/**
 * One spawn group of a night, in spawn order. The sim resolves a night stage
 * by stage so a loss lands where the wave actually breaks the player.
 */
export type NightStage = {
  enemyCount: number;
  totalHp: number;
  totalDamage: number;
  totalWallDamage: number;
  /** Seconds from the night's first spawn to this group's first spawn. */
  startSec: number;
  /** Seconds from this group's first to its last spawn. */
  spanSec: number;
  /**
   * Share (0..1) of this group's HP in enemies at least twice its mean enemy
   * HP. A group whose HP sits in a few big bodies gives area attacks less of
   * a crowd to sweep; see `nightPressure`.
   */
  eliteHpShare?: number;
};

/**
 * What a night's threat is made of, for the part the model prices. Two nights
 * with the same HP and damage totals play differently when one is all melee
 * chaff and the other shoots over the wall, so `nightPressure` charges the
 * ranged share at `rangedThreat` (see `power.ts`). Only the share the model
 * prices is recorded: an unpriced field here would be a claim the win chance
 * never sees.
 */
export type NightComposition = {
  /** Share (0..1) of the night's player damage dealt by bodies that attack at range. */
  rangedDamageShare: number;
};

/** One campaign night's reward and enemy totals (from `waves.json` × `enemies.json`). */
export type NightDifficulty = {
  night: number;
  rewardGold: number;
  enemyCount: number;
  /** Sum of enemy HP (group `hpMul` applied; damage totals use `damageMul`). */
  totalHp: number;
  /** Sum of one hit from every enemy against the player. */
  totalDamage: number;
  /** Sum of one hit from every enemy against the wall. */
  totalWallDamage: number;
  /** Seconds from the first to the last spawn. */
  spawnSpanSec: number;
  /**
   * Share (0..1) of the night's HP in enemies at least twice its mean enemy
   * HP (the mini-boss rows carry a 3–9.8× `hpMul`, the chaff 1–3.8×). Elite
   * nights are not a crowd to sweep, so area attacks are worth less there.
   */
  eliteHpShare?: number;
  /** Mix of the bodies behind those totals (ranged / siege shares). */
  composition?: NightComposition;
  /** Spawn groups in spawn order (`missing` = treat the whole night as one stage). */
  stages?: NightStage[];
};

/** Attack kits that resolve at range (the game's own ranged timing blocks). */
const RANGED_KITS = [
  "stationaryRanged",
  "javelineer",
  "lobber",
  "arrowRain",
] as const;

type RawEnemy = {
  hp?: unknown;
  damage?: unknown;
  behavior?: unknown;
  combat?: {
    wall?: { damage?: unknown };
    stationaryRanged?: unknown;
    javelineer?: unknown;
    lobber?: unknown;
    arrowRain?: unknown;
  };
};

/** A body that attacks at range: it shoots over the wall instead of walking to it. */
function isRangedBody(enemy: RawEnemy): boolean {
  if (enemy.behavior === "rangedHybrid") return true;
  const combat = enemy.combat ?? {};
  return RANGED_KITS.some((kit) => combat[kit] !== undefined);
}

/** Running sum behind `NightComposition.rangedDamageShare`. */
type CompositionTotals = {
  rangedDamage: number;
};
type RawGroup = {
  atMs?: unknown;
  enemyId?: unknown;
  count?: unknown;
  intervalMs?: unknown;
  hpMul?: unknown;
  damageMul?: unknown;
};

const num = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

/**
 * A group is elite when its per-enemy HP is at least twice the night's mean
 * enemy HP. Those are the mini-boss rows: a wave of them is a duel, not a
 * crowd, so area attacks lose the extra bodies `crowdTargets` credits them.
 * Measured against the night, not the group, so a stage of one monster still
 * reads as elite when it towers over the chaff around it.
 */
const isEliteGroup = (hpEach: number, count: number, meanHp: number) =>
  count > 0 && hpEach >= 2 * meanHp;

/** A spawn group's stage plus the per-enemy HP that decides if it is elite. */
type PendingStage = { stage: NightStage; hpEach: number };

/** Add one night's groups to `d` and return its stages (unsorted). */
function addGroups(
  d: NightDifficulty,
  groups: readonly RawGroup[],
  enemiesRaw: Record<string, unknown>,
  key: string,
  composition: CompositionTotals,
): PendingStage[] {
  const pending: PendingStage[] = [];
  for (const g of groups) {
    const enemy = enemiesRaw[String(g.enemyId)] as RawEnemy | undefined;
    if (!enemy) {
      throw new Error(`waves.${key}: unknown enemy "${String(g.enemyId)}"`);
    }
    const count = num(g.count);
    const hpEach = num(enemy.hp) * (num(g.hpMul) > 0 ? num(g.hpMul) : 1);
    const dmgMul = num(g.damageMul) > 0 ? num(g.damageMul) : 1;
    const hp = count * hpEach;
    const damage = count * num(enemy.damage) * dmgMul;
    const wallDamage = count * num(enemy.combat?.wall?.damage) * dmgMul;
    d.enemyCount += count;
    d.totalHp += hp;
    d.totalDamage += damage;
    d.totalWallDamage += wallDamage;
    if (isRangedBody(enemy)) composition.rangedDamage += damage;
    const lastMs = num(g.atMs) + Math.max(0, count - 1) * num(g.intervalMs);
    d.spawnSpanSec = Math.max(d.spawnSpanSec, lastMs / 1000);
    if (count > 0) {
      pending.push({
        hpEach,
        stage: {
          enemyCount: count,
          totalHp: hp,
          totalDamage: damage,
          totalWallDamage: wallDamage,
          startSec: num(g.atMs) / 1000,
          spanSec: (Math.max(0, count - 1) * num(g.intervalMs)) / 1000,
        },
      });
    }
  }
  return pending;
}

/**
 * Flag each stage as all-elite or all-chaff against the night's mean enemy HP
 * (one stage per group), push them in spawn order, and return the night's
 * elite HP share.
 */
function addStages(d: NightDifficulty, pending: readonly PendingStage[]): void {
  const meanHp = d.enemyCount > 0 ? d.totalHp / d.enemyCount : 0;
  let eliteHp = 0;
  for (const { stage, hpEach } of pending) {
    const elite = isEliteGroup(hpEach, 1, meanHp);
    stage.eliteHpShare = elite ? 1 : 0;
    if (elite) eliteHp += stage.totalHp;
    d.stages!.push(stage);
  }
  d.stages!.sort((a, b) => a.startSec - b.startSec);
  d.eliteHpShare = d.totalHp > 0 ? Math.min(1, eliteHp / d.totalHp) : 0;
}

export function waveDifficulties(
  wavesRaw: unknown,
  enemiesRaw: unknown,
): NightDifficulty[] {
  if (!isRecord(wavesRaw) || !isRecord(enemiesRaw)) {
    throw new Error("waves.json and enemies.json must be objects");
  }
  const out: NightDifficulty[] = [];
  for (const [key, row] of Object.entries(wavesRaw)) {
    const night = Number(key);
    if (!Number.isInteger(night) || !isRecord(row)) continue;
    const groups = Array.isArray(row.groups) ? (row.groups as RawGroup[]) : [];
    const d: NightDifficulty = {
      night,
      rewardGold: num(row.rewardGold),
      enemyCount: 0,
      totalHp: 0,
      totalDamage: 0,
      totalWallDamage: 0,
      spawnSpanSec: 0,
      stages: [],
    };
    const composition: CompositionTotals = { rangedDamage: 0 };
    const pending = addGroups(d, groups, enemiesRaw, key, composition);
    addStages(d, pending);
    d.composition = {
      rangedDamageShare:
        d.totalDamage > 0
          ? Math.min(1, composition.rangedDamage / d.totalDamage)
          : 0,
    };
    out.push(d);
  }
  return out.sort((a, b) => a.night - b.night);
}

export type SimData = {
  catalog: GearCatalog;
  loot: LootConfig;
  shops: ShopsConfig;
  consumables: ConsumablesConfig;
  buildings: Record<string, BuildingDef>;
  nights: NightDifficulty[];
  spells: SpellDefinition[];
  talents: TalentCatalog;
  structures: StructuresConfig;
  /** Wall defense tiers from `wall_defenses.json` (follow-up 10). */
  wallDefenses: WallDefensesConfig;
};

/**
 * Validate the raw files with the game's own normalizers and install them as
 * the active configs, so shared game code (loot, shops, saves) reads them.
 */
export function loadSimData(raw: SimRawData): SimData {
  const catalog = normalizeItems(raw.items);
  const loot = normalizeLoot(raw.loot);
  const shops = normalizeShops(raw.shops);
  const consumables = normalizeConsumables(raw.consumables);
  const talents = normalizeTalents(raw.talents);
  const { endlessPanelDefaultConcurrent: _ui, ...tuning } =
    normalizePlayerConfig(
      raw.player as Parameters<typeof normalizePlayerConfig>[0],
    );
  const spells = normalizeSpellCatalog(
    raw.spells as Parameters<typeof normalizeSpellCatalog>[0],
  );
  const structures = normalizeStructures(raw.structures);
  setStructuresConfig(structures);
  const wallDefenses = normalizeWallDefenses(raw.wall_defenses);
  setWallDefensesConfig(wallDefenses);
  if (!isRecord(raw.buildings))
    throw new Error("buildings.json must be an object");
  const buildings = raw.buildings as Record<string, BuildingDef>;
  setGearCatalog(catalog);
  setLootConfig(loot);
  setShopsConfig(shops);
  setConsumablesConfig(consumables);
  applyPlayerTuning(tuning);
  applyGameplay(normalizeGameplay(gameplayJson));
  setSpellCatalog(spells);
  setTalentCatalog(talents);
  return {
    catalog,
    loot,
    shops,
    consumables,
    buildings,
    nights: waveDifficulties(raw.waves, raw.enemies),
    spells,
    talents,
    structures,
    wallDefenses,
  };
}
