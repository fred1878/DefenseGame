import type { EnemyDef } from "../../core/data/DataStore";
import type {
  EncounterDef,
  EncounterLoot,
} from "../../core/data/normalizeAdventureEncounters";
import type {
  AdventureRandomEventDef,
  AdventureRandomEventsConfig,
} from "../../core/data/normalizeAdventureRandomEvents";
import type { Rng } from "../../core/rng";
import type { GearCatalog } from "../../gear/gearTypes";
import type { ItemDraft } from "../../gear/itemGen";
import type { LootConfig } from "../../gear/loot";
import type { SaveGame } from "../../core/save/saveTypes";
import { rollEncounterLootLine } from "../../systems/adventureEncounterLoot";
import { capitalisedIdLabel, spacedIdLabel } from "../../core/idLabel";
import {
  createEncounterRunner,
  damageEncounterEscort,
  encounterObjectiveLabel,
  failEncounterRunner,
  fireEncounterTrigger,
  mergeLinkedEncounter,
  appendEncounterGroup,
  noteEncounterEnemyKilled,
  reachEncounterExit,
  rollAdventureRandomEvent,
  tickEncounterRunner,
  triggerEncounterInteractable,
  type EncounterEvent,
  type EncounterRunnerState,
} from "../../systems/adventureEncounterRunner";

export type AdventureEncounterStatus = "running" | "won" | "lost";

export type AdventureInteractionTarget =
  | (AdventureInteractionTargetBase & { kind: "trigger" })
  | (AdventureInteractionTargetBase & { kind: "interactable" })
  | (AdventureInteractionTargetBase & { kind: "exit" });

type AdventureInteractionTargetBase = {
  id: string;
  label: string;
  /** Map the interaction belongs to (the encounter's own map). */
  mapId?: string;
  /** Position on that map as map fractions, when authored. */
  at?: { x: number; y: number } | undefined;
  /** True for chests, which are optional loot rather than objective steps. */
  chest?: boolean;
};

/** One real enemy body the stage must spawn for a runner group. */
export type EncounterEnemySpawn = {
  id: string;
  slot: number;
  groupIndex: number;
  enemyId: string;
  displayName: string;
  maxHp: number;
  spawnZone: string | undefined;
  defeated: boolean;
};

export type OutingRandomEvent = {
  event: AdventureRandomEventDef | null;
  applyEffects: boolean;
  save: SaveGame;
};

/**
 * One random-event roll per outing. Later route legs reuse the stored result
 * and only reapply combat effects when the owning leg is resumed.
 */
export function resolveOutingRandomEvent(
  save: SaveGame,
  activityId: string,
  events: AdventureRandomEventsConfig,
  rng: Rng,
  leg: number,
): OutingRandomEvent {
  const run = save.day?.activeRun;
  if (run?.randomEventRolled) {
    const id = run.randomEventId ?? "";
    const event =
      id.length > 0
        ? (events.events.find((row) => row.id === id) ?? null)
        : null;
    return {
      event,
      applyEffects: (run.randomEventLeg ?? 0) === leg,
      save,
    };
  }
  const rolled = rollAdventureRandomEvent(activityId, events, rng) ?? null;
  if (!run || !save.day) {
    return { event: rolled, applyEffects: true, save };
  }
  return {
    event: rolled,
    applyEffects: true,
    save: {
      ...save,
      day: {
        ...save.day,
        activeRun: {
          ...run,
          randomEventRolled: true,
          randomEventId: rolled?.id ?? "",
          randomEventLeg: leg,
        },
      },
    },
  };
}

export type AdventureEncounterOptions = {
  encounter: EncounterDef | undefined;
  activityId: string;
  randomEvents: AdventureRandomEventsConfig;
  rng: Rng;
  enemyDefs: Record<string, EnemyDef>;
  catalog: GearCatalog;
  loot: LootConfig;
  claimedUniques?: ReadonlySet<string>;
  /** Item level for cache loot; defaults to 1 when omitted. */
  level?: number;
  /**
   * Outing event chosen by the scene. `undefined` rolls here; `null` is a miss.
   */
  randomEvent?: AdventureRandomEventDef | null;
  /** When false, keep the event label but do not spawn, loot, or reapply it. */
  applyEventEffects?: boolean;
  /** All encounter rows; linked maps entered through exits start their own. */
  encounters?: readonly EncounterDef[];
  /** Map the outing starts on; defaults to the encounter's map. */
  startMapId?: string;
};

/** Readable button label: authored label, else a verb plus the spaced id. */
export function interactionLabel(
  kind: AdventureInteractionTarget["kind"],
  id: string,
  isChest: boolean,
  authored?: string,
): string {
  if (authored) return authored;
  const name = spacedIdLabel(id);
  if (kind === "exit") return `Reach ${name}`;
  if (isChest) return `Open ${name}`;
  if (kind === "trigger" && name.endsWith(" lit")) {
    return `Light ${name.slice(0, -" lit".length)}`;
  }
  return `Use ${name}`;
}

function buildInteractionTargets(
  encounter: EncounterDef | undefined,
): AdventureInteractionTarget[] {
  if (!encounter) return [];
  const targets: AdventureInteractionTarget[] = [];
  const mapId = encounter.adventureMapId;
  const points = encounter.interactionPoints ?? {};
  const place = (id: string) => {
    const point = points[id];
    return point ? { x: point.x, y: point.y } : undefined;
  };
  const triggers = new Set<string>();
  for (const group of encounter.groups) {
    if (group.trigger !== undefined) triggers.add(group.trigger);
  }
  for (const trigger of triggers) {
    targets.push({
      kind: "trigger",
      id: trigger,
      label: interactionLabel(
        "trigger",
        trigger,
        false,
        points[trigger]?.label,
      ),
      mapId,
      at: place(trigger),
      chest: false,
    });
  }
  const chestIds = (encounter.chests ?? []).map((chest) => chest.id);
  const requiredIds = encounter.objective.interactables ?? chestIds;
  const ids = new Set([...chestIds, ...requiredIds]);
  for (const id of ids) {
    const isChest = chestIds.includes(id);
    targets.push({
      kind: "interactable",
      id,
      label: interactionLabel("interactable", id, isChest, points[id]?.label),
      mapId,
      at: place(id),
      chest: isChest && encounter.objective.kind !== "interact",
    });
  }
  if (encounter.objective.exitZone !== undefined) {
    const zone = encounter.objective.exitZone;
    targets.push({
      kind: "exit",
      id: zone,
      label: interactionLabel("exit", zone, false, points[zone]?.label),
      mapId,
      at: place(zone),
      chest: false,
    });
  }
  return targets;
}

/**
 * Scene-side owner of one encounter run: the pure runner, the mist random-event
 * roll, real-enemy spawn requests, escort damage, loot drops and the end
 * status. Phaser-free so tests can drive every objective and loot path.
 */
export class AdventureEncounterController {
  private readonly runner: EncounterRunnerState | null;
  private readonly enemyDefs: Record<string, EnemyDef>;
  private readonly rng: Rng;
  private readonly catalog: GearCatalog;
  private readonly loot: LootConfig;
  private readonly targets: AdventureInteractionTarget[];
  /** Maps whose own encounter has been started (the outing's start map first). */
  private readonly startedMaps = new Set<string>();
  /** Every encounter definition, so linked maps can start their own. */
  private readonly linkedEncounters: readonly EncounterDef[];
  private readonly pendingSpawns: EncounterEnemySpawn[] = [];
  private enemySerial = 0;
  /** Map each spawn was first placed on (linked-map transitions). */
  private readonly spawnMaps = new Map<string, string>();
  /** HP of undefeated spawns when the hero last left their map. */
  private readonly spawnHp = new Map<string, number>();
  private claimedUniques: Set<string>;
  private readonly level: number;
  readonly eventLabel: string;
  readonly randomEvent: AdventureRandomEventDef | undefined;
  readonly spawnedEnemies: EncounterEnemySpawn[] = [];
  readonly drops: ItemDraft[] = [];
  status: AdventureEncounterStatus = "running";

  constructor(opts: AdventureEncounterOptions) {
    this.runner = opts.encounter ? createEncounterRunner(opts.encounter) : null;
    this.enemyDefs = opts.enemyDefs;
    this.rng = opts.rng;
    this.catalog = opts.catalog;
    this.loot = opts.loot;
    this.claimedUniques = new Set(opts.claimedUniques ?? []);
    this.level = opts.level ?? 1;
    const event =
      opts.randomEvent !== undefined
        ? (opts.randomEvent ?? undefined)
        : rollAdventureRandomEvent(
            opts.activityId,
            opts.randomEvents,
            opts.rng,
          );
    this.randomEvent = event;
    this.eventLabel = event ? `Event: ${spacedIdLabel(event.id)}` : "";
    this.targets = buildInteractionTargets(opts.encounter);
    this.linkedEncounters = opts.encounters ?? [];
    const startMap = opts.startMapId ?? opts.encounter?.adventureMapId;
    if (startMap !== undefined) this.startedMaps.add(startMap);
    if (opts.applyEventEffects !== false) this.applyRandomEvent(event);
  }

  private applyRandomEvent(event: AdventureRandomEventDef | undefined): void {
    if (!event) return;
    const kind =
      event.kind ??
      (event.id.includes("shrine")
        ? "shrine"
        : event.id.includes("cache")
          ? "cache"
          : "ambush");
    if (kind === "ambush") {
      const enemyId = event.enemyId ?? "skirmisher";
      const count = event.count ?? 2;
      if (this.runner) {
        this.spawnGroup(
          appendEncounterGroup(this.runner, enemyId, count, undefined),
        );
      } else {
        this.spawnGroup({
          type: "spawn",
          groupIndex: -1,
          enemyId,
          count,
          spawnZone: undefined,
          elite: undefined,
        });
      }
      return;
    }
    if (kind === "cache" && event.tableId) {
      this.applyLoot({
        tableId: event.tableId,
        rolls: event.rolls ?? 1,
        level: this.level,
      });
    }
  }

  objectiveLabel(): string {
    if (!this.runner) return "No encounter data.";
    return encounterObjectiveLabel(
      this.runner,
      (id) => this.enemyDefs[id]?.displayName ?? capitalisedIdLabel(id),
    );
  }

  lootLabel(): string {
    const count = this.drops.length;
    if (count === 0) return "Loot: none";
    return `Loot: ${count} item${count === 1 ? "" : "s"}`;
  }

  interactionTargets(): readonly AdventureInteractionTarget[] {
    return this.targets;
  }

  /** True once this interaction has been used (or its trigger fired). */
  isInteractionDone(target: AdventureInteractionTarget): boolean {
    const runner = this.runner;
    if (!runner) return true;
    if (target.kind === "trigger") {
      return runner.firedTriggers.includes(target.id);
    }
    if (target.kind === "exit") return runner.exitReached;
    return runner.triggeredIds.includes(target.id);
  }

  /**
   * Interactions the hero can use right now on `mapId`: those that belong to
   * that map, are not done yet, and whose spot is within `radiusPx` of the
   * hero. Positions are map fractions; `toWorld` converts them.
   */
  availableInteractions(
    mapId: string,
    hero: { x: number; y: number },
    radiusPx: number,
    toWorld: (at: { x: number; y: number }) => { x: number; y: number },
  ): AdventureInteractionTarget[] {
    if (this.status !== "running") return [];
    return this.targets.filter((target) => {
      if (target.mapId !== mapId || this.isInteractionDone(target))
        return false;
      const spot = toWorld(target.at ?? { x: 0.5, y: 0.5 });
      return Math.hypot(hero.x - spot.x, hero.y - spot.y) <= radiusPx;
    });
  }

  /** Short "what to do next" hint for the objective line, or empty. */
  nextStepHint(mapId: string): string {
    const runner = this.runner;
    if (!runner || this.status !== "running") return "";
    const pending = this.targets.filter(
      (target) => !this.isInteractionDone(target),
    );
    const here = pending.filter((target) => target.mapId === mapId);
    const waiting = runner.groups.find(
      (group) =>
        !group.spawned &&
        group.trigger !== undefined &&
        !runner.firedTriggers.includes(group.trigger),
    );
    if (waiting) {
      const trigger = here.find(
        (target) => target.kind === "trigger" && target.id === waiting.trigger,
      );
      if (trigger) return `${trigger.label} to draw out the next group`;
    }
    const step = here.find((target) => !target.chest);
    if (step) return step.label;
    const chest = here.find((target) => target.chest);
    if (chest && runner.groups.every((group) => group.cleared)) {
      return `${chest.label} (optional)`;
    }
    return "";
  }

  /** True when enemy attacks must hit the encounter escort, not the hero. */
  isEscortObjective(): boolean {
    return this.runner?.objective.kind === "escortHp";
  }

  /** Advance the clock and apply due spawns, loot and end transitions. */
  tick(deltaMs: number): EncounterEvent[] {
    if (this.status !== "running") return [];
    const events = this.runner
      ? tickEncounterRunner(this.runner, Math.max(0, deltaMs))
      : [];
    this.applyEvents(events);
    return events;
  }

  /**
   * First visit to a linked map: start that map's own configured encounter
   * once, merged into this run, with its spawns owned by that map. Later
   * visits restore the saved enemies instead.
   */
  enterLinkedMap(mapId: string): void {
    if (this.startedMaps.has(mapId)) return;
    this.startedMaps.add(mapId);
    const runner = this.runner;
    if (!runner || this.status !== "running") return;
    const encounter = this.linkedEncounters.find(
      (row) => row.adventureMapId === mapId,
    );
    if (!encounter || encounter.id === runner.encounterId) return;
    const before = new Set(this.pendingSpawns);
    mergeLinkedEncounter(runner, encounter);
    this.applyEvents(tickEncounterRunner(runner, 0));
    for (const spawn of this.pendingSpawns) {
      if (!before.has(spawn)) this.spawnMaps.set(spawn.id, mapId);
    }
    for (const target of buildInteractionTargets(encounter)) {
      if (
        !this.targets.some((t) => t.kind === target.kind && t.id === target.id)
      ) {
        this.targets.push(target);
      }
    }
  }

  /** True once `mapId` has started its own encounter. */
  hasStartedMap(mapId: string): boolean {
    return this.startedMaps.has(mapId);
  }

  /**
   * Enemies a not-yet-visited linked map will hold when first entered, from
   * its configured encounter (groups without a trigger). 0 once started.
   */
  unvisitedEncounterCount(mapId: string): number {
    if (this.startedMaps.has(mapId)) return 0;
    const encounter = this.linkedEncounters.find(
      (row) => row.adventureMapId === mapId,
    );
    if (!encounter) return 0;
    return encounter.groups
      .filter((group) => group.trigger === undefined)
      .reduce((sum, group) => sum + (group.count ?? 1), 0);
  }

  /**
   * Hand the spawned group members to the scene's real entity stage.
   * With a map id, each spawn belongs to the map it is first drained on, and
   * spawns owned by another map stay queued until that map is shown again.
   */
  drainSpawns(mapId?: string): EncounterEnemySpawn[] {
    if (mapId === undefined) return this.pendingSpawns.splice(0);
    const due: EncounterEnemySpawn[] = [];
    const keep: EncounterEnemySpawn[] = [];
    for (const spawn of this.pendingSpawns) {
      const owner = this.spawnMaps.get(spawn.id) ?? mapId;
      this.spawnMaps.set(spawn.id, owner);
      (owner === mapId ? due : keep).push(spawn);
    }
    this.pendingSpawns.splice(0, this.pendingSpawns.length, ...keep);
    return due;
  }

  /**
   * Linked-map transition away from mapId: queued spawns not yet placed
   * belong to the map being left, and living records the current HP of the
   * undefeated bodies standing on it.
   */
  leaveMap(mapId: string, living: readonly { id: string; hp: number }[]): void {
    for (const spawn of this.pendingSpawns) {
      // Spawns already owned by another map keep that owner.
      this.spawnMaps.set(spawn.id, this.spawnMaps.get(spawn.id) ?? mapId);
    }
    for (const row of living) this.spawnHp.set(row.id, row.hp);
  }

  /**
   * Undefeated spawns owned by mapId that were already placed on an earlier
   * visit, with the HP they had when the hero left. Spawns still queued are
   * left for drainSpawns.
   */
  restoreSpawnsForMap(
    mapId: string,
  ): { spawn: EncounterEnemySpawn; hp: number }[] {
    const queued = new Set(this.pendingSpawns.map((spawn) => spawn.id));
    const out: { spawn: EncounterEnemySpawn; hp: number }[] = [];
    for (const spawn of this.spawnedEnemies) {
      if (spawn.defeated || queued.has(spawn.id)) continue;
      if (this.spawnMaps.get(spawn.id) !== mapId) continue;
      const hp = this.spawnHp.get(spawn.id) ?? spawn.maxHp;
      out.push({ spawn, hp: Math.min(spawn.maxHp, Math.max(1, hp)) });
    }
    return out;
  }

  /**
   * Count of undefeated enemies currently owned by each adventure map id.
   * Maps with zero remaining enemies are omitted.
   */
  remainingEnemiesByMap(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const spawn of this.spawnedEnemies) {
      if (spawn.defeated) continue;
      const owner = this.spawnMaps.get(spawn.id);
      if (!owner) continue;
      counts.set(owner, (counts.get(owner) ?? 0) + 1);
    }
    return counts;
  }

  /**
   * Like remainingEnemiesByMap, plus the enemies that linked maps not yet
   * visited will spawn on first entry, so exit labels are honest before then.
   */
  expectedEnemiesByMap(linkedMapIds: Iterable<string>): Map<string, number> {
    const counts = this.remainingEnemiesByMap();
    if (this.status !== "running") return counts;
    for (const mapId of linkedMapIds) {
      const extra = this.unvisitedEncounterCount(mapId);
      if (extra > 0) counts.set(mapId, (counts.get(mapId) ?? 0) + extra);
    }
    return counts;
  }

  /** Report one real enemy body defeated and return the resulting events. */
  noteEnemyKilled(spawnId: string): EncounterEvent[] {
    if (this.status !== "running") return [];
    const spawn = this.spawnedEnemies.find(
      (entry) => entry.id === spawnId && !entry.defeated,
    );
    if (!spawn) return [];
    spawn.defeated = true;
    if (!this.runner || spawn.groupIndex < 0) return [];
    const events = noteEncounterEnemyKilled(this.runner, spawn.groupIndex);
    this.applyEvents(events);
    return events;
  }

  /** Damage the escort for an escortHp objective. */
  damageEscort(amount: number): EncounterEvent[] {
    const runner = this.runner;
    if (!runner || this.status !== "running") return [];
    const events = damageEncounterEscort(runner, amount);
    this.applyEvents(events);
    return events;
  }

  /** Use one authored trigger, chest/marking or exit after a tap. */
  useInteraction(target: AdventureInteractionTarget): EncounterEvent[] {
    if (this.status !== "running") return [];
    const runner = this.runner;
    if (!runner) return [];
    let events: EncounterEvent[];
    if (target.kind === "trigger") {
      events = fireEncounterTrigger(runner, target.id);
    } else if (target.kind === "interactable") {
      events = triggerEncounterInteractable(runner, target.id);
    } else {
      events = reachEncounterExit(runner, target.id);
    }
    this.applyEvents(events);
    return events;
  }

  /** Flee: end a running encounter as lost; the caller keeps the spent day. */
  fail(): EncounterEvent[] {
    if (this.status !== "running") return [];
    const events: EncounterEvent[] = this.runner
      ? failEncounterRunner(this.runner)
      : [{ type: "lost" }];
    this.applyEvents(events);
    return events;
  }

  private applyEvents(events: readonly EncounterEvent[]): void {
    for (const event of events) {
      if (event.type === "spawn") this.spawnGroup(event);
      else if (event.type === "loot") this.applyLoot(event.loot);
      else this.status = event.type;
    }
  }

  private spawnGroup(event: Extract<EncounterEvent, { type: "spawn" }>): void {
    const def = this.enemyDefs[event.enemyId];
    const baseHp = def?.hp ?? 1;
    const displayName = def?.displayName ?? event.enemyId;
    const hpMul = event.elite?.hpMul ?? 1;
    const maxHp = Math.max(1, Math.round(baseHp * hpMul));
    for (let i = 0; i < event.count; i++) {
      const slot = this.enemySerial;
      this.enemySerial += 1;
      const spawn: EncounterEnemySpawn = {
        id: `e${slot + 1}`,
        slot,
        groupIndex: event.groupIndex,
        enemyId: event.enemyId,
        displayName,
        maxHp,
        spawnZone: event.spawnZone,
        defeated: false,
      };
      this.spawnedEnemies.push(spawn);
      this.pendingSpawns.push(spawn);
    }
  }

  private applyLoot(lootLine: EncounterLoot): void {
    const rolled = rollEncounterLootLine(lootLine, {
      catalog: this.catalog,
      loot: this.loot,
      rng: this.rng,
      claimedUniques: this.claimedUniques,
    });
    this.claimedUniques = rolled.claimedUniques;
    this.drops.push(...rolled.drops);
  }
}
