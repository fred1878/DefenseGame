import type {
  EncounterChest,
  EncounterDef,
  EncounterElite,
  EncounterLoot,
  EncounterObjective,
} from "../core/data/normalizeAdventureEncounters";
import type {
  AdventureRandomEventDef,
  AdventureRandomEventsConfig,
} from "../core/data/normalizeAdventureRandomEvents";
import { capitalisedIdLabel, spacedIdLabel } from "../core/idLabel";
import { pickWeighted, type Rng } from "../core/rng";

/** One optional random-event roll per run when the activity has a pool. */
export const ADVENTURE_RANDOM_EVENT_CHANCE = 0.25;

export type EncounterStatus = "running" | "won" | "lost";

export type EncounterGroupState = {
  index: number;
  enemyId: string;
  count: number;
  atMs: number;
  spawnZone: string | undefined;
  trigger: string | undefined;
  elite: EncounterElite | undefined;
  spawned: boolean;
  remaining: number;
  cleared: boolean;
  /** Ambush groups must be cleared before any objective can win. */
  blocksWin?: boolean;
};

export type EncounterInteractableState = {
  id: string;
  triggered: boolean;
};

export type EncounterLootSource = "chest" | "objectiveComplete";

export type EncounterEvent =
  | {
      type: "spawn";
      groupIndex: number;
      enemyId: string;
      count: number;
      spawnZone: string | undefined;
      elite: EncounterElite | undefined;
    }
  | {
      type: "loot";
      source: EncounterLootSource;
      sourceId: string;
      trigger: string;
      loot: EncounterLoot;
    }
  | { type: "won" }
  | { type: "lost" };

export type EncounterRunnerState = {
  encounterId: string;
  objective: EncounterObjective;
  status: EncounterStatus;
  elapsedMs: number;
  groups: EncounterGroupState[];
  interactables: EncounterInteractableState[];
  chests: EncounterChest[];
  triggeredIds: string[];
  firedTriggers: string[];
  escortHp: number | null;
  bossDefeated: boolean;
  exitReached: boolean;
  completeLoot: EncounterLoot | undefined;
};

/**
 * Start a pure encounter run for one map leg (`docs/ADVENTURE.md` WP8).
 * Groups spawn at `atSec` (and after their `trigger` fires when authored);
 * callers report kills, interactions, exit arrival, escort damage or a wipe.
 */
export function createEncounterRunner(
  encounter: EncounterDef,
): EncounterRunnerState {
  const chests = encounter.chests ?? [];
  const chestIds = chests.map((chest) => chest.id);
  const requiredIds = encounter.objective.interactables ?? chestIds;
  return {
    encounterId: encounter.id,
    objective: encounter.objective,
    status: "running",
    elapsedMs: 0,
    groups: encounter.groups.map((group, index) => {
      const count = group.count ?? 1;
      return {
        index,
        enemyId: group.enemyId,
        count,
        atMs: group.atSec * 1000,
        spawnZone: group.spawn?.zone,
        trigger: group.trigger,
        elite: group.elite,
        spawned: false,
        remaining: count,
        cleared: false,
      };
    }),
    interactables: [...new Set(requiredIds)].map((id) => ({
      id,
      triggered: false,
    })),
    chests,
    triggeredIds: [],
    firedTriggers: [],
    escortHp:
      encounter.objective.kind === "escortHp"
        ? (encounter.objective.escortHp ?? 1)
        : null,
    bossDefeated: false,
    exitReached: false,
    completeLoot: encounter.lootOnComplete,
  };
}

function spawnEvent(
  group: EncounterGroupState,
): Extract<EncounterEvent, { type: "spawn" }> {
  return {
    type: "spawn",
    groupIndex: group.index,
    enemyId: group.enemyId,
    count: group.count,
    spawnZone: group.spawnZone,
    elite: group.elite,
  };
}

function spawnDueGroups(
  state: EncounterRunnerState,
  events: EncounterEvent[],
): void {
  for (const group of state.groups) {
    if (group.spawned) continue;
    if (
      group.trigger !== undefined &&
      !state.firedTriggers.includes(group.trigger)
    ) {
      continue;
    }
    if (state.elapsedMs < group.atMs) continue;
    group.spawned = true;
    events.push(spawnEvent(group));
  }
}

function objectiveMet(state: EncounterRunnerState): boolean {
  if (state.groups.some((group) => group.blocksWin && !group.cleared)) {
    return false;
  }
  const objective = state.objective;
  switch (objective.kind) {
    case "clearGroups":
      return state.groups.every((group) => group.cleared);
    case "reachExit":
      return state.exitReached;
    case "interact":
      return (
        state.interactables.length > 0 &&
        state.interactables.every((item) => item.triggered)
      );
    case "escortHp": {
      if (state.exitReached) return true;
      const timer = objective.durationSec;
      return timer !== undefined && state.elapsedMs >= timer * 1000;
    }
    case "surviveSec":
      return state.elapsedMs >= objective.durationSec! * 1000;
    case "boss":
      return state.bossDefeated;
  }
}

function completeIfMet(
  state: EncounterRunnerState,
  events: EncounterEvent[],
): void {
  if (!objectiveMet(state)) return;
  const loot = state.completeLoot;
  if (loot) {
    events.push({
      type: "loot",
      source: "objectiveComplete",
      sourceId: state.encounterId,
      trigger: loot.trigger ?? "objectiveComplete",
      loot,
    });
  }
  state.status = "won";
  events.push({ type: "won" });
}

/** Add a spawned extra group (random-event ambush) and return its spawn event. */
export function appendEncounterGroup(
  state: EncounterRunnerState,
  enemyId: string,
  count: number,
  spawnZone: string | undefined,
): Extract<EncounterEvent, { type: "spawn" }> {
  const group: EncounterGroupState = {
    index: state.groups.length,
    enemyId,
    count,
    atMs: 0,
    spawnZone,
    trigger: undefined,
    elite: undefined,
    spawned: true,
    remaining: count,
    cleared: count <= 0,
    blocksWin: true,
  };
  state.groups.push(group);
  return spawnEvent(group);
}

/**
 * Merge another map's encounter into a running one (linked maps entered by
 * walking through an exit). Its groups join with their own timing and
 * triggers and block the win until cleared; its chests and required markings
 * are added too. Group timers count from now, not from the outing start.
 */
export function mergeLinkedEncounter(
  state: EncounterRunnerState,
  encounter: EncounterDef,
): void {
  for (const group of encounter.groups) {
    const count = group.count ?? 1;
    state.groups.push({
      index: state.groups.length,
      enemyId: group.enemyId,
      count,
      atMs: state.elapsedMs + group.atSec * 1000,
      spawnZone: group.spawn?.zone,
      trigger: group.trigger,
      elite: group.elite,
      spawned: false,
      remaining: count,
      cleared: count <= 0,
      blocksWin: true,
    });
  }
  for (const chest of encounter.chests ?? []) {
    if (!state.chests.some((c) => c.id === chest.id)) state.chests.push(chest);
  }
  if (encounter.objective.kind === "interact") {
    for (const id of encounter.objective.interactables ?? []) {
      if (!state.interactables.some((item) => item.id === id)) {
        state.interactables.push({ id, triggered: false });
      }
    }
  }
}

/** Advance the encounter clock and spawn due groups. */
export function tickEncounterRunner(
  state: EncounterRunnerState,
  deltaMs: number,
): EncounterEvent[] {
  if (state.status !== "running") return [];
  state.elapsedMs += Math.max(0, deltaMs);
  const events: EncounterEvent[] = [];
  spawnDueGroups(state, events);
  completeIfMet(state, events);
  return events;
}

/** Fire an authored encounter trigger (e.g. `lanternPostsLit`). */
export function fireEncounterTrigger(
  state: EncounterRunnerState,
  trigger: string,
): EncounterEvent[] {
  if (state.status !== "running") return [];
  if (!state.firedTriggers.includes(trigger)) {
    state.firedTriggers.push(trigger);
  }
  const events: EncounterEvent[] = [];
  spawnDueGroups(state, events);
  completeIfMet(state, events);
  return events;
}

/** Report one enemy killed from a spawned group. */
export function noteEncounterEnemyKilled(
  state: EncounterRunnerState,
  groupIndex: number,
): EncounterEvent[] {
  if (state.status !== "running") return [];
  const group = state.groups.find((entry) => entry.index === groupIndex);
  if (!group?.spawned || group.remaining <= 0) return [];
  group.remaining -= 1;
  group.cleared = group.remaining === 0;
  if (
    state.objective.kind === "boss" &&
    group.enemyId === state.objective.bossEnemyId
  ) {
    state.bossDefeated = true;
  }
  const events: EncounterEvent[] = [];
  completeIfMet(state, events);
  return events;
}

/** Trigger an interactable or chest; chest loot fires once. */
export function triggerEncounterInteractable(
  state: EncounterRunnerState,
  id: string,
): EncounterEvent[] {
  if (state.status !== "running") return [];
  if (state.triggeredIds.includes(id)) return [];
  const item = state.interactables.find((entry) => entry.id === id);
  if (item) {
    item.triggered = true;
  } else if (
    state.objective.kind === "interact" &&
    state.interactables.length === 0
  ) {
    state.interactables.push({ id, triggered: true });
  } else if (!state.chests.some((chest) => chest.id === id)) {
    return [];
  }
  state.triggeredIds.push(id);
  const events: EncounterEvent[] = [];
  const chest = state.chests.find((entry) => entry.id === id);
  if (chest) {
    events.push({
      type: "loot",
      source: "chest",
      sourceId: chest.id,
      trigger: chest.trigger ?? "interact",
      loot: chest.loot,
    });
  }
  completeIfMet(state, events);
  return events;
}

/** Damage the escort; zero HP fails the run. */
export function damageEncounterEscort(
  state: EncounterRunnerState,
  amount: number,
): EncounterEvent[] {
  if (state.status !== "running" || state.objective.kind !== "escortHp") {
    return [];
  }
  const damage = Math.max(0, Math.floor(amount));
  if (damage === 0) return [];
  state.escortHp = Math.max(0, state.escortHp! - damage);
  if (state.escortHp > 0) return [];
  state.status = "lost";
  return [{ type: "lost" }];
}

/** Report the player or escort reaching the authored exit zone. */
export function reachEncounterExit(
  state: EncounterRunnerState,
  zoneId?: string,
): EncounterEvent[] {
  if (state.status !== "running") return [];
  if (
    state.objective.kind !== "reachExit" &&
    state.objective.kind !== "escortHp"
  ) {
    return [];
  }
  if (
    state.objective.exitZone !== undefined &&
    zoneId !== state.objective.exitZone
  ) {
    return [];
  }
  state.exitReached = true;
  const events: EncounterEvent[] = [];
  completeIfMet(state, events);
  return events;
}

/** Wipe or Flee: end the run as lost, keeping spent time. */
export function failEncounterRunner(
  state: EncounterRunnerState,
): EncounterEvent[] {
  if (state.status !== "running") return [];
  state.status = "lost";
  return [{ type: "lost" }];
}

/** Short objective line for the adventure HUD. */
export function encounterObjectiveLabel(
  state: EncounterRunnerState,
  bossName?: (enemyId: string) => string,
): string {
  const objective = state.objective;
  switch (objective.kind) {
    case "clearGroups": {
      const cleared = state.groups.filter((group) => group.cleared).length;
      return `Defeat all groups (${cleared}/${state.groups.length})`;
    }
    case "reachExit":
      return `Reach ${spacedIdLabel(objective.exitZone!)}`;
    case "interact": {
      const done = state.interactables.filter((item) => item.triggered).length;
      return `Use all markings (${done}/${state.interactables.length})`;
    }
    case "escortHp":
      return `Protect escort: ${state.escortHp!}/${objective.escortHp!} HP`;
    case "surviveSec": {
      const leftMs = Math.max(
        0,
        objective.durationSec! * 1000 - state.elapsedMs,
      );
      return `Survive ${Math.ceil(leftMs / 1000)}s`;
    }
    case "boss":
      return `Defeat ${
        bossName
          ? bossName(objective.bossEnemyId!)
          : capitalisedIdLabel(objective.bossEnemyId!)
      }`;
  }
}

/**
 * One Bernoulli roll (~25%) for any activity with a random-event pool; on a
 * hit, pick one event from that activity's pool (`docs/ADVENTURE.md`).
 */
export function rollAdventureRandomEvent(
  activityId: string,
  cfg: AdventureRandomEventsConfig,
  rng: Rng,
): AdventureRandomEventDef | undefined {
  const pool = cfg.events.filter((event) => event.activityId === activityId);
  if (pool.length === 0) return undefined;
  if (rng() >= ADVENTURE_RANDOM_EVENT_CHANCE) return undefined;
  return pickWeighted(rng, pool, () => 1);
}
