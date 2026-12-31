import { tuning } from "../../tuning/gameTuning";
import { basePlayerTuning } from "../../config/player";
import { getGearCatalog } from "../../gear/gearCatalog";
import { gearStatsFor } from "../../gear/itemStats";
import { addLootToSave, type LootConfig } from "../../gear/loot";
import type { GearCatalog } from "../../gear/gearTypes";
import { normalizeSaveShops } from "../../gear/shops";
import { createEmptyGear, normalizeSaveGear } from "../../gear/saveGear";
import {
  createDefaultAutoCastSpellIds,
  normalizeAutoCastSpellIds,
} from "../../content/spellBarAutoCast";
import { createDefaultSpellBarSlots } from "../../content/spells";
import { spellBarFromPages, spellBarPages } from "../../content/spellBarPages";
import { normalizeBarSlots } from "../../content/spellBarSortSlots";
import {
  createEmptySaveDefense,
  normalizeSaveDefense,
} from "../../structures/saveDefense";
import { clearTonightFlags } from "./dayTonightFlags";
import { createDefaultSaveDebug, normalizeSaveDebug } from "./saveDebug";
import {
  DEFAULT_ALLY_SQUAD_ORDER,
  normalizeAllySquadOrder,
} from "./allySquadOrder";
import type {
  AdventureResult,
  DaySegment,
  NightResult,
  SaveDay,
  SaveDayActiveRun,
  SaveDaySnapshot,
  SaveCaps,
  SaveGame,
  SaveNightBuff,
  SaveSpellBar,
} from "./saveTypes";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { awardNightTalentPoints } from "../../talents/talentLearning";
import { normalizeSaveTalents } from "../../talents/talentNormalize";
import { createEmptyTalents } from "../../talents/talentRanks";
import { saveTalentBonus } from "../../talents/talentRuntime";
import { UNIQUE_SETS } from "../../gear/uniqueSets";
import { normalizeWallDefenseChoices } from "./wallDefenseChoices";

export function createNewSave(): SaveGame {
  const wallMax = tuning("gameplay").wall.baseHp;
  return {
    night: 1,
    gold: 0,
    runSeed: newRunSeed(),
    buildings: { wall: 0 },
    townWallHp: wallMax,
    townWallHpMax: wallMax,
    player: {
      hp: basePlayerTuning().maxHp,
      hpMax: basePlayerTuning().maxHp,
    },
    gear: createEmptyGear(),
    discoveredUniques: {},
    claimedUniqueSets: [],
    consumables: {},
    shops: { trader: null, blacksmith: null, requests: null },
    talents: createEmptyTalents(getTalentCatalog()),
    learnedTraits: [],
    spellBar: spellBarFromPages(
      spellBarPages({
        slots: createDefaultSpellBarSlots(),
        autoCastSpellIds: createDefaultAutoCastSpellIds(),
      }),
    ),
    defense: createEmptySaveDefense(),
    flags: [],
    debug: createDefaultSaveDebug(),
  };
}

const LEGACY_SPELL_ID: Record<string, string> = {
  nova: "fire_nova",
  fireball: "fire_bolt",
  // Water Bolt became Water Totem; an old bar slot keeps its place.
  water_bolt: "water_totem",
};

/** One pass: legacy ids remapped, pages built, active page mirrored. */
function normalizeSpellBar(raw?: Partial<SaveSpellBar>): SaveSpellBar {
  const base = createNewSave().spellBar;
  const slots = normalizeBarSlots(raw?.slots ?? base.slots);
  const autoCastSpellIds = normalizeAutoCastSpellIds(slots, raw);
  return spellBarFromPages(
    spellBarPages(
      {
        slots,
        autoCastSpellIds,
        pages: raw?.pages,
        activePage: raw?.activePage,
      },
      (id) => LEGACY_SPELL_ID[id] ?? id,
    ),
  );
}

export type LegacySavePlayer = Partial<SaveGame["player"]> & {
  moveSpeed?: number;
  weaponId?: string;
};

export function mergePlayerWithoutLegacyMoveSpeed(
  base: SaveGame["player"],
  raw?: LegacySavePlayer,
): SaveGame["player"] {
  if (!raw) return { ...base };
  const { moveSpeed: _legacy, weaponId: _weapon, ...rest } = raw;
  return { ...base, ...rest };
}

/**
 * Same-version compatibility fixes (legacy spell ids, missing fields).
 * Not a schema bump — callers still reject `version !== SAVE_VERSION`.
 */
export function normalizeSave(
  save: SaveGame & {
    spellBar?: SaveGame["spellBar"];
    player?: LegacySavePlayer;
  },
): SaveGame {
  return migrateSave(save);
}

function migrateSave(
  save: SaveGame & {
    spellBar?: SaveGame["spellBar"];
    player?: LegacySavePlayer;
  },
): SaveGame {
  const base = createNewSave();
  const spellBar = normalizeSpellBar(save.spellBar);
  const {
    day: rawDay,
    caps: rawCaps,
    wallDefenseChoices: rawChoices,
    allySquadOrder: rawOrder,
    ...rest
  } = save;
  const day = normalizeSaveDay(rawDay);
  const caps = normalizeSaveCaps(rawCaps);
  const buildings = { ...base.buildings, ...save.buildings };
  const wallDefenseChoices = normalizeWallDefenseChoices(
    rawChoices,
    buildings.wall ?? 0,
  );
  const relicUnlocked =
    Array.isArray(save.permanents) && save.permanents.includes("relic_slot");
  return syncPlayerHpMax({
    ...base,
    ...rest,
    ...(day ? { day } : {}),
    ...(caps ? { caps } : {}),
    player: mergePlayerWithoutLegacyMoveSpeed(base.player, save.player),
    runSeed: normalizeRunSeed(save.runSeed),
    gear: normalizeSaveGear(save.gear, getGearCatalog(), relicUnlocked),
    discoveredUniques: normalizeDiscoveredUniques(save.discoveredUniques),
    claimedUniqueSets: normalizeClaimedUniqueSets(save.claimedUniqueSets),
    consumables: normalizeSaveConsumables(save.consumables),
    shops: normalizeSaveShops(save.shops),
    talents: normalizeSaveTalents(
      save.talents,
      getTalentCatalog(),
      (save.night ?? 1) - 1,
    ),
    buildings,
    ...(wallDefenseChoices ? { wallDefenseChoices } : {}),
    learnedTraits: normalizeLearnedTraits(save.learnedTraits),
    defense: normalizeSaveDefense(save.defense),
    spellBar,
    debug: normalizeSaveDebug(save.debug),
    ...(normalizeAllySquadOrder(rawOrder) === DEFAULT_ALLY_SQUAD_ORDER
      ? {}
      : { allySquadOrder: normalizeAllySquadOrder(rawOrder) }),
  });
}

/**
 * A fresh run seed. Deliberately not drawn from `Math.random`: creating or
 * normalising a save must not advance the shared stream (the scene harnesses
 * count on a save write consuming nothing).
 */
function newRunSeed(): number {
  return Date.now() >>> 0;
}

/** A save from before run seeds (or a bad value) gets a seed of its own. */
function normalizeRunSeed(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return newRunSeed();
  return Math.abs(Math.floor(raw)) >>> 0;
}

/**
 * Learned trait ids: known traits only, deduped. `saveGear` does the same for
 * the trait ids stored on items, so a removed or renamed trait cannot linger in
 * either place and show up as a chip nobody can act on.
 */
function normalizeLearnedTraits(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const traits = getGearCatalog().traits;
  const out = new Set<string>();
  for (const id of raw) {
    if (typeof id === "string" && traits[id]) out.add(id);
  }
  return [...out];
}

/**
 * Unique ids that still exist in the catalog, each mapped to a positive whole
 * night. Unknown ids, bad nights and removed uniques are dropped.
 */
function normalizeDiscoveredUniques(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const uniques = getGearCatalog().uniques;
  const out: Record<string, number> = {};
  for (const [id, night] of Object.entries(raw)) {
    if (!uniques[id]) continue;
    if (typeof night !== "number" || !Number.isFinite(night) || night < 1) {
      continue;
    }
    out[id] = Math.floor(night);
  }
  return out;
}

/**
 * Set ids the codex knows, deduped. A removed set leaves the save, so a stale
 * id cannot keep a reward paid for a set that no longer exists.
 */
function normalizeClaimedUniqueSets(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(UNIQUE_SETS.map((set) => set.id));
  const out = new Set<string>();
  for (const id of raw) {
    if (typeof id === "string" && known.has(id)) out.add(id);
  }
  return [...out];
}

function isDaySegment(value: unknown): value is DaySegment {
  return value === "morning" || value === "afternoon" || value === "evening";
}

function normalizeDaySegments(raw: unknown): DaySegment[] {
  if (!Array.isArray(raw)) return [];
  const out: DaySegment[] = [];
  for (const value of raw) {
    if (isDaySegment(value) && !out.includes(value)) out.push(value);
  }
  return out;
}

function normalizeDaySnapshot(raw: unknown): SaveDaySnapshot | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const row = raw as Record<string, unknown>;
  if (!isDaySegment(row.segment)) return undefined;
  return { segment: row.segment, spent: normalizeDaySegments(row.spent) };
}

function normalizeActiveRun(raw: unknown): SaveDayActiveRun | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const row = raw as Record<string, unknown>;
  if (typeof row.activityId !== "string" || row.activityId.length === 0) {
    return undefined;
  }
  const routeLeg =
    typeof row.routeLeg === "number" && Number.isFinite(row.routeLeg)
      ? Math.max(0, Math.floor(row.routeLeg))
      : undefined;
  return {
    activityId: row.activityId,
    ...(routeLeg !== undefined ? { routeLeg } : {}),
    ...(row.adventureState !== undefined
      ? { adventureState: row.adventureState }
      : {}),
    ...normalizeActiveRunEvent(row),
  };
}

function normalizeActiveRunEvent(
  row: Record<string, unknown>,
): Pick<
  SaveDayActiveRun,
  "randomEventRolled" | "randomEventId" | "randomEventLeg"
> {
  const randomEventId =
    typeof row.randomEventId === "string" ? row.randomEventId : undefined;
  const randomEventLeg =
    typeof row.randomEventLeg === "number" &&
    Number.isFinite(row.randomEventLeg)
      ? Math.max(0, Math.floor(row.randomEventLeg))
      : undefined;
  return {
    ...(row.randomEventRolled === true ? { randomEventRolled: true } : {}),
    ...(randomEventId !== undefined ? { randomEventId } : {}),
    ...(randomEventLeg !== undefined ? { randomEventLeg } : {}),
  };
}

function normalizeStringChoices(
  raw: unknown,
): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key.length > 0 && typeof value === "string" && value.length > 0) {
      out[key] = value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeNightAnchors(
  raw: unknown,
): Record<string, number> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key.length > 0 && typeof value === "number" && Number.isFinite(value)) {
      out[key] = Math.max(1, Math.floor(value));
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Missing or malformed `day` stays absent: older saves have no calendar day. */
function normalizeSaveDay(raw: unknown): SaveDay | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const row = raw as Record<string, unknown>;
  const segment = isDaySegment(row.segment) ? row.segment : "morning";
  const spent = normalizeDaySegments(row.spent);
  const beforeCommit = normalizeDaySnapshot(row.beforeCommit);
  const activeRun = normalizeActiveRun(row.activeRun);
  const lastMenuChoices = normalizeStringChoices(row.lastMenuChoices);
  const activityCooldownAnchor = normalizeNightAnchors(
    row.activityCooldownAnchor,
  );
  return {
    segment,
    spent,
    ...(beforeCommit ? { beforeCommit } : {}),
    ...(activeRun ? { activeRun } : {}),
    ...(lastMenuChoices ? { lastMenuChoices } : {}),
    ...(activityCooldownAnchor ? { activityCooldownAnchor } : {}),
  };
}

/**
 * New calendar day after a won night: back to morning, time unspent, rollback
 * and menu picks cleared. A committed outing (`activeRun`) survives the night,
 * and cooldown clocks keep running.
 */
function dayAfterWonNight(day: SaveDay | undefined): SaveDay {
  return {
    segment: "morning",
    spent: [],
    ...(day?.activeRun ? { activeRun: day.activeRun } : {}),
    ...(day?.activityCooldownAnchor
      ? { activityCooldownAnchor: { ...day.activityCooldownAnchor } }
      : {}),
  };
}

function normalizeCapCount(raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  return Math.max(0, Math.floor(raw));
}

/** Keep only the canonical cap fields; drop malformed values and unknown cap keys. */
function normalizeSaveCaps(raw: unknown): SaveCaps | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const row = raw as Record<string, unknown>;
  const out: SaveCaps = {};
  const structureSlots = normalizeCapCount(row.structureSlots);
  if (structureSlots !== undefined) out.structureSlots = structureSlots;
  const buildBandRows = normalizeCapCount(row.buildBandRows);
  if (buildBandRows !== undefined) out.buildBandRows = buildBandRows;
  if (typeof row.trapChargeDiscount === "boolean") {
    out.trapChargeDiscount = row.trapChargeDiscount;
  }
  if (
    row.buildings &&
    typeof row.buildings === "object" &&
    !Array.isArray(row.buildings)
  ) {
    const buildings: Record<string, number> = {};
    for (const [id, n] of Object.entries(
      row.buildings as Record<string, unknown>,
    )) {
      if (typeof n === "number" && Number.isFinite(n) && n >= 0) {
        buildings[id] = Math.floor(n);
      }
    }
    if (Object.keys(buildings).length > 0) out.buildings = buildings;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeSaveConsumables(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(raw)) {
    if (typeof n === "number" && Number.isFinite(n) && n >= 1) {
      out[id] = Math.floor(n);
    }
  }
  return out;
}

/**
 * Max HP = `player.json` maxHp + equipped gear + talents. A higher cap adds the gain to
 * current HP (like the wall upgrade); a lower cap clamps it.
 */
export function syncPlayerHpMax(save: SaveGame): SaveGame {
  const flat = gearStatsFor(
    getGearCatalog(),
    save.gear,
    saveTalentBonus(save),
  ).flat;
  const hpMax = Math.max(
    1,
    Math.round(
      (basePlayerTuning().maxHp + flat.maxHp) *
        Math.max(0, 1 + flat.maxHpPct / 100),
    ),
  );
  const prevMax = save.player.hpMax;
  if (hpMax === prevMax) return save;
  const gained = Math.max(0, hpMax - prevMax);
  const hp = Math.max(1, Math.min(hpMax, save.player.hp + gained));
  return { ...save, player: { ...save.player, hp, hpMax } };
}

/** Prepare a save for the next defense night (full wall HP; player healed if down). */
export function prepareDefenseNight(save: SaveGame): SaveGame {
  const next: SaveGame = {
    ...save,
    player: { ...save.player },
    buildings: { ...save.buildings },
    spellBar: {
      ...save.spellBar,
      slots: [...save.spellBar.slots],
      autoCastSpellIds: [...save.spellBar.autoCastSpellIds],
      ...(save.spellBar.pages
        ? {
            pages: save.spellBar.pages.map((page) => ({
              ...page,
              slots: [...page.slots],
              autoCastSpellIds: [...page.autoCastSpellIds],
            })),
          }
        : {}),
    },
    flags: [...save.flags],
  };
  // Every night starts with the wall at full max HP (no wall wear or repair).
  next.townWallHp = next.townWallHpMax;
  if (next.player.hp <= 0) {
    next.player.hp = next.player.hpMax;
  }
  return next;
}

/** Persist player HP after endless training without meta rewards; the wall resets full. */
export function applyEndlessRunExit(
  save: SaveGame,
  playerHp: number,
): SaveGame {
  const hp = Math.min(save.player.hpMax, Math.max(0, Math.floor(playerHp)));
  return {
    ...save,
    townWallHp: save.townWallHpMax,
    player: { ...save.player, hp: hp > 0 ? hp : save.player.hp },
  };
}

export type NightResultApplication = {
  save: SaveGame;
  soldGold: number;
  soldCount: number;
};

export type AdventureResultApplication = {
  save: SaveGame;
  soldGold: number;
  soldCount: number;
};

/**
 * Persist the end of an adventure run: triggered drops enter the bag (overflow
 * auto-sells like a night drop), and the run stops being active. A won route
 * leg that continues keeps `activeRun` with the next leg.
 */
export function applyAdventureResultDetailed(
  save: SaveGame,
  result: AdventureResult,
  catalog: GearCatalog = getGearCatalog(),
  loot?: LootConfig,
): AdventureResultApplication {
  const added = result.drops?.length
    ? addLootToSave(save, result.drops, catalog, loot, save.night)
    : { save, soldGold: 0, soldCount: 0 };
  const day = added.save.day;
  if (!day) return added;
  const nextLeg = result.won ? result.nextRouteLeg : undefined;
  const activeRun =
    nextLeg === undefined
      ? undefined
      : {
          ...(day.activeRun ?? { activityId: result.activityId }),
          activityId: result.activityId,
          routeLeg: nextLeg,
        };
  const { beforeCommit, activeRun: _activeRun, ...rest } = day;
  return {
    ...added,
    save: {
      ...added.save,
      day: {
        ...rest,
        ...(nextLeg !== undefined && beforeCommit ? { beforeCommit } : {}),
        ...(activeRun ? { activeRun } : {}),
      },
    },
  };
}

/** Won-night tick: every night buff loses one night and expired ones drop. */
function tickNightBuffDurations(list: SaveNightBuff[]): SaveNightBuff[] {
  return list
    .map((buff) => ({ ...buff, nightsLeft: buff.nightsLeft - 1 }))
    .filter((buff) => buff.nightsLeft > 0);
}

/** Won-night tick: every ally contract loses one night and expired ones drop. */
function tickAllyContracts(
  list: NonNullable<SaveGame["allies"]>,
): NonNullable<SaveGame["allies"]> {
  return list
    .map((ally) => ({ ...ally, nightsLeft: ally.nightsLeft - 1 }))
    .filter((ally) => ally.nightsLeft > 0);
}

/** Apply gold, wall damage, night advance and bag drops; keep overflow-sale totals. */
export function applyNightResultDetailed(
  save: SaveGame,
  result: NightResult,
  catalog: GearCatalog = getGearCatalog(),
  loot?: LootConfig,
): NightResultApplication {
  // New day in town: both shops restock on the next visit; unlocked segment
  // vendors stay unlocked. A won night starts a fresh morning; a lost night
  // leaves the calendar day exactly as it was.
  const { segmentShops, ...baseShops } = save.shops;
  const next: SaveGame = {
    ...save,
    night: save.night + (result.won ? 1 : 0),
    shops: {
      ...baseShops,
      ...(result.won || !segmentShops ? {} : { segmentShops }),
      trader: null,
      blacksmith: null,
      requests: null,
    },
    talents: awardNightTalentPoints(
      getTalentCatalog(),
      save.talents,
      result.won,
    ),
    ...(result.won ? { day: dayAfterWonNight(save.day) } : {}),
  };
  const lostFlag = "night_lost";
  if (result.won) {
    next.flags = clearTonightFlags({
      ...next,
      flags: next.flags.filter((flag) => flag !== lostFlag),
    }).flags;
  } else if (!next.flags.includes(lostFlag)) {
    next.flags = [...next.flags, lostFlag];
  }
  if (result.won && save.nightBuffs?.length) {
    const nightBuffs = tickNightBuffDurations(save.nightBuffs);
    if (nightBuffs.length > 0) next.nightBuffs = nightBuffs;
    else delete next.nightBuffs;
  }
  if (result.won && save.allies?.length) {
    const allies = tickAllyContracts(save.allies);
    if (allies.length > 0) next.allies = allies;
    else delete next.allies;
  }
  next.gold = save.gold + result.goldEarned;
  // Wall damage matters during the night; the next night starts at full HP.
  next.townWallHp = save.townWallHpMax;
  if (result.structures) {
    next.defense = { ...save.defense, structures: result.structures };
  }
  if (result.won) {
    next.player = {
      ...next.player,
      hp: Math.min(
        next.player.hpMax,
        next.player.hp + tuning("gameplay").nightEnd.winHealHp,
      ),
    };
  }
  if (result.drops?.length) {
    const added = addLootToSave(next, result.drops, catalog, loot, save.night);
    return {
      save: added.save,
      soldGold: added.soldGold,
      soldCount: added.soldCount,
    };
  }
  return { save: next, soldGold: 0, soldCount: 0 };
}

export function applyNightResult(
  save: SaveGame,
  result: NightResult,
): SaveGame {
  return applyNightResultDetailed(save, result).save;
}

export function wallHpBonusFromBuildings(
  buildings: Record<string, number>,
): number {
  const wallLevel = buildings.wall ?? 0;
  return wallLevel * tuning("gameplay").wall.hpPerLevel;
}
