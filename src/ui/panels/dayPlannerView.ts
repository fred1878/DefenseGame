import type {
  DayActivitiesConfig,
  DayActivityDef,
  DayReward,
} from "../../core/data/normalizeDayActivities";
import type { AlliesConfig } from "../../core/data/normalizeAllies";
import type { AdventureMapsConfig } from "../../core/data/normalizeAdventureMaps";
import type { AdventureRoutesConfig } from "../../core/data/normalizeAdventureRoutes";
import type { EnemyDef, WaveDef } from "../../core/data/DataStore";
import type { DayRewardProfilesConfig } from "../../core/data/normalizeDayRewardProfiles";
import type { QuestStep, QuestsConfig } from "../../core/data/normalizeQuests";
import type { DaySegment, SaveGame } from "../../core/save/saveTypes";
import { getDayShopsConfig } from "../../content/dayShopsConfig";
import {
  DAY_SEGMENT_ORDER,
  areaUnlocked,
  canStartActivity,
} from "../../systems/dayRules";
import { isDayShopUnlocked } from "../../systems/dayShopRules";
import { hasPermanent, permanentUnlockLabel } from "../../systems/permanents";
import {
  canTurnInQuestStep,
  questBoard,
  type QuestBoardEntry,
} from "../../systems/questRules";
import { contractRoster, type ContractRoster } from "./contractRoster";
import { resolveActivityRewards } from "../../systems/dayRewardResolve";
import { dayRewardProfilesOrEmpty } from "../../content/dayRewardProfilesConfig";
import { reverseSiegePlaceName } from "../../content/reverseSiegePlaces";
import { waveIntelLine } from "../../systems/waveIntel";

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
  /** Permanent effects this activity grants that the save does not own yet. */
  preview: string;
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
  /** True when the quest is available to accept. */
  canAccept: boolean;
  /** True when the evening turn-in can run now. */
  canTurnIn: boolean;
};

export type DayPlannerView = {
  night: number;
  goldLabel: string;
  segments: DaySegmentPill[];
  activeRunId: string | null;
  /** Active support contracts and their remaining nights. */
  contracts: ContractRoster;
  cards: DayPlannerCard[];
  quests: DayPlannerQuestCard[];
  emptyText: string;
  /** Tonight's wave, when the save owns permanent wave intel. */
  intelText: string;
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
  deliverItem: "Deliver item",
  deliverMaterial: "Deliver material",
  traderWant: "Trader want",
  winNight: "Win the night",
  collectFlag: "Collect flag",
};

function stepKindLabel(kind: string): string {
  return STEP_KIND_LABEL[kind] ?? humanize(kind);
}

function deliverWindowText(segments: DaySegment[]): string {
  const labels = segments.map((segment) => segmentLabel(segment).toLowerCase());
  if (labels.length === 1) return `Only in the ${labels[0]}.`;
  return `Only in the ${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}.`;
}

function deliverDetail(
  save: SaveGame,
  step: QuestStep,
  canTurnIn: boolean,
): string {
  if (canTurnIn) return "Free. No time spent.";
  const segment = save.day?.segment;
  if (
    step.segments &&
    step.segments.length > 0 &&
    (segment === undefined || !step.segments.includes(segment))
  ) {
    return deliverWindowText(step.segments);
  }
  return step.kind === "deliverItem"
    ? "Bring the required item."
    : "Bring the required materials.";
}

function rewardChanceSuffix(reward: DayReward): string {
  if (
    typeof reward.chance !== "number" ||
    reward.chance <= 0 ||
    reward.chance >= 1
  ) {
    return "";
  }
  return ` ${Math.round(reward.chance * 100)}%`;
}

function rewardAmountText(reward: DayReward, night: number): string {
  if (reward.kind === "gold" && typeof reward.amount === "number") {
    return ` ${reward.amount}`;
  }
  if (reward.kind === "gold" && typeof reward.amountNightScale === "number") {
    return ` ${Math.round(reward.amountNightScale * night)}`;
  }
  if (reward.kind === "loot") {
    if (typeof reward.uniqueId === "string" && reward.uniqueId.length > 0) {
      return ` ${humanize(reward.uniqueId)}`;
    }
    const rolls = typeof reward.rolls === "number" ? reward.rolls : 1;
    return ` ×${rolls}`;
  }
  if (reward.kind === "townMaterial" && typeof reward.materialId === "string") {
    const qty = typeof reward.qty === "number" ? reward.qty : 1;
    return ` ${reward.materialId} ×${qty}`;
  }
  if (reward.kind === "talentPoint" && typeof reward.amount === "number") {
    return ` ${reward.amount}`;
  }
  return rewardNameSuffix(reward);
}

function rewardNameSuffix(reward: DayReward): string {
  if (reward.kind === "unlockShop" && typeof reward.shopId === "string") {
    return ` ${humanize(reward.shopId)}`;
  }
  if (reward.kind === "allyContract" && typeof reward.allyId === "string") {
    return ` ${humanize(reward.allyId)}`;
  }
  if (reward.kind === "nightBuff" && typeof reward.buffId === "string") {
    return ` ${humanize(reward.buffId)}`;
  }
  return "";
}

function rewardChip(reward: DayReward, night: number): string {
  const label = REWARD_LABEL[reward.kind] ?? humanize(reward.kind);
  return `${label}${rewardAmountText(reward, night)}${rewardChanceSuffix(reward)}`;
}

function permanentPreview(
  save: SaveGame,
  rewards: readonly DayReward[],
): string {
  const ids = rewards.flatMap((reward) =>
    reward.kind === "permanentUpgrade" &&
    typeof reward.upgradeId === "string" &&
    !hasPermanent(save, reward.upgradeId)
      ? [reward.upgradeId]
      : [],
  );
  if (ids.length === 0) return "";
  return `Permanent: ${ids.map((id) => permanentUnlockLabel(id)).join(" · ")}`;
}

export type DayPlannerPlaces = {
  maps?: AdventureMapsConfig | undefined;
  routes?: AdventureRoutesConfig | undefined;
  profiles?: DayRewardProfilesConfig | undefined;
  wave?: WaveDef | undefined;
  enemies?: Record<string, Pick<EnemyDef, "displayName">> | undefined;
};

function locationLine(def: DayActivityDef, places: DayPlannerPlaces): string {
  if (def.routeId) {
    const route = places.routes?.routes.find((row) => row.id === def.routeId);
    const first = route?.legs.find(
      (leg): leg is { adventureMapId: string; locationLabel?: string } =>
        "adventureMapId" in leg,
    );
    if (first?.locationLabel) return first.locationLabel;
    if (first?.adventureMapId) {
      const map = places.maps?.maps.find(
        (row) => row.id === first.adventureMapId,
      );
      if (map) return map.locationLabel;
    }
    return humanize(def.routeId);
  }
  if (def.adventureMapId) {
    const map = places.maps?.maps.find((row) => row.id === def.adventureMapId);
    return map?.locationLabel ?? humanize(def.adventureMapId);
  }
  if (def.kind === "defense") return reverseSiegePlaceName(def.id);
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
  if (def.shopId) {
    const shop = getDayShopsConfig().shops.find((row) => row.id === def.shopId);
    if (!shop || !isDayShopUnlocked(save, shop)) return false;
  }
  if (save.night < def.nightMin) {
    if (!day || def.nightMin !== save.night + 1) return false;
  } else if (def.nightMax !== undefined && save.night > def.nightMax) {
    return false;
  }
  if (!day || !def.exclusive) return true;
  return def.segments.includes(day.segment) && !day.spent.includes(day.segment);
}

function cardFor(
  save: SaveGame,
  def: DayActivityDef,
  cfg: DayActivitiesConfig,
  places: DayPlannerPlaces,
): DayPlannerCard {
  const rewards = resolveActivityRewards(
    def,
    save.night,
    places.profiles ?? dayRewardProfilesOrEmpty(),
  );
  const teaser = save.night < def.nightMin;
  const check = teaser
    ? { ok: false as const, message: "Coming tomorrow." }
    : canStartActivity(save, def.id, cfg);
  return {
    id: def.id,
    label: def.label,
    meta: [
      locationLine(def, places),
      def.segments.map(segmentLabel).join(" / "),
      durationLabel(def.durationSegments),
    ].join(" · "),
    chips:
      rewards.length > 0
        ? rewards.map((reward) => rewardChip(reward, save.night)).join(" · ")
        : def.kind === "shopSession"
          ? "Shop"
          : "",
    detail: check.ok ? "" : check.message,
    preview: permanentPreview(save, rewards),
    ready: check.ok,
  };
}

function questCardFor(
  save: SaveGame,
  entry: QuestBoardEntry,
  cfg: DayActivitiesConfig,
  questsCfg: QuestsConfig,
): DayPlannerQuestCard {
  const quest = entry.quest;
  const step = entry.step;
  const objective = step.objective ?? stepKindLabel(step.kind);
  if (entry.status === "available") {
    return {
      id: quest.id,
      label: quest.label,
      meta: `Available · ${humanize(quest.giver)}`,
      objective,
      detail: "Accept this quest first.",
      canAccept: true,
      canTurnIn: false,
    };
  }
  let detail = "Complete this step on the board.";
  let canTurnIn = false;
  if (step.kind === "eveningTurnIn") {
    canTurnIn = canTurnInQuestStep(save, quest.id, questsCfg);
    detail = canTurnIn ? "Free. No time spent." : "Only in the evening.";
  } else if (step.kind === "deliverItem" || step.kind === "deliverMaterial") {
    canTurnIn = canTurnInQuestStep(save, quest.id, questsCfg);
    detail = deliverDetail(save, step, canTurnIn);
  } else if (step.kind === "completeActivity") {
    const id = step.activityId!;
    const check = canStartActivity(save, id, cfg);
    detail = check.ok ? `Ready: ${check.def.label}.` : check.message;
  } else if (step.kind === "traderWant") {
    detail = "Fill a trader buy request.";
  } else if (step.kind === "winNight") {
    detail = "Win the coming night.";
  }
  return {
    id: quest.id,
    label: quest.label,
    meta: `Active · ${stepKindLabel(step.kind)}`,
    objective,
    detail,
    canAccept: false,
    canTurnIn,
  };
}

/** Pure view of the day planner for the current save and tab. */
export function dayPlannerView(
  save: SaveGame,
  cfg: DayActivitiesConfig,
  tab: DayPlannerTab,
  questsCfg: QuestsConfig = { quests: [] },
  alliesCfg: AlliesConfig = { allies: [] },
  places: DayPlannerPlaces = {},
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
    contracts: contractRoster(save.allies, alliesCfg),
    cards: [],
    quests: [],
    emptyText: "",
    intelText: waveIntelLine(save, places.wave, places.enemies),
  };
  if (tab === "quests") {
    view.quests = questBoard(save, save.night, questsCfg).map((entry) =>
      questCardFor(save, entry, cfg, questsCfg),
    );
    if (view.quests.length === 0) view.emptyText = "No quests yet.";
    return view;
  }
  const cards = cfg.activities
    .filter((def) => activityListed(save, def))
    .map((def) => cardFor(save, def, cfg, places));
  view.cards = [
    ...cards.filter((card) => card.detail !== "Coming tomorrow."),
    ...cards.filter((card) => card.detail === "Coming tomorrow."),
  ];
  if (view.cards.length === 0) view.emptyText = "Nothing to do this segment.";
  return view;
}
