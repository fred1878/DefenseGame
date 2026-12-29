import {
  ConfigLoadError,
  requireOneOf,
  requirePositiveInt,
  requireRecord,
  requireString,
} from "./configValidation";
import type { DaySegment } from "../save/saveTypes";
import type { DayReward } from "./normalizeDayActivities";
import {
  normalizeRewardLines,
  normalizeRows,
  normalizeStringList,
  optionalBoolean,
  optionalOneOf,
  optionalPositiveInt,
  optionalSegmentList,
  optionalString,
  requireNonEmptyArray,
} from "./normalizeDaytimeRows";

export const QUESTS_FILE_BOOT_KEYS = ["quests"] as const;
export const QUEST_ROW_BOOT_KEYS = [
  "id",
  "label",
  "giver",
  "nightMin",
  "nightMax",
  "expiresAfterNights",
  "expiresAtNight",
  "expiresOnAbandon",
  "prerequisiteQuestIds",
  "requiresFlags",
  "chainId",
  "chainRole",
  "activate",
  "setsFlagOnComplete",
  "steps",
] as const;
export const QUEST_STEP_ROW_BOOT_KEYS = [
  "id",
  "kind",
  "activityId",
  "itemId",
  "materialId",
  "qty",
  "flagId",
  "objective",
  "segments",
  "rewards",
] as const;
export const QUEST_REWARD_BOOT_KEYS = ["kind", "amount", "shopId"] as const;

export const QUEST_ACTIVATES = ["story", "side"] as const;
export type QuestActivate = (typeof QUEST_ACTIVATES)[number];
export const QUEST_CHAIN_ROLES = ["short", "long", "capstone"] as const;
export type QuestChainRole = (typeof QUEST_CHAIN_ROLES)[number];
export const QUEST_STEP_KINDS = [
  "completeActivity",
  "eveningTurnIn",
  "deliverItem",
  "deliverMaterial",
  "traderWant",
  "winNight",
  "buildInFortify",
  "collectFlag",
  "chooseMenu",
] as const;
export type QuestStepKind = (typeof QUEST_STEP_KINDS)[number];

export type QuestStep = {
  id: string;
  kind: QuestStepKind;
  activityId?: string;
  itemId?: string;
  materialId?: string;
  qty?: number;
  flagId?: string;
  objective?: string;
  segments?: DaySegment[];
  rewards: DayReward[];
};

export type QuestDef = {
  id: string;
  label: string;
  giver: string;
  nightMin: number;
  nightMax?: number;
  expiresAfterNights?: number;
  expiresAtNight?: number;
  expiresOnAbandon?: boolean;
  prerequisiteQuestIds: string[];
  requiresFlags: string[];
  chainId?: string;
  chainRole?: QuestChainRole;
  activate: QuestActivate;
  setsFlagOnComplete?: string;
  steps: QuestStep[];
};

export type QuestsConfig = {
  quests: QuestDef[];
};

function normalizeStep(row: Record<string, unknown>, path: string): QuestStep {
  const kind = requireOneOf(row.kind, QUEST_STEP_KINDS, `${path}.kind`);
  const activityId = optionalString(row.activityId, `${path}.activityId`);
  if (kind === "completeActivity" && activityId === undefined) {
    throw new ConfigLoadError(
      `A completeActivity step needs activityId at ${path}.activityId`,
    );
  }
  const itemId = optionalString(row.itemId, `${path}.itemId`);
  if (kind === "deliverItem" && itemId === undefined) {
    throw new ConfigLoadError(
      `A deliverItem step needs itemId at ${path}.itemId`,
    );
  }
  const materialId = optionalString(row.materialId, `${path}.materialId`);
  const qty = optionalPositiveInt(row.qty, `${path}.qty`);
  if (
    kind === "deliverMaterial" &&
    (materialId === undefined || qty === undefined)
  ) {
    throw new ConfigLoadError(
      `A deliverMaterial step needs materialId and qty at ${path}`,
    );
  }
  const flagId = optionalString(row.flagId, `${path}.flagId`);
  if (kind === "collectFlag" && flagId === undefined) {
    throw new ConfigLoadError(
      `A collectFlag step needs flagId at ${path}.flagId`,
    );
  }
  const objective = optionalString(row.objective, `${path}.objective`);
  const segments = optionalSegmentList(row.segments, `${path}.segments`);
  return {
    id: requireString(row.id, `${path}.id`),
    kind,
    rewards: normalizeRewardLines(row.rewards, `${path}.rewards`),
    ...(activityId !== undefined ? { activityId } : {}),
    ...(itemId !== undefined ? { itemId } : {}),
    ...(materialId !== undefined ? { materialId } : {}),
    ...(qty !== undefined ? { qty } : {}),
    ...(flagId !== undefined ? { flagId } : {}),
    ...(objective !== undefined ? { objective } : {}),
    ...(segments !== undefined ? { segments } : {}),
  };
}

function normalizeQuest(row: Record<string, unknown>, path: string): QuestDef {
  const nightMin = requirePositiveInt(row.nightMin, `${path}.nightMin`);
  const nightMax = optionalPositiveInt(row.nightMax, `${path}.nightMax`);
  if (nightMax !== undefined && nightMax < nightMin) {
    throw new ConfigLoadError(
      `nightMax must be >= nightMin at ${path}.nightMax`,
    );
  }
  const expiresAfterNights = optionalPositiveInt(
    row.expiresAfterNights,
    `${path}.expiresAfterNights`,
  );
  const expiresAtNight = optionalPositiveInt(
    row.expiresAtNight,
    `${path}.expiresAtNight`,
  );
  if ((expiresAfterNights === undefined) === (expiresAtNight === undefined)) {
    throw new ConfigLoadError(
      `Quest needs exactly one of expiresAfterNights or expiresAtNight at ${path}`,
    );
  }
  const expiresOnAbandon = optionalBoolean(
    row.expiresOnAbandon,
    `${path}.expiresOnAbandon`,
  );
  const chainId = optionalString(row.chainId, `${path}.chainId`);
  const chainRole = optionalOneOf(
    row.chainRole,
    QUEST_CHAIN_ROLES,
    `${path}.chainRole`,
  );
  const setsFlagOnComplete = optionalString(
    row.setsFlagOnComplete,
    `${path}.setsFlagOnComplete`,
  );
  const steps = normalizeRows(
    requireNonEmptyArray(row.steps, `${path}.steps`),
    `${path}.steps`,
    normalizeStep,
  );
  return {
    id: requireString(row.id, `${path}.id`),
    label: requireString(row.label, `${path}.label`),
    giver: requireString(row.giver, `${path}.giver`),
    nightMin,
    prerequisiteQuestIds: normalizeStringList(
      row.prerequisiteQuestIds,
      `${path}.prerequisiteQuestIds`,
    ),
    requiresFlags: normalizeStringList(
      row.requiresFlags,
      `${path}.requiresFlags`,
    ),
    activate: requireOneOf(row.activate, QUEST_ACTIVATES, `${path}.activate`),
    steps,
    ...(nightMax !== undefined ? { nightMax } : {}),
    ...(expiresAfterNights !== undefined ? { expiresAfterNights } : {}),
    ...(expiresAtNight !== undefined ? { expiresAtNight } : {}),
    ...(expiresOnAbandon !== undefined ? { expiresOnAbandon } : {}),
    ...(chainId !== undefined ? { chainId } : {}),
    ...(chainRole !== undefined ? { chainRole } : {}),
    ...(setsFlagOnComplete !== undefined ? { setsFlagOnComplete } : {}),
  };
}

/** Validate `public/data/quests.json`. */
export function normalizeQuests(raw: unknown): QuestsConfig {
  const root = requireRecord(raw, "quests");
  return {
    quests: normalizeRows(root.quests, "quests.quests", normalizeQuest),
  };
}
