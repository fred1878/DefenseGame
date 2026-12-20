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
import { createDefaultSaveDebug, normalizeSaveDebug } from "./saveDebug";
import type { NightResult, SaveGame, SaveSpellBar } from "./saveTypes";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { awardNightTalentPoints } from "../../talents/talentLearning";
import { normalizeSaveTalents } from "../../talents/talentNormalize";
import { createEmptyTalents } from "../../talents/talentRanks";
import { saveTalentBonus } from "../../talents/talentRuntime";
import { UNIQUE_SETS } from "../../gear/uniqueSets";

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
  return syncPlayerHpMax({
    ...base,
    ...save,
    player: mergePlayerWithoutLegacyMoveSpeed(base.player, save.player),
    runSeed: normalizeRunSeed(save.runSeed),
    gear: normalizeSaveGear(save.gear, getGearCatalog()),
    discoveredUniques: normalizeDiscoveredUniques(save.discoveredUniques),
    claimedUniqueSets: normalizeClaimedUniqueSets(save.claimedUniqueSets),
    consumables: normalizeSaveConsumables(save.consumables),
    shops: normalizeSaveShops(save.shops),
    talents: normalizeSaveTalents(
      save.talents,
      getTalentCatalog(),
      (save.night ?? 1) - 1,
    ),
    buildings: { ...base.buildings, ...save.buildings },
    learnedTraits: normalizeLearnedTraits(save.learnedTraits),
    defense: normalizeSaveDefense(save.defense),
    spellBar,
    debug: normalizeSaveDebug(save.debug),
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

/** Ensures save values allow starting a new defense night after a loss (wall or player at 0). */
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

/** Apply gold, wall damage, night advance and bag drops; keep overflow-sale totals. */
export function applyNightResultDetailed(
  save: SaveGame,
  result: NightResult,
  catalog: GearCatalog = getGearCatalog(),
  loot?: LootConfig,
): NightResultApplication {
  // New day in town: both shops restock on the next visit.
  const next = {
    ...save,
    night: save.night + (result.won ? 1 : 0),
    shops: { trader: null, blacksmith: null, requests: null },
    talents: awardNightTalentPoints(
      getTalentCatalog(),
      save.talents,
      result.won,
    ),
  };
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
