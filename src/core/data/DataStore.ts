import { applyDamageNumbers } from "../../config/damageNumbers";
import { normalizeDamageNumbers } from "./normalizeDamageNumbers";
import { applyGameplay } from "../../config/gameplay";
import { normalizeGameplay } from "./normalizeGameplay";
import type { EnemyBehaviorId } from "../enemyBehaviorIds";
import type { DamageType } from "../../combat/rules/damageTypes";
import { deriveGroundTapAutoCastSpellIds } from "../../content/spellGroundTapCast";
import type { SpellDefinition } from "../../content/spells";
import { setSpellCatalog } from "../../content/spells";
import { applyDefenseMaps } from "./applyDefenseMaps";
import { applyEnemyAi } from "../../config/enemy";
import {
  applyEnemyBodyRadii,
  applyEntityPhysics,
} from "../../entities/entityPhysics";
import { applyPlayerTuning } from "../../config/player";
import {
  normalizeDefenseMaps,
  resolveDefenseMap,
  type DefenseMapsFileInput,
} from "./normalizeDefenseMaps";
import {
  normalizeEntityPhysics,
  type EntityPhysicsInput,
} from "./normalizeEntityPhysics";
import { normalizeEnemyAi, type EnemyAiInput } from "./normalizeEnemyAi";
import type { EnemyCombatPartial } from "../enemyTuning";
import { assertEnemyResolvedCombat, normalizeEnemyRow } from "./normalizeEnemy";
import { normalizeHitFlash, type HitFlashInput } from "./normalizeHitFlash";
import {
  normalizeSpellInput,
  type SpellInputConfigInput,
} from "./normalizeSpellInput";
import {
  normalizePlayerConfig,
  type PlayerConfig,
  type PlayerConfigInput,
} from "./normalizePlayer";
import {
  normalizeSpellCatalog,
  shadowformMechanicsFromCatalog,
} from "./normalizeSpells";
import type { ShadowformMechanics } from "../../config/shadowformMechanics";
import { applyHitFlashConfig } from "../../config/hitFlash";
import { applySpellInputTuning } from "../../config/spellInput";
import { applyShadowformMechanics } from "../../config/shadowformMechanics";
import {
  normalizeTownLayout,
  type TownLayoutInput,
} from "./normalizeTownLayout";
import type { TownBuildingDef, TownLayoutDef } from "./townBuildingTypes";
import { normalizeItems } from "./normalizeItems";
import { setGearCatalog } from "../../gear/gearCatalog";
import { setTalentCatalog } from "../../talents/talentCatalog";
import type { TalentCatalog } from "../../talents/talentTypes";
import { normalizeTalents } from "./normalizeTalents";
import { setLootConfig, type LootConfig } from "../../gear/loot";
import { normalizeLoot } from "./normalizeLoot";
import { setConsumablesConfig } from "../../gear/consumables";
import { setShopsConfig } from "../../gear/shops";
import { normalizeConsumables } from "./normalizeConsumables";
import { normalizeShops } from "./normalizeShops";
import { normalizeStructures } from "./normalizeStructures";
import { setStructuresConfig } from "../../structures/structuresConfig";
import { normalizeDayActivities } from "./normalizeDayActivities";
import {
  normalizeAdventureMaps,
  type AdventureMapsConfig,
} from "./normalizeAdventureMaps";
import {
  normalizeAdventureRoutes,
  type AdventureRoutesConfig,
} from "./normalizeAdventureRoutes";
import {
  normalizeAdventureEncounters,
  type AdventureEncountersConfig,
} from "./normalizeAdventureEncounters";
import {
  normalizeAdventureRandomEvents,
  type AdventureRandomEventsConfig,
} from "./normalizeAdventureRandomEvents";
import {
  normalizeDayRewardProfiles,
  type DayRewardProfilesConfig,
} from "./normalizeDayRewardProfiles";
import { normalizeQuests, type QuestsConfig } from "./normalizeQuests";
import {
  normalizeNightBuffs,
  type NightBuffsConfig,
} from "./normalizeNightBuffs";
import {
  normalizeTownMaterials,
  type TownMaterialsConfig,
} from "./normalizeTownMaterials";
import { normalizeAllies, type AlliesConfig } from "./normalizeAllies";
import { normalizeDayShops, type DayShopsConfig } from "./normalizeDayShops";
import {
  normalizePermanents,
  type PermanentsConfig,
} from "./normalizePermanents";
import {
  normalizeDayDefenseEncounters,
  type DayDefenseEncountersConfig,
} from "./normalizeDayDefenseEncounters";
import { setDayActivitiesConfig } from "../../content/dayActivitiesConfig";
import { setQuestsConfig } from "../../content/questsConfig";
import { setDayRewardProfilesConfig } from "../../content/dayRewardProfilesConfig";
import { setNightBuffsConfig } from "../../content/nightBuffsConfig";
import { setPermanentsConfig } from "../../content/permanentsConfig";
import { setDayShopsConfig } from "../../content/dayShopsConfig";
import { normalizeWallDefenses } from "./normalizeWallDefenses";
import { setWallDefensesConfig } from "../../wallDefenses/wallDefensesConfig";
import type { GearCatalog } from "../../gear/gearTypes";

export type EnemyDef = {
  hp: number;
  speedWu: number;
  damage: number;
  damageType: DamageType;
  weight: number;
  challengeRating: number;
  behavior: EnemyBehaviorId;
  textureKey: string;
  displayName: string;
  bodyRadiusWu: number;
  /** Set on a wave-group copy at or above `waves.eliteHpMul` (elite look + aura). */
  elite?: boolean;
  /** Elite bonus picked for the wave group (see `core/eliteModifiers.ts`). */
  eliteModifier?: import("../eliteModifiers").EliteModifierId;
  /** Nav cells of detour accepted before bashing a structure (breach AI); default `structures.json` breach block. */
  breachDetourCells?: number;
  /** Multiplier on `combat.wall.damage` against structures; default `structures.json` breach block. */
  structureDamageMul?: number;
  /**
   * Art is a free stand-in for the final sprite (see CREDITS.md). Presentation
   * only: gameplay reads nothing from it.
   */
  placeholderArt?: boolean;
  combat: EnemyCombatPartial;
};

export type WaveGroup = {
  atMs: number;
  enemyId: string;
  count: number;
  intervalMs: number;
  /**
   * Optional HP multiplier for this group (default 1). Groups at 2× or more
   * spawn as "Elite" enemies (nameplate prefix).
   */
  hpMul?: number;
  /**
   * Optional damage multiplier for this group (default 1): scales the enemy's
   * hit, wall hit and ranged / charge damage.
   */
  damageMul?: number;
};

export type WaveDef = {
  rewardGold: number;
  groups: WaveGroup[];
};

export type BuildingDef = {
  maxLevel: number;
  costByLevel: number[];
  effect: string;
};

export class DataStore {
  enemies: Record<string, EnemyDef> = {};
  waves: Record<string, WaveDef> = {};
  buildings: Record<string, BuildingDef> = {};
  townBuildings: Record<string, TownBuildingDef> = {};
  townLayout: TownLayoutDef = { buildingDisplayScale: 1, slots: [] };
  spells: SpellDefinition[] = [];
  shadowformMechanics!: ShadowformMechanics;
  player!: PlayerConfig;
  items!: GearCatalog;
  loot!: LootConfig;
  talents!: TalentCatalog;
  adventureMaps!: AdventureMapsConfig;
  adventureRoutes!: AdventureRoutesConfig;
  adventureEncounters!: AdventureEncountersConfig;
  adventureRandomEvents!: AdventureRandomEventsConfig;
  dayRewardProfiles!: DayRewardProfilesConfig;
  quests!: QuestsConfig;
  nightBuffs!: NightBuffsConfig;
  townMaterials!: TownMaterialsConfig;
  allies!: AlliesConfig;
  dayShops!: DayShopsConfig;
  permanents!: PermanentsConfig;
  dayDefenseEncounters!: DayDefenseEncountersConfig;

  defenseDataReady = false;
  private defenseDataPromise: Promise<void> | null = null;

  async loadTownBoot(baseUrl = ""): Promise<void> {
    const prefix = baseUrl.replace(/\/?$/, "/");
    const talentsFile = fetchJson<unknown>(`${prefix}data/talents.json`);
    // Handled below; avoid an unhandled rejection if the batch fails first.
    talentsFile.catch(() => undefined);
    const [
      buildings,
      townBuildings,
      townLayout,
      playerFile,
      itemsFile,
      lootFile,
      consumablesFile,
      shopsFile,
      gameplayFile,
      structuresFile,
      dayActivitiesFile,
      dayDefenseEncountersFile,
      adventureMapsFile,
      adventureRoutesFile,
      adventureEncountersFile,
      adventureRandomEventsFile,
      dayRewardProfilesFile,
      questsFile,
      nightBuffsFile,
      townMaterialsFile,
      alliesFile,
      dayShopsFile,
      permanentsFile,
      wallDefensesFile,
    ] = await Promise.all([
      fetchJson<Record<string, BuildingDef>>(`${prefix}data/buildings.json`),
      fetchJson<Record<string, TownBuildingDef>>(
        `${prefix}data/town_buildings.json`,
      ),
      fetchJson<TownLayoutInput>(`${prefix}data/town_layout.json`),
      fetchJson<PlayerConfigInput>(`${prefix}data/player.json`),
      fetchJson<unknown>(`${prefix}data/items.json`),
      fetchJson<unknown>(`${prefix}data/loot.json`),
      fetchJson<unknown>(`${prefix}data/consumables.json`),
      fetchJson<unknown>(`${prefix}data/shops.json`),
      fetchJson<unknown>(`${prefix}data/gameplay.json`),
      fetchJson<unknown>(`${prefix}data/structures.json`),
      fetchJson<unknown>(`${prefix}data/day_activities.json`),
      fetchJson<unknown>(`${prefix}data/day_defense_encounters.json`),
      fetchJson<unknown>(`${prefix}data/adventure-maps.json`),
      fetchJson<unknown>(`${prefix}data/adventure_routes.json`),
      fetchJson<unknown>(`${prefix}data/adventure_encounters.json`),
      fetchJson<unknown>(`${prefix}data/adventure_random_events.json`),
      fetchJson<unknown>(`${prefix}data/day_reward_profiles.json`),
      fetchJson<unknown>(`${prefix}data/quests.json`),
      fetchJson<unknown>(`${prefix}data/night_buffs.json`),
      fetchJson<unknown>(`${prefix}data/town_materials.json`),
      fetchJson<unknown>(`${prefix}data/allies.json`),
      fetchJson<unknown>(`${prefix}data/day_shops.json`),
      fetchJson<unknown>(`${prefix}data/permanents.json`),
      fetchJson<unknown>(`${prefix}data/wall_defenses.json`),
    ]);
    applyGameplay(normalizeGameplay(gameplayFile));
    this.buildings = buildings;
    this.townBuildings = townBuildings;
    this.townLayout = normalizeTownLayout(townLayout);
    this.player = normalizePlayerConfig(playerFile);
    const { endlessPanelDefaultConcurrent: _ui, ...playerTuning } = this.player;
    applyPlayerTuning(playerTuning);
    this.items = normalizeItems(itemsFile);
    setGearCatalog(this.items);
    this.loot = normalizeLoot(lootFile);
    setLootConfig(this.loot);
    setConsumablesConfig(normalizeConsumables(consumablesFile));
    setShopsConfig(normalizeShops(shopsFile));
    setStructuresConfig(normalizeStructures(structuresFile));
    setDayActivitiesConfig(normalizeDayActivities(dayActivitiesFile));
    this.dayDefenseEncounters = normalizeDayDefenseEncounters(
      dayDefenseEncountersFile,
    );
    this.adventureMaps = normalizeAdventureMaps(adventureMapsFile);
    this.adventureRoutes = normalizeAdventureRoutes(adventureRoutesFile);
    this.adventureEncounters = normalizeAdventureEncounters(
      adventureEncountersFile,
    );
    this.adventureRandomEvents = normalizeAdventureRandomEvents(
      adventureRandomEventsFile,
    );
    this.dayRewardProfiles = normalizeDayRewardProfiles(dayRewardProfilesFile);
    setDayRewardProfilesConfig(this.dayRewardProfiles);
    this.quests = normalizeQuests(questsFile);
    setQuestsConfig(this.quests);
    this.nightBuffs = normalizeNightBuffs(nightBuffsFile);
    setNightBuffsConfig(this.nightBuffs);
    this.townMaterials = normalizeTownMaterials(townMaterialsFile);
    this.allies = normalizeAllies(alliesFile);
    this.dayShops = normalizeDayShops(dayShopsFile);
    setDayShopsConfig(this.dayShops);
    this.permanents = normalizePermanents(permanentsFile);
    setPermanentsConfig(this.permanents);
    setWallDefensesConfig(normalizeWallDefenses(wallDefensesFile));
    this.talents = normalizeTalents(await talentsFile);
    setTalentCatalog(this.talents);
  }

  async loadDefenseData(baseUrl = ""): Promise<void> {
    const prefix = baseUrl.replace(/\/?$/, "/");
    const [
      enemies,
      waves,
      spellsFile,
      defenseMaps,
      entityPhysics,
      enemyAi,
      hitFlash,
      spellInput,
      damageNumbers,
    ] = await Promise.all([
      fetchJson<Record<string, EnemyDef>>(`${prefix}data/enemies.json`),
      fetchJson<Record<string, WaveDef>>(`${prefix}data/waves.json`),
      fetchJson<{ spells: SpellDefinition[] }>(`${prefix}data/spells.json`),
      fetchJson<DefenseMapsFileInput>(`${prefix}data/defense-maps.json`),
      fetchJson<EntityPhysicsInput>(`${prefix}data/entity-physics.json`),
      fetchJson<EnemyAiInput>(`${prefix}data/enemy-ai.json`),
      fetchJson<HitFlashInput>(`${prefix}data/hit-flash.json`),
      fetchJson<SpellInputConfigInput>(`${prefix}data/spell_input.json`),
      fetchJson<unknown>(`${prefix}data/damage-numbers.json`),
    ]);
    applyDamageNumbers(normalizeDamageNumbers(damageNumbers));
    this.enemies = Object.fromEntries(
      Object.entries(enemies).map(([id, row]) => [
        id,
        normalizeEnemyRow(id, row),
      ]),
    );
    applyEnemyBodyRadii(this.enemies);
    this.waves = waves;
    this.spells = normalizeSpellCatalog(spellsFile);
    setSpellCatalog(this.spells);
    applyDefenseMaps(defenseMaps, requestedDefenseMapId());
    applyEntityPhysics(normalizeEntityPhysics(entityPhysics));
    for (const [id, row] of Object.entries(this.enemies)) {
      assertEnemyResolvedCombat(id, row);
    }
    applyEnemyAi(normalizeEnemyAi(enemyAi));
    applyHitFlashConfig(normalizeHitFlash(hitFlash));
    const spellInputTuning = normalizeSpellInput(spellInput);
    applySpellInputTuning({
      ...spellInputTuning,
      groundTapAutoCastSpellIds: deriveGroundTapAutoCastSpellIds(this.spells),
    });
    this.shadowformMechanics = shadowformMechanicsFromCatalog(this.spells);
    applyShadowformMechanics(this.shadowformMechanics);
    this.defenseMaps = normalizeDefenseMaps(defenseMaps);
    this.campaignDefenseMapId = resolveDefenseMap(
      this.defenseMaps,
      requestedDefenseMapId(),
    ).id;
    this.defenseDataReady = true;
  }

  ensureDefenseDataLoaded(baseUrl = ""): Promise<void> {
    if (this.defenseDataReady) return Promise.resolve();
    if (this.defenseDataPromise) return this.defenseDataPromise;
    this.defenseDataPromise = this.loadDefenseData(baseUrl).catch((err) => {
      this.defenseDataPromise = null;
      throw err;
    });
    return this.defenseDataPromise;
  }

  async loadAll(baseUrl = ""): Promise<void> {
    await this.loadTownBoot(baseUrl);
    await this.loadDefenseData(baseUrl);
  }

  defenseMaps!: ReturnType<typeof normalizeDefenseMaps>;

  /** The map Boot applied: the `?map=` override or the file's default. */
  campaignDefenseMapId = "";

  getDayDefenseEncounter(id: string) {
    return this.dayDefenseEncounters?.encounters.find((row) => row.id === id);
  }

  getWaveForNight(night: number): WaveDef | undefined {
    const direct = this.waves[String(night)];
    if (direct) return direct;
    let best: number | null = null;
    for (const key of Object.keys(this.waves)) {
      const n = Number(key);
      if (!Number.isFinite(n)) continue;
      if (n <= night && (best === null || n > best)) best = n;
    }
    if (best !== null) return this.waves[String(best)];
    return this.waves["1"];
  }

  resetDefenseDataForTests(): void {
    this.defenseDataReady = false;
    this.defenseDataPromise = null;
  }
}

/** `?map=<id>` replays a named night map (e.g. `?map=night-field`); default otherwise. */
function requestedDefenseMapId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const id = new URLSearchParams(window.location.search).get("map")?.trim();
  return id || undefined;
}

/** A dropped request, a 429 or an edge 5xx gets two more tries before Boot gives up. */
const JSON_FETCH_ATTEMPTS = 3;
const JSON_FETCH_RETRY_MS = 250;
/** Random spread added to the fallback wait so many clients do not retry together. */
const JSON_FETCH_RETRY_JITTER_MS = 150;
/** Longest Retry-After wait; a header asking for minutes must not hold Boot. */
const JSON_FETCH_MAX_RETRY_AFTER_MS = 10_000;
/**
 * A request that never answers must not hang the load for the session. A tab
 * that went to sleep can keep its request pending with no error, and a night
 * start waits on this data. Each attempt is aborted at this age and retried.
 */
export const JSON_FETCH_STALL_MS = 15_000;

/** 4xx other than 429 means the file is really missing or blocked, so stop. */
function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The Retry-After header value, or null when the response has no headers. */
function retryAfterHeader(res: Response): string | null {
  const headers = res.headers as Headers | undefined;
  return headers ? headers.get("retry-after") : null;
}

/** Parse a Retry-After value (delay-seconds or HTTP-date) into milliseconds. */
function parseRetryAfterMs(value: string | null, now: number): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) return null;
  return Math.max(0, at - now);
}

/**
 * Wait before the next attempt: the server's Retry-After when it sends one
 * (capped), else a growing backoff with random jitter.
 */
function retryDelayMs(attempt: number, res?: Response): number {
  if (res) {
    const retryAfter = parseRetryAfterMs(retryAfterHeader(res), Date.now());
    if (retryAfter !== null) {
      return Math.min(retryAfter, JSON_FETCH_MAX_RETRY_AFTER_MS);
    }
  }
  return (
    JSON_FETCH_RETRY_MS * attempt +
    Math.floor(Math.random() * JSON_FETCH_RETRY_JITTER_MS)
  );
}

async function fetchJson<T>(url: string): Promise<T> {
  let failure = new Error(`Failed to load ${url}`);
  let delayMs = 0;
  for (let attempt = 1; attempt <= JSON_FETCH_ATTEMPTS; attempt += 1) {
    if (attempt > 1) await wait(delayMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), JSON_FETCH_STALL_MS);
    let retryable = false;
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (res.ok) return (await res.json()) as T;
      failure = new Error(`Failed to load ${url}: ${res.status}`);
      retryable = isRetryableStatus(res.status);
      if (retryable) delayMs = retryDelayMs(attempt, res);
    } catch (err) {
      // Network drop, CORS, a truncated body or a request that never answered:
      // worth one more try.
      failure = controller.signal.aborted
        ? new Error(`Timed out loading ${url}`)
        : err instanceof Error
          ? err
          : new Error(`Failed to load ${url}`);
      retryable = true;
      delayMs = retryDelayMs(attempt);
    } finally {
      clearTimeout(timer);
    }
    if (!retryable) break;
  }
  throw failure;
}
