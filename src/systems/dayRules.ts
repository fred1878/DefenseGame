import type {
  DayActivitiesConfig,
  DayActivityDef,
} from "../core/data/normalizeDayActivities";
import type { DayShopsConfig } from "../core/data/normalizeDayShops";
import type {
  DaySegment,
  SaveDay,
  SaveDaySnapshot,
  SaveGame,
} from "../core/save/saveTypes";
import { getDayActivitiesConfig } from "../content/dayActivitiesConfig";
import { getDayShopsConfig } from "../content/dayShopsConfig";
import { BLACKSMITH_REROLL_FLAG } from "../core/save/dayTonightFlags";
import { getGearCatalog } from "../gear/gearCatalog";
import { blacksmithStockCount, defaultShopContext } from "../gear/shops";
import type { QuestsConfig } from "../core/data/normalizeQuests";
import { getQuestsConfig } from "../content/questsConfig";
import { applyDayRewards } from "./dayRewards";
import { advanceActivityQuests } from "./questRules";
import { resolveActivityRewards } from "./dayRewardResolve";
import { unlockedPermanentLine } from "./permanents";
import {
  type DayShopContext,
  defaultDayShopContext,
  ensureDayShopSession,
  isDayShopUnlocked,
  pruneDayShopSessions,
} from "./dayShopRules";

/**
 * Day planner rules (`docs/ADVENTURE.md`): canStart, commit (charge time on
 * commit, snapshot for abandon), and abandon rollback. Pure: the caller saves.
 */

export const DAY_SEGMENT_ORDER: readonly DaySegment[] = [
  "morning",
  "afternoon",
  "evening",
];

export type DayStartBlockReason =
  | "no-day"
  | "unknown"
  | "locked-night"
  | "ended-night"
  | "segment"
  | "segment-spent"
  | "not-enough-time"
  | "cooldown"
  | "flags"
  | "area";

export type DayStartCheck =
  | { ok: true; def: DayActivityDef }
  | {
      ok: false;
      reason: DayStartBlockReason;
      def: DayActivityDef | undefined;
      message: string;
    };

function activityById(
  cfg: DayActivitiesConfig,
  id: string,
): DayActivityDef | undefined {
  return cfg.activities.find((activity) => activity.id === id);
}

function flagsSatisfied(save: SaveGame, def: DayActivityDef): boolean {
  const flags = def.flags;
  if (!flags) return true;
  if (flags.requiresAll?.some((flag) => !save.flags.includes(flag))) {
    return false;
  }
  if (
    flags.requiresAny &&
    flags.requiresAny.length > 0 &&
    !flags.requiresAny.some((flag) => save.flags.includes(flag))
  ) {
    return false;
  }
  return true;
}

/** Whether the save has unlocked the area required by an activity row. */
export function areaUnlocked(save: SaveGame, def: DayActivityDef): boolean {
  const required = def.requiresAreaId;
  if (!required) return true;
  const unlocked = save.adventure?.unlockedAreaIds;
  return unlocked?.includes(required) ?? false;
}

function block(
  reason: DayStartBlockReason,
  def: DayActivityDef | undefined,
  message: string,
): DayStartCheck {
  return { ok: false, reason, def, message };
}

function cooldownLeft(
  day: SaveDay,
  def: DayActivityDef,
  night: number,
): number {
  if (def.cooldownNights === undefined) return 0;
  const anchor = day.activityCooldownAnchor?.[def.id];
  if (anchor === undefined) return 0;
  return Math.max(0, anchor + def.cooldownNights - night);
}

/** Unspent segments from the current segment onward. */
function freeSegments(day: SaveDay): DaySegment[] {
  const start = DAY_SEGMENT_ORDER.indexOf(day.segment);
  return DAY_SEGMENT_ORDER.slice(start).filter(
    (segment) => !day.spent.includes(segment),
  );
}

/**
 * Segments a whole day consumes: morning and afternoon (the doc keeps the
 * evening open after a whole-day activity); shorter activities consume their
 * own duration from the current segment.
 */
function segmentsNeeded(duration: number): number {
  return duration === 3 ? 2 : duration;
}

/** Whether `id` can be committed right now (night window, flags, area, time, cooldown). */
export type DayStartOptions = {
  /** Override the loaded day shop catalog (tests). */
  dayShops?: DayShopsConfig;
};

function blacksmithRushBlock(
  save: SaveGame,
  def: DayActivityDef,
): DayStartCheck | null {
  const grantsRush = def.rewards.some(
    (reward) =>
      reward.kind === "flag" && reward.flagId === BLACKSMITH_REROLL_FLAG,
  );
  if (!grantsRush) return null;
  if (blacksmithStockCount(save, defaultShopContext(getGearCatalog())) > 0) {
    return null;
  }
  return block("flags", def, "Upgrade the blacksmith first.");
}

function shopSessionBlock(
  save: SaveGame,
  def: DayActivityDef,
  day: SaveDay,
  options: DayStartOptions,
): DayStartCheck | null {
  if (!def.shopId) return null;
  const shops = options.dayShops ?? getDayShopsConfig();
  const shop = shops.shops.find((row) => row.id === def.shopId);
  if (!shop || !isDayShopUnlocked(save, shop)) {
    return block("flags", def, "Locked for now.");
  }
  if (!shop.segments.includes(day.segment)) {
    const when = shop.segments.join(" or ");
    return block("segment", def, `Only in the ${when}.`);
  }
  return null;
}

function timeBlock(day: SaveDay, def: DayActivityDef): DayStartCheck | null {
  if (!def.segments.includes(day.segment)) {
    const when = def.segments.join(" or ");
    return block("segment", def, `Only in the ${when}.`);
  }
  if (day.spent.includes(day.segment)) {
    return block("segment-spent", def, "That time is spent.");
  }
  if (def.durationSegments === 3 && day.segment !== "morning") {
    return block("segment", def, "A whole-day activity starts in the morning.");
  }
  if (freeSegments(day).length < segmentsNeeded(def.durationSegments)) {
    return block("not-enough-time", def, "Not enough time left today.");
  }
  return null;
}

function cooldownBlock(
  day: SaveDay,
  def: DayActivityDef,
  night: number,
): DayStartCheck | null {
  const left = cooldownLeft(day, def, night);
  if (left <= 0) return null;
  return block(
    "cooldown",
    def,
    `Available in ${left} ${left === 1 ? "night" : "nights"}.`,
  );
}

export function canStartActivity(
  save: SaveGame,
  id: string,
  cfg: DayActivitiesConfig = getDayActivitiesConfig(),
  options: DayStartOptions = {},
): DayStartCheck {
  const def = activityById(cfg, id);
  if (!def) return block("unknown", undefined, "Unknown activity.");
  const day = save.day;
  if (!day) {
    return block(
      "no-day",
      def,
      "The day planner opens after your first won night.",
    );
  }
  if (save.night < def.nightMin) {
    return block("locked-night", def, `Opens night ${def.nightMin}.`);
  }
  if (def.nightMax !== undefined && save.night > def.nightMax) {
    return block("ended-night", def, `Ended after night ${def.nightMax}.`);
  }
  if (!flagsSatisfied(save, def)) {
    return block("flags", def, "Locked for now.");
  }
  if (
    def.rewards.some((reward) => reward.kind === "allySpawnLane") &&
    !save.allies?.length
  ) {
    return block("flags", def, "Needs an active companion.");
  }
  if (!areaUnlocked(save, def)) {
    return block("area", def, "Explore this area first.");
  }
  const rushBlock = blacksmithRushBlock(save, def);
  if (rushBlock) return rushBlock;
  const shopBlock = shopSessionBlock(save, def, day, options);
  if (shopBlock) return shopBlock;
  const blockedTime = timeBlock(day, def);
  if (blockedTime) return blockedTime;
  const blockedCooldown = cooldownBlock(day, def, save.night);
  if (blockedCooldown) return blockedCooldown;
  return { ok: true, def };
}

function orderedSegments(spent: Set<DaySegment>): DaySegment[] {
  return DAY_SEGMENT_ORDER.filter((segment) => spent.has(segment));
}

/** Charge `duration` segments from the current day; returns the new day state. */
function chargeSegments(day: SaveDay, duration: number): SaveDaySnapshot {
  if (duration === 0) {
    return { segment: day.segment, spent: [...day.spent] };
  }
  const spent = new Set<DaySegment>(day.spent);
  if (duration === 3) {
    spent.add("morning");
    spent.add("afternoon");
    return { segment: "evening", spent: orderedSegments(spent) };
  }
  const start = DAY_SEGMENT_ORDER.indexOf(day.segment);
  let taken = 0;
  let last: DaySegment = day.segment;
  for (let i = start; i < DAY_SEGMENT_ORDER.length && taken < duration; i++) {
    const segment = DAY_SEGMENT_ORDER[i]!;
    if (spent.has(segment)) continue;
    spent.add(segment);
    last = segment;
    taken += 1;
  }
  let next: DaySegment = "evening";
  const lastIndex = DAY_SEGMENT_ORDER.indexOf(last);
  for (let j = lastIndex + 1; j < DAY_SEGMENT_ORDER.length; j++) {
    const segment = DAY_SEGMENT_ORDER[j]!;
    if (!spent.has(segment)) {
      next = segment;
      break;
    }
  }
  return { segment: next, spent: orderedSegments(spent) };
}

export type DayCommitResult =
  | { ok: true; save: SaveGame; def: DayActivityDef; message: string }
  | { ok: false; reason: DayStartBlockReason; message: string };

/**
 * Commit an activity: charge its segments now, snapshot the day for abandon,
 * set `activeRun` for an adventure, start the cooldown clock, and resolve
 * non-adventure rows (flag + reward lines) at once.
 */
export type DayCommitOptions = DayStartOptions & {
  /** Shop context for rolling a `shopSession` vendor's stock. */
  shopCtx?: DayShopContext;
  /** Quest catalog used to advance menu, town, and meta steps. */
  quests?: QuestsConfig;
};

function nextDayAfterCommit(
  day: SaveDay,
  def: DayActivityDef,
  charged: SaveDaySnapshot,
  night: number,
): SaveDay {
  const snapshot =
    def.durationSegments > 0 ||
    def.kind === "adventure" ||
    def.kind === "defense"
      ? { segment: day.segment, spent: [...day.spent] }
      : undefined;
  const anchors =
    def.cooldownNights !== undefined
      ? { ...day.activityCooldownAnchor, [def.id]: night }
      : day.activityCooldownAnchor;
  const activeRun =
    def.kind === "adventure" || def.kind === "defense"
      ? { activityId: def.id }
      : day.activeRun;
  return {
    segment: charged.segment,
    spent: charged.spent,
    ...(snapshot ? { beforeCommit: snapshot } : {}),
    ...(activeRun ? { activeRun } : {}),
    ...(day.lastMenuChoices ? { lastMenuChoices: day.lastMenuChoices } : {}),
    ...(anchors ? { activityCooldownAnchor: anchors } : {}),
  };
}

function completeNonAdventure(next: SaveGame, def: DayActivityDef): SaveGame {
  if (def.kind === "adventure" || def.kind === "defense") return next;
  const flag = def.setsFlagOnComplete;
  const withFlag =
    flag && !next.flags.includes(flag)
      ? { ...next, flags: [...next.flags, flag] }
      : next;
  return applyDayRewards(withFlag, resolveActivityRewards(def, withFlag.night));
}

function openShopSession(
  next: SaveGame,
  def: DayActivityDef,
  day: SaveDay,
  options: DayCommitOptions,
): SaveGame {
  if (def.kind !== "shopSession" || !def.shopId) return next;
  const shops = options.dayShops ?? getDayShopsConfig();
  const shop = shops.shops.find((row) => row.id === def.shopId)!;
  return ensureDayShopSession(
    next,
    shop,
    day.segment,
    options.shopCtx ?? defaultDayShopContext(),
  );
}

export function commitActivity(
  save: SaveGame,
  id: string,
  cfg: DayActivitiesConfig = getDayActivitiesConfig(),
  options: DayCommitOptions = {},
): DayCommitResult {
  const check = canStartActivity(
    save,
    id,
    cfg,
    options.dayShops ? { dayShops: options.dayShops } : {},
  );
  if (!check.ok) {
    return { ok: false, reason: check.reason, message: check.message };
  }
  const def = check.def;
  const day = save.day!;
  const duration = def.durationSegments;
  const nextDay = nextDayAfterCommit(
    day,
    def,
    chargeSegments(day, duration),
    save.night,
  );
  let next: SaveGame = pruneDayShopSessions(
    { ...save, day: nextDay },
    nextDay.segment,
  );
  next = completeNonAdventure(next, def);
  if (def.kind !== "adventure" && def.kind !== "defense") {
    next = advanceActivityQuests(
      next,
      def.id,
      options.quests ?? getQuestsConfig(),
    );
  }
  next = openShopSession(next, def, day, options);
  const spent = duration > 0 ? "Time spent." : "Done.";
  const unlocked = unlockedPermanentLine(save, next);
  const message = unlocked
    ? `${def.label} — ${spent}\n${unlocked}`
    : `${def.label} — ${spent}`;
  return { ok: true, save: next, def, message };
}

export type DayAbandonResult =
  | { ok: true; save: SaveGame }
  | { ok: false; message: string };

/**
 * Abandon the committed outing: restore the pre-commit day (no time spent),
 * clear `activeRun`, and remove that activity's cooldown anchor.
 */
export function abandonRun(save: SaveGame): DayAbandonResult {
  const day = save.day;
  const active = day?.activeRun;
  if (!day || !active) {
    return { ok: false, message: "No committed outing to abandon." };
  }
  const restored = day.beforeCommit;
  let anchors = day.activityCooldownAnchor;
  if (anchors && active.activityId in anchors) {
    const { [active.activityId]: _removed, ...others } = anchors;
    anchors = Object.keys(others).length > 0 ? others : undefined;
  }
  const nextDay: SaveDay = {
    segment: restored ? restored.segment : day.segment,
    spent: restored ? [...restored.spent] : [...day.spent],
    ...(day.lastMenuChoices ? { lastMenuChoices: day.lastMenuChoices } : {}),
    ...(anchors ? { activityCooldownAnchor: anchors } : {}),
  };
  return { ok: true, save: { ...save, day: nextDay } };
}
