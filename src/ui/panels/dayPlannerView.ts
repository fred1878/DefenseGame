import type {
  DayActivitiesConfig,
  DayActivityDef,
  DayReward,
} from "../../core/data/normalizeDayActivities";
import type { QuestDef, QuestsConfig } from "../../core/data/normalizeQuests";
import type { DaySegment, SaveGame } from "../../core/save/saveTypes";
import {
  DAY_SEGMENT_ORDER,
  areaUnlocked,
  canStartActivity,
} from "../../systems/dayRules";

/** Tabs of the day planner (`docs/ADVENTURE.md`). */
export type DayPlannerTab = "activities" | "quests";

export type DaySegmentPill = {
  id: DaySegment;
  label: string;
  spent: boolean;
  current: boolean;
};

export type DayPlannerCard = {
  id: string;
  label: string;
  /** Location · start segments · duration. */
  meta: string;
  /** Reward archetype chips. */
  chips: string;
  /** Why the card cannot be committed yet (empty when ready). */
  detail: string;
  ready: boolean;
};

export type DayPlannerQuestCard = {
  id: string;
  label: string;
  /** Status · giver or current step kind. */
  meta: string;
  /** Current step objective. */
  objective: string;
  /** What the player can do with the step now. */
  detail: string;
  /** True when the evening turn-in can run now. */
  canTurnIn: boolean;
};

export type DayPlannerView = {
  night: number;
  goldLabel: string;
  segments: DaySegmentPill[];
  activeRunId: string | null;
  cards: DayPlannerCard[];
  quests: DayPlannerQuestCard[];
  emptyText: string;
};

const SEGMENT_LABEL: Record<DaySegment, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
};

const REWARD_LABEL: Record<string, string> = {
  gold: "Gold",
  loot: "Loot",
  nightBuff: "Night buff",
  townMaterial: "Material",
  unlockShop: "Shop unlock",
  allyContract: "Ally",
  permanentUpgrade: "Permanent",
  talentPoint: "Talent point",
  flag: "Unlock",
  unlockArea: "New area",
};

export function segmentLabel(segment: DaySegment): string {
  return SEGMENT_LABEL[segment];
}

function durationLabel(duration: number): string {
  if (duration === 0) return "Instant";
  if (duration === 3) return "Whole day";
  return `${duration} ${duration === 1 ? "segment" : "segments"}`;
}

function humanize(value: string): string {
  const spaced = value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const STEP_KIND_LABEL: Record<string, string> = {
  completeActivity: "Complete activity",
  eveningTurnIn: "Evening turn in",
};

function stepKindLabel(kind: string): string {
  return STEP_KIND_LABEL[kind] ?? humanize(kind);
}

function rewardChip(reward: DayReward): string {
  return REWARD_LABEL[reward.kind] ?? humanize(reward.kind);
}

function locationLine(def: DayActivityDef): string {
  if (def.routeId) return humanize(def.routeId);
  if (def.adventureMapId) return humanize(def.adventureMapId);
  return "Town";
}

/**
 * Rows the planner lists: unlocked area, inside the night window, and
 * exclusive rows only in an unspent matching segment.
 */
function activityListed(save: SaveGame, def: DayActivityDef): boolean {
  const day = save.day;
  // A committed run stays on the planner after a won night pushes the
  // calendar past its night window, so the player can still resume it.
  if (day?.activeRun?.activityId === def.id) return true;
  if (!areaUnlocked(save, def)) return false;
  if (save.night < def.nightMin) return false;
  if (def.nightMax !== undefined && save.night > def.nightMax) return false;
  if (!day || !def.exclusive) return true;
  return def.segments.includes(day.segment) && !day.spent.includes(day.segment);
}

function cardFor(
  save: SaveGame,
  def: DayActivityDef,
  cfg: DayActivitiesConfig,
): DayPlannerCard {
  const check = canStartActivity(save, def.id, cfg);
  return {
    id: def.id,
    label: def.label,
    meta: [
      locationLine(def),
      def.segments.map(segmentLabel).join(" / "),
      durationLabel(def.durationSegments),
    ].join(" · "),
    chips: def.rewards.map(rewardChip).join(" · "),
    detail: check.ok ? "" : check.message,
    ready: check.ok,
  };
}

function questListed(save: SaveGame, quest: QuestDef): boolean {
  const status = save.quests?.progress?.[quest.id]?.status ?? "available";
  if (status === "completed" || status === "expired") return false;
  if (save.night < quest.nightMin) return false;
  if (quest.nightMax !== undefined && save.night > quest.nightMax) return false;
  if (quest.requiresFlags.some((flag) => !save.flags.includes(flag))) {
    return false;
  }
  return !quest.prerequisiteQuestIds.some(
    (id) => save.quests?.progress?.[id]?.status !== "completed",
  );
}

function questCardFor(
  save: SaveGame,
  quest: QuestDef,
  cfg: DayActivitiesConfig,
): DayPlannerQuestCard {
  const progress = save.quests?.progress?.[quest.id];
  const active = progress?.status === "active";
  const index = Math.min(progress?.stepIndex ?? 0, quest.steps.length - 1);
  const step = quest.steps[index]!;
  const objective = step.objective ?? stepKindLabel(step.kind);
  if (!active) {
    return {
      id: quest.id,
      label: quest.label,
      meta: `Available · ${humanize(quest.giver)}`,
      objective,
      detail: "Accept this quest first.",
      canTurnIn: false,
    };
  }
  let detail = "Complete this step on the board.";
  let canTurnIn = false;
  if (step.kind === "eveningTurnIn") {
    canTurnIn = save.day?.segment === "evening";
    detail = canTurnIn ? "Free. No time spent." : "Only in the evening.";
  } else if (step.kind === "completeActivity") {
    const id = step.activityId!;
    const check = canStartActivity(save, id, cfg);
    detail = check.ok ? `Ready: ${check.def.label}.` : check.message;
  }
  return {
    id: quest.id,
    label: quest.label,
    meta: `Active · ${stepKindLabel(step.kind)}`,
    objective,
    detail,
    canTurnIn,
  };
}

/** Pure view of the day planner for the current save and tab. */
export function dayPlannerView(
  save: SaveGame,
  cfg: DayActivitiesConfig,
  tab: DayPlannerTab,
  questsCfg: QuestsConfig = { quests: [] },
): DayPlannerView {
  const day = save.day;
  const view: DayPlannerView = {
    night: save.night,
    goldLabel: `${save.gold}g`,
    segments: DAY_SEGMENT_ORDER.map((id) => ({
      id,
      label: segmentLabel(id),
      spent: day?.spent.includes(id) ?? false,
      current: day?.segment === id,
    })),
    activeRunId: day?.activeRun?.activityId ?? null,
    cards: [],
    quests: [],
    emptyText: "",
  };
  if (tab === "quests") {
    view.quests = questsCfg.quests
      .filter((quest) => questListed(save, quest))
      .map((quest) => questCardFor(save, quest, cfg));
    if (view.quests.length === 0) view.emptyText = "No quests yet.";
    return view;
  }
  view.cards = cfg.activities
    .filter((def) => activityListed(save, def))
    .map((def) => cardFor(save, def, cfg));
  if (view.cards.length === 0) view.emptyText = "Nothing to do this segment.";
  return view;
}
