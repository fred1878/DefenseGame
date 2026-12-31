import type { ItemDraft } from "../../gear/itemGen";
import type { SpellId } from "../../content/spells";
import type { SpellBarPage } from "../../content/spellBarPages";
import type { SaveGear } from "../../gear/gearTypes";
import type { SaveShops } from "../../gear/shops";
import type {
  PlacedStructure,
  SaveDefense,
} from "../../structures/structureTypes";
import type { SaveTalents } from "../../talents/talentTypes";
import type { WallDefenseId } from "../../wallDefenses/wallDefenseTypes";
import type { AllySquadOrder } from "./allySquadOrder";

/**
 * v2: gear (items + equipped slots) added; `player.weaponId` removed.
 * v3: item traits and the learned-trait list added.
 * v4: the siege engine split; an old ballista above L1 becomes a catapult.
 * v5: the palisade ladder lost its middle rung (its L3 art is the L2 again and
 *     the old L2 stone fence is the `wall` type).
 * v6: the daytime planner (`day`, absent until the first won night; see
 *     docs/ADVENTURE.md). Older saves are not migrated for daytime fields.
 * v7: castle-wall tier is `wall` L2 only; a saved `palisade` above L1 becomes
 *     `wall` at the same level.
 * Bump this and add a `SAVE_MIGRATIONS` step (with a fixture) for any save
 * change that cannot be read as-is.
 */
export const SAVE_VERSION = 8;

export type SaveSpellBar = {
  /** One spell id per slot; empty string = unassigned (8 slots, 4×2 grid) */
  slots: SpellId[];
  /** Spell ids with auto-cast enabled (long-press); follows the spell, not the slot index. */
  autoCastSpellIds: SpellId[];
  /**
   * Loadout pages (`SPELL_BAR_PAGE_COUNT`); `slots` / `autoCastSpellIds`
   * mirror `pages[activePage]`, which is what defense reads. Filled in on
   * load, so an older save can omit both.
   */
  pages?: SpellBarPage[];
  activePage?: number;
  /** @deprecated Migrated to `autoCastSpellIds` on load. */
  autoCast?: boolean[];
};

export type SaveGame = {
  night: number;
  gold: number;
  /**
   * Seed this run's gameplay rolls grow from. Shown in the debug menu; replay
   * a reported run with `?seed=<this number>`.
   */
  runSeed: number;
  buildings: Record<string, number>;
  townWallHp: number;
  townWallHpMax: number;
  player: {
    hp: number;
    /** Base max HP plus gear `maxHp` (kept in sync by `syncPlayerHpMax`). */
    hpMax: number;
  };
  gear: SaveGear;
  /**
   * Unique ids this save has found, and the night each was first acquired.
   * Older saves omit it; `normalizeSave` fills `{}`.
   */
  discoveredUniques: Record<string, number>;
  /**
   * Codex set ids this run has been paid for (`UNIQUE_SETS`). A set pays once,
   * so a second run can pay it again. Older saves omit it; `normalizeSave`
   * fills `[]`.
   */
  claimedUniqueSets: string[];
  /** Potion / bomb charges by `consumables.json` id. */
  consumables: Record<string, number>;
  /** Trader stock for the current day. */
  shops: SaveShops;
  /** Learned talent ranks and points earned (`talents.json`). */
  talents: SaveTalents;
  /** Trait ids learned at the Traitwright, imprintable onto items. */
  learnedTraits: string[];
  spellBar: SaveSpellBar;
  /** Fortify layout: placed structures and sandbox layouts (see docs/STRUCTURES.md). */
  defense: SaveDefense;
  /** Day planner calendar day. Absent until the first won night after night 1. */
  day?: SaveDay;
  /** Quest progress keyed by quest id (`quests.json`; see docs/ADVENTURE.md). */
  quests?: { progress: Record<string, SaveQuestProgress> };
  /** Adventure areas unlocked by day content. */
  adventure?: { unlockedAreaIds: string[] };
  /** Cap-raise material stacks (`town_materials.json`). */
  materials?: Record<string, number>;
  /** Raised town/Fortify caps bought with cap materials (`save.caps`). */
  caps?: SaveCaps;
  /** Next-night buffs from day content (`night_buffs.json`). */
  nightBuffs?: SaveNightBuff[];
  /** Support ally contracts (`allies.json`). */
  allies?: Array<{
    allyId: string;
    nightsLeft: number;
    /** Optional lane override from `night_watch_briefing`. */
    spawnLane?: "north" | "south";
  }>;
  /**
   * Last chosen contract-ally squad order. Older saves omit it and load as
   * Follow. Follow itself is omitted so a fresh run stays compact.
   */
  allySquadOrder?: AllySquadOrder;
  /** One-time unlock ids (`permanents.json`). */
  permanents?: string[];
  /**
   * Chosen tier level per multi-tier wall defense (Wall Sentry, Pitch Spouts,
   * Wall Scorpion). Absent entry = use the highest unlocked tier. Older saves
   * omit it; `normalizeSave` drops unknown, locked and malformed entries.
   */
  wallDefenseChoices?: Partial<Record<WallDefenseId, number>>;
  flags: string[];
  /**
   * Debug-menu settings for this run. Older saves omit it; `normalizeSave`
   * fills the defaults. Switching slots applies that slot's copy.
   */
  debug: SaveDebug;
};

/**
 * Debug menu state stored with a run: pixel-render toggles, world scale, SFX
 * volume and cheats. Draw overlays (hitboxes, ranges, touch, paths, FPS) stay
 * on the session. Fullscreen stays a device gesture.
 */
export type SaveDebug = {
  worldTextureFilter: "nearest" | "linear" | "hybrid";
  cameraRoundPixels: boolean;
  rendererRoundPixels: boolean;
  scaleAutoRound: boolean;
  worldPixelScale: number;
  sfxVolumePercent: number;
  infiniteGold: boolean;
  infiniteTalentPoints: boolean;
  /** Debug cheat: player spells ignore cooldown. */
  zeroSpellCooldown: boolean;
  /** Debug cheat: enemies do not aggro on or swing at the player. */
  disablePlayerAggro: boolean;
  /** Debug cheat: the night wall does not lose HP from enemy hits. */
  infiniteWallHp: boolean;
  /** Debug cheat: the player's palisades, turrets and kegs keep their HP. */
  infiniteStructureHp: boolean;
};

/** One of the three calendar-day segments (`docs/ADVENTURE.md`). */
export type DaySegment = "morning" | "afternoon" | "evening";

/** A committed adventure that has not finished yet. */
export type SaveDayActiveRun = {
  activityId: string;
  routeLeg?: number;
  adventureState?: unknown;
  /** True after this outing has rolled its one random event. */
  randomEventRolled?: boolean;
  /** Rolled event id, or empty when the outing rolled a miss. */
  randomEventId?: string;
  /** Route leg that owns the rolled event's combat effects. */
  randomEventLeg?: number;
};

/** Rollback target for abandoning a committed activity. */
export type SaveDaySnapshot = {
  segment: DaySegment;
  spent: DaySegment[];
};

/** The current calendar day in town; reset on a won night, kept on a loss. */
export type SaveDay = {
  segment: DaySegment;
  spent: DaySegment[];
  beforeCommit?: SaveDaySnapshot;
  activeRun?: SaveDayActiveRun;
  /** Menu branch picks for this day (cleared on the won-night reset). */
  lastMenuChoices?: Record<string, string>;
  /** Activity id → campaign night when its cooldown clock started. */
  activityCooldownAnchor?: Record<string, number>;
};

export type SaveNightBuff = {
  buffId: string;
  nightsLeft: number;
};

/**
 * Raised town / Fortify caps bought with cap materials (`town_materials.json`).
 * One canonical field per cap; values are raise counts (or a flag for resin).
 */
export type SaveCaps = {
  /** Raised max upgrade level per town building id (e.g. `wall`). */
  buildings?: Record<string, number>;
  /** Raised structure-slot cap. */
  structureSlots?: number;
  /** Raised Fortify build-band row cap. */
  buildBandRows?: number;
  /** Trap charge refill discount flag from resin. */
  trapChargeDiscount?: boolean;
};

export type SaveQuestProgress = {
  status: "available" | "active" | "completed" | "expired";
  stepIndex: number;
  choices?: Record<string, string>;
  counters?: Record<string, number>;
  startedNight?: number;
};

/** End state of a committed adventure run (`systems/adventureEndRules.ts`). */
export type AdventureResult = {
  /** `day_activities.json` id of the committed run. */
  activityId: string;
  /** True when the run met its objective; a wipe or Flee is false. */
  won: boolean;
  /** Drops from triggers that already fired during the run (kept on a loss too). */
  drops?: ItemDraft[];
  /** On a won route leg: next leg index; omit on a single map or final leg. */
  nextRouteLeg?: number;
};

export type NightResult = {
  won: boolean;
  goldEarned: number;
  wallDamage: number;
  night: number;
  /** Gear rolled at night end; added to the bag by `applyNightResult`. */
  drops?: ItemDraft[];
  /** Base-layout structures after the night (HP, charges, ruins, wear); campaign nights only. */
  structures?: PlacedStructure[];
};
