import type {
  QuestDef,
  QuestsConfig,
  QuestStep,
} from "../core/data/normalizeQuests";
import type {
  DaySegment,
  SaveGame,
  SaveQuestProgress,
} from "../core/save/saveTypes";
import type { ItemInstance } from "../gear/gearTypes";
import { bagItems, removeItem } from "../gear/inventory";
import { applyDayRewards } from "./dayRewards";

/** Empty quest catalog for callers without a quest config (tests, old data). */
export const EMPTY_QUESTS: QuestsConfig = { quests: [] };

export type QuestBoardEntry = {
  quest: QuestDef;
  status: "available" | "active";
  step: QuestStep;
  stepIndex: number;
};

function progressMap(save: SaveGame): Record<string, SaveQuestProgress> {
  return save.quests?.progress ?? {};
}

function withProgress(
  save: SaveGame,
  questId: string,
  progress: SaveQuestProgress,
): SaveGame {
  return {
    ...save,
    quests: { progress: { ...progressMap(save), [questId]: progress } },
  };
}

function currentStep(
  quest: QuestDef,
  progress: SaveQuestProgress | undefined,
): { step: QuestStep; stepIndex: number } {
  const stepIndex = Math.min(progress?.stepIndex ?? 0, quest.steps.length - 1);
  return { step: quest.steps[stepIndex]!, stepIndex };
}

function questWindowOpen(
  save: SaveGame,
  quest: QuestDef,
  night: number,
): boolean {
  if (night < quest.nightMin) return false;
  if (quest.nightMax !== undefined && night > quest.nightMax) return false;
  if (quest.requiresFlags.some((flag) => !save.flags.includes(flag))) {
    return false;
  }
  return !quest.prerequisiteQuestIds.some(
    (id) => progressMap(save)[id]?.status !== "completed",
  );
}

/** True when the quest is not started and its window, flags and chain allow it. */
export function isQuestAvailable(
  save: SaveGame,
  quest: QuestDef,
  night: number,
): boolean {
  const status = progressMap(save)[quest.id]?.status ?? "available";
  return status === "available" && questWindowOpen(save, quest, night);
}

/** Quests the player can accept now, optionally limited to a segment. */
export function listAvailableQuests(
  save: SaveGame,
  segment: DaySegment | undefined,
  night: number,
  cfg: QuestsConfig,
): QuestDef[] {
  return cfg.quests.filter((quest) => {
    if (!isQuestAvailable(save, quest, night)) return false;
    if (segment === undefined) return true;
    const first = quest.steps[0]!;
    return first.segments === undefined || first.segments.includes(segment);
  });
}

/** Available and active quests shown on the Quests tab. */
export function questBoard(
  save: SaveGame,
  night: number,
  cfg: QuestsConfig,
): QuestBoardEntry[] {
  const progress = progressMap(save);
  const out: QuestBoardEntry[] = [];
  for (const quest of cfg.quests) {
    const entry = progress[quest.id];
    if (entry && entry.status !== "active" && entry.status !== "available") {
      continue;
    }
    const active = entry?.status === "active";
    // nightMax closes new offers. An accepted quest stays on the board until
    // it completes or expires, including the morning after a won night.
    if (!active && !questWindowOpen(save, quest, night)) continue;
    const current = currentStep(quest, entry);
    out.push({
      quest,
      status: active ? "active" : "available",
      step: current.step,
      stepIndex: current.stepIndex,
    });
  }
  return out;
}

/** Mark an available quest active. Returns the same save when it cannot start. */
export function acceptQuest(
  save: SaveGame,
  questId: string,
  cfg: QuestsConfig,
): SaveGame {
  const quest = cfg.quests.find((row) => row.id === questId);
  if (!quest || !isQuestAvailable(save, quest, save.night)) return save;
  return withProgress(save, questId, {
    status: "active",
    stepIndex: 0,
    startedNight: save.night,
  });
}

function itemMatches(item: ItemInstance, itemId: string): boolean {
  return (
    item.baseId === itemId ||
    item.uniqueId === itemId ||
    item.traits?.includes(itemId) === true
  );
}

function matchingBagItem(save: SaveGame, itemId: string | undefined) {
  if (!itemId) return undefined;
  return bagItems(save.gear).find((row) => itemMatches(row, itemId));
}

function materialCount(save: SaveGame, materialId: string): number {
  return save.materials?.[materialId] ?? 0;
}

/** Authored step segments gate a delivery. No list means any segment. */
function stepSegmentOpen(save: SaveGame, step: QuestStep): boolean {
  if (!step.segments || step.segments.length === 0) return true;
  const segment = save.day?.segment;
  return segment !== undefined && step.segments.includes(segment);
}

/** True when the current step's own requirement is already satisfied. */
function stepRequirementMet(
  save: SaveGame,
  progress: SaveQuestProgress,
  step: QuestStep,
): boolean {
  if (step.kind === "eveningTurnIn") return save.day?.segment === "evening";
  if (step.kind === "chooseMenu") return Boolean(progress.choices?.[step.id]);
  if (step.kind === "deliverItem") {
    return (
      stepSegmentOpen(save, step) &&
      matchingBagItem(save, step.itemId) !== undefined
    );
  }
  if (step.kind === "deliverMaterial") {
    const qty = step.qty ?? 0;
    return (
      stepSegmentOpen(save, step) &&
      step.materialId !== undefined &&
      qty > 0 &&
      materialCount(save, step.materialId) >= qty
    );
  }
  if (step.kind === "collectFlag") {
    return step.flagId !== undefined && save.flags.includes(step.flagId);
  }
  if (step.kind === "traderWant") {
    return (progress.counters?.[step.id] ?? 0) >= 1;
  }
  return true;
}

function spendStepCost(save: SaveGame, step: QuestStep): SaveGame {
  if (step.kind === "deliverItem") {
    const item = matchingBagItem(save, step.itemId)!;
    return { ...save, gear: removeItem(save.gear, item.uid) };
  }
  if (step.kind === "deliverMaterial") {
    const materialId = step.materialId!;
    const qty = step.qty!;
    const have = materialCount(save, materialId);
    return {
      ...save,
      materials: { ...save.materials, [materialId]: have - qty },
    };
  }
  return save;
}

/**
 * Advance one active quest step after its requirements are met, pay its
 * rewards, and complete on the last step. Returns the same save when the
 * requirement is missing.
 */
export function advanceQuestStep(
  save: SaveGame,
  questId: string,
  cfg: QuestsConfig,
): SaveGame {
  const quest = cfg.quests.find((row) => row.id === questId);
  const progress = progressMap(save)[questId];
  if (!quest || progress?.status !== "active") return save;
  const index = Math.min(progress.stepIndex, quest.steps.length - 1);
  const step = quest.steps[index]!;
  if (!stepRequirementMet(save, progress, step)) return save;
  const prepared = spendStepCost(save, step);
  let next = applyDayRewards(prepared, step.rewards);
  const nextIndex = index + 1;
  const completed = nextIndex >= quest.steps.length;
  if (completed) {
    const flag = quest.setsFlagOnComplete;
    if (flag && !next.flags.includes(flag)) {
      next = { ...next, flags: [...next.flags, flag] };
    }
  }
  return withProgress(next, questId, {
    ...progress,
    status: completed ? "completed" : "active",
    stepIndex: nextIndex,
  });
}

const BOARD_TURN_IN_KINDS = new Set([
  "eveningTurnIn",
  "deliverItem",
  "deliverMaterial",
]);

/** True when the quest waits on a board turn-in the player can finish now. */
export function canTurnInQuestStep(
  save: SaveGame,
  questId: string,
  cfg: QuestsConfig,
): boolean {
  const quest = cfg.quests.find((row) => row.id === questId);
  const progress = progressMap(save)[questId];
  if (!quest || progress?.status !== "active") return false;
  const current = currentStep(quest, progress);
  if (!BOARD_TURN_IN_KINDS.has(current.step.kind)) return false;
  return stepRequirementMet(save, progress, current.step);
}

/** True when the quest waits on an evening board turn-in and it is evening. */
export function canTurnInEveningQuest(
  save: SaveGame,
  questId: string,
  cfg: QuestsConfig,
): boolean {
  const quest = cfg.quests.find((row) => row.id === questId);
  const progress = progressMap(save)[questId];
  if (!quest || progress?.status !== "active") return false;
  const current = currentStep(quest, progress);
  return (
    current.step.kind === "eveningTurnIn" &&
    canTurnInQuestStep(save, questId, cfg)
  );
}

/** Board turn-in for evening, item, and material steps. */
export function turnInQuestStep(
  save: SaveGame,
  questId: string,
  cfg: QuestsConfig,
): SaveGame {
  return canTurnInQuestStep(save, questId, cfg)
    ? advanceQuestStep(save, questId, cfg)
    : save;
}

/** Free evening board turn-in. Returns the same save when it cannot run. */
export function turnInEveningQuest(
  save: SaveGame,
  questId: string,
  cfg: QuestsConfig,
): SaveGame {
  return canTurnInEveningQuest(save, questId, cfg)
    ? advanceQuestStep(save, questId, cfg)
    : save;
}

/** Advance every active quest whose current step matches a won activity. */
export function advanceActivityQuests(
  save: SaveGame,
  activityId: string,
  cfg: QuestsConfig,
): SaveGame {
  let next = save;
  for (const quest of cfg.quests) {
    const progress = progressMap(next)[quest.id];
    if (progress?.status !== "active") continue;
    const current = currentStep(quest, progress);
    if (
      current.step.kind === "completeActivity" &&
      current.step.activityId === activityId
    ) {
      next = advanceQuestStep(next, quest.id, cfg);
    }
  }
  return advanceCollectFlagQuests(next, cfg);
}

/** Advance active `collectFlag` steps whose flag is already on the save. */
export function advanceCollectFlagQuests(
  save: SaveGame,
  cfg: QuestsConfig,
): SaveGame {
  let next = save;
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const quest of cfg.quests) {
      const progress = progressMap(next)[quest.id];
      if (progress?.status !== "active") continue;
      const current = currentStep(quest, progress);
      if (current.step.kind !== "collectFlag") continue;
      const advanced = advanceQuestStep(next, quest.id, cfg);
      if (advanced !== next) {
        next = advanced;
        progressed = true;
      }
    }
  }
  return next;
}

/** Record one filled trader request and advance matching `traderWant` steps. */
export function advanceTraderWantQuests(
  save: SaveGame,
  cfg: QuestsConfig,
): SaveGame {
  let next = save;
  for (const quest of cfg.quests) {
    const progress = progressMap(next)[quest.id];
    if (progress?.status !== "active") continue;
    const current = currentStep(quest, progress);
    if (current.step.kind !== "traderWant") continue;
    const counted = withProgress(next, quest.id, {
      ...progress,
      counters: {
        ...(progress.counters ?? {}),
        [current.step.id]: (progress.counters?.[current.step.id] ?? 0) + 1,
      },
    });
    next = advanceQuestStep(counted, quest.id, cfg);
  }
  return next;
}

function questExpired(
  quest: QuestDef,
  progress: SaveQuestProgress,
  night: number,
): boolean {
  if (quest.expiresAtNight !== undefined) {
    return night > quest.expiresAtNight;
  }
  return (
    progress.startedNight !== undefined &&
    night - progress.startedNight >= quest.expiresAfterNights!
  );
}

/** Expire active quests past their deadline. Returns the same save when none do. */
export function tickExpirations(save: SaveGame, cfg: QuestsConfig): SaveGame {
  const progress = progressMap(save);
  const nextProgress = { ...progress };
  let changed = false;
  for (const quest of cfg.quests) {
    const entry = progress[quest.id];
    if (entry?.status !== "active") continue;
    if (!questExpired(quest, entry, save.night)) continue;
    nextProgress[quest.id] = { ...entry, status: "expired" };
    changed = true;
  }
  return changed ? { ...save, quests: { progress: nextProgress } } : save;
}

/** Story quests become active when Town opens and their window is open. */
export function activateStoryQuests(
  save: SaveGame,
  cfg: QuestsConfig,
): SaveGame {
  if (!save.day) return save;
  let next = save;
  for (const quest of listAvailableQuests(save, undefined, save.night, cfg)) {
    if (quest.activate === "story") next = acceptQuest(next, quest.id, cfg);
  }
  return advanceCollectFlagQuests(next, cfg);
}

/**
 * Won-night quest hooks: expire overdue quests first, then advance active
 * `winNight` steps. A lost night must not call this.
 */
export function applyWonNightQuestHooks(
  save: SaveGame,
  cfg: QuestsConfig,
): SaveGame {
  let next = tickExpirations(save, cfg);
  for (const quest of cfg.quests) {
    const progress = progressMap(next)[quest.id];
    if (progress?.status !== "active") continue;
    const current = currentStep(quest, progress);
    if (current.step.kind === "winNight") {
      next = advanceQuestStep(next, quest.id, cfg);
    }
  }
  return next;
}
