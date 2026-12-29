import { describe, expect, it, vi } from "vitest";
import type { EncounterDef } from "../core/data/normalizeAdventureEncounters";
import type { AdventureRandomEventsConfig } from "../core/data/normalizeAdventureRandomEvents";
import type { Rng } from "../core/rng";
import {
  ADVENTURE_RANDOM_EVENT_CHANCE,
  appendEncounterGroup,
  createEncounterRunner,
  damageEncounterEscort,
  encounterObjectiveLabel,
  failEncounterRunner,
  fireEncounterTrigger,
  noteEncounterEnemyKilled,
  reachEncounterExit,
  rollAdventureRandomEvent,
  tickEncounterRunner,
  triggerEncounterInteractable,
} from "./adventureEncounterRunner";

function makeEncounter(over: Partial<EncounterDef> = {}): EncounterDef {
  return {
    id: "enc_test",
    adventureMapId: "adv-a",
    objective: { kind: "clearGroups" },
    groups: [
      {
        atSec: 0,
        enemyId: "grunt",
        spawn: { zone: "north" },
        elite: { hpMul: 1.5 },
      },
      { atSec: 2, enemyId: "ward" },
    ],
    ...over,
  };
}

function rngFrom(values: number[]): Rng {
  let i = 0;
  return () => values[i++] ?? 0;
}

describe("adventure encounter runner: setup and spawning", () => {
  it("defaults missing group, chest and interactable fields", () => {
    const state = createEncounterRunner(
      makeEncounter({
        groups: [{ atSec: 0, enemyId: "grunt" }],
      }),
    );
    expect(state.groups).toEqual([
      {
        index: 0,
        enemyId: "grunt",
        count: 1,
        atMs: 0,
        spawnZone: undefined,
        trigger: undefined,
        elite: undefined,
        spawned: false,
        remaining: 1,
        cleared: false,
      },
    ]);
    expect(state.interactables).toEqual([]);
    expect(state.chests).toEqual([]);
    expect(state.escortHp).toBeNull();
  });

  it("keeps only listed required interactables and duplicate ids once", () => {
    const state = createEncounterRunner(
      makeEncounter({
        objective: {
          kind: "interact",
          interactables: ["lever", "shared", "lever"],
        },
        groups: [],
        chests: [
          {
            id: "shared",
            loot: { tableId: "t1", rolls: 1, level: 1 },
          },
          {
            id: "cache",
            trigger: "interact",
            loot: { tableId: "t1", rolls: 1, level: 1 },
          },
        ],
      }),
    );
    expect(state.interactables).toEqual([
      { id: "lever", triggered: false },
      { id: "shared", triggered: false },
    ]);
    expect(state.chests).toHaveLength(2);
  });

  it("spawns timed groups once and respects authored triggers", () => {
    const state = createEncounterRunner(
      makeEncounter({
        groups: [
          { atSec: 0, enemyId: "grunt", spawn: { zone: "north" } },
          { atSec: 2, enemyId: "ward", trigger: "lanterns" },
        ],
      }),
    );
    const first = tickEncounterRunner(state, 0);
    expect(first).toEqual([
      {
        type: "spawn",
        groupIndex: 0,
        enemyId: "grunt",
        count: 1,
        spawnZone: "north",
        elite: undefined,
      },
    ]);
    expect(state.groups[0]!.spawned).toBe(true);
    expect(tickEncounterRunner(state, 1000)).toEqual([]);
    expect(state.groups[1]!.spawned).toBe(false);

    // Firing the trigger before its atSec time does not spawn the group yet.
    expect(fireEncounterTrigger(state, "lanterns")).toEqual([]);
    expect(state.firedTriggers).toEqual(["lanterns"]);
    const second = tickEncounterRunner(state, 1000);
    expect(second).toMatchObject([
      { type: "spawn", groupIndex: 1, enemyId: "ward", count: 1 },
    ]);
    expect(tickEncounterRunner(state, 1000)).toEqual([]);
  });

  it("spawns a triggered group as soon as the trigger fires after its atSec", () => {
    const state = createEncounterRunner(
      makeEncounter({
        groups: [{ atSec: 1, enemyId: "ward", trigger: "lanterns" }],
      }),
    );
    tickEncounterRunner(state, 1500);
    expect(state.groups[0]!.spawned).toBe(false);
    const events = fireEncounterTrigger(state, "lanterns");
    expect(events).toMatchObject([
      { type: "spawn", groupIndex: 0, enemyId: "ward" },
    ]);
    expect(fireEncounterTrigger(state, "lanterns")).toEqual([]);
  });
});

describe("adventure encounter runner: objectives", () => {
  it("wins clearGroups after every spawned group is defeated and emits complete loot", () => {
    const state = createEncounterRunner(
      makeEncounter({
        lootOnComplete: {
          tableId: "adventure-hunt-t1",
          rolls: 1,
          level: 6,
          trigger: "objectiveComplete",
        },
      }),
    );
    expect(noteEncounterEnemyKilled(state, 0)).toEqual([]);
    expect(noteEncounterEnemyKilled(state, 9)).toEqual([]);
    tickEncounterRunner(state, 0);
    expect(noteEncounterEnemyKilled(state, 0)).toEqual([]);
    expect(noteEncounterEnemyKilled(state, 0)).toEqual([]);
    tickEncounterRunner(state, 2000);
    expect(noteEncounterEnemyKilled(state, 1)).toEqual([
      {
        type: "loot",
        source: "objectiveComplete",
        sourceId: "enc_test",
        trigger: "objectiveComplete",
        loot: {
          tableId: "adventure-hunt-t1",
          rolls: 1,
          level: 6,
          trigger: "objectiveComplete",
        },
      },
      { type: "won" },
    ]);
    expect(state.status).toBe("won");
    expect(noteEncounterEnemyKilled(state, 0)).toEqual([]);
    expect(tickEncounterRunner(state, 10)).toEqual([]);
    expect(fireEncounterTrigger(state, "x")).toEqual([]);
    expect(triggerEncounterInteractable(state, "x")).toEqual([]);
    expect(reachEncounterExit(state, "x")).toEqual([]);
    expect(failEncounterRunner(state)).toEqual([]);
    expect(damageEncounterEscort(state, 1)).toEqual([]);
  });

  it("uses the default loot trigger and can win without loot", () => {
    const withLoot = createEncounterRunner(
      makeEncounter({
        groups: [{ atSec: 0, enemyId: "grunt" }],
        lootOnComplete: { tableId: "t1", rolls: 1, level: 1 },
      }),
    );
    tickEncounterRunner(withLoot, 0);
    expect(noteEncounterEnemyKilled(withLoot, 0)).toEqual([
      {
        type: "loot",
        source: "objectiveComplete",
        sourceId: "enc_test",
        trigger: "objectiveComplete",
        loot: { tableId: "t1", rolls: 1, level: 1 },
      },
      { type: "won" },
    ]);

    const withoutLoot = createEncounterRunner(
      makeEncounter({ groups: [{ atSec: 0, enemyId: "grunt" }] }),
    );
    tickEncounterRunner(withoutLoot, 0);
    expect(noteEncounterEnemyKilled(withoutLoot, 0)).toEqual([{ type: "won" }]);
  });

  it("wins reachExit only at the authored zone", () => {
    const state = createEncounterRunner(
      makeEncounter({
        objective: { kind: "reachExit", exitZone: "east_gate" },
        groups: [],
      }),
    );
    expect(reachEncounterExit(state, "north")).toEqual([]);
    expect(reachEncounterExit(state, "east_gate")).toEqual([{ type: "won" }]);
    expect(state.status).toBe("won");
  });

  it("wins interact when required markings fire, and can use any marking with no list", () => {
    const state = createEncounterRunner(
      makeEncounter({
        objective: { kind: "interact", interactables: ["lever"] },
        groups: [],
        chests: [
          {
            id: "cache",
            trigger: "interact",
            loot: { tableId: "t1", rolls: 1, level: 1 },
          },
        ],
      }),
    );
    tickEncounterRunner(state, 0);
    expect(triggerEncounterInteractable(state, "unknown")).toEqual([]);
    // An optional chest grants loot but does not count as a required marking.
    expect(triggerEncounterInteractable(state, "cache")).toEqual([
      {
        type: "loot",
        source: "chest",
        sourceId: "cache",
        trigger: "interact",
        loot: { tableId: "t1", rolls: 1, level: 1 },
      },
    ]);
    expect(triggerEncounterInteractable(state, "cache")).toEqual([]);
    expect(triggerEncounterInteractable(state, "lever")).toEqual([
      { type: "won" },
    ]);

    const free = createEncounterRunner(
      makeEncounter({
        objective: { kind: "interact", interactables: [] },
        groups: [],
      }),
    );
    expect(tickEncounterRunner(free, 0)).toEqual([]);
    expect(triggerEncounterInteractable(free, "anything")).toEqual([
      { type: "won" },
    ]);
  });

  it("defaults omitted chest triggers to interact", () => {
    const state = createEncounterRunner(
      makeEncounter({
        objective: { kind: "interact" },
        groups: [],
        chests: [{ id: "cache", loot: { tableId: "t1", rolls: 1, level: 1 } }],
      }),
    );
    expect(triggerEncounterInteractable(state, "cache")).toEqual([
      {
        type: "loot",
        source: "chest",
        sourceId: "cache",
        trigger: "interact",
        loot: { tableId: "t1", rolls: 1, level: 1 },
      },
      { type: "won" },
    ]);
  });

  it("handles escortHp damage, failure, exit and timer win", () => {
    const state = createEncounterRunner(
      makeEncounter({
        objective: { kind: "escortHp", escortHp: 20, exitZone: "gate" },
        groups: [],
      }),
    );
    tickEncounterRunner(state, 0);
    expect(damageEncounterEscort(state, 0)).toEqual([]);
    expect(damageEncounterEscort(state, 8)).toEqual([]);
    expect(state.escortHp).toBe(12);
    expect(reachEncounterExit(state, "wrong")).toEqual([]);
    expect(reachEncounterExit(state, "gate")).toEqual([{ type: "won" }]);

    const timed = createEncounterRunner(
      makeEncounter({
        objective: {
          kind: "escortHp",
          escortHp: 10,
          durationSec: 5,
        },
        groups: [],
      }),
    );
    expect(tickEncounterRunner(timed, 4999)).toEqual([]);
    expect(tickEncounterRunner(timed, 1)).toEqual([{ type: "won" }]);

    const lost = createEncounterRunner(
      makeEncounter({
        objective: { kind: "escortHp", escortHp: 5, durationSec: 5 },
        groups: [],
      }),
    );
    expect(damageEncounterEscort(lost, 99)).toEqual([{ type: "lost" }]);
    expect(lost.status).toBe("lost");
    expect(lost.escortHp).toBe(0);
    expect(tickEncounterRunner(lost, 1000)).toEqual([]);
    expect(damageEncounterEscort(lost, 1)).toEqual([]);
    expect(failEncounterRunner(lost)).toEqual([]);
  });

  it("supports an escort with no authored HP fallback and an exit with no author zone", () => {
    const raw = makeEncounter({
      objective: { kind: "escortHp", durationSec: 1 },
      groups: [],
    });
    const state = createEncounterRunner(raw);
    expect(state.escortHp).toBe(1);
    expect(reachEncounterExit(state)).toEqual([{ type: "won" }]);
  });

  it("wins surviveSec at its duration and labels the remaining time", () => {
    const state = createEncounterRunner(
      makeEncounter({
        objective: { kind: "surviveSec", durationSec: 3 },
        groups: [],
      }),
    );
    expect(tickEncounterRunner(state, 499)).toEqual([]);
    expect(encounterObjectiveLabel(state)).toBe("Survive 3s");
    expect(tickEncounterRunner(state, 2000)).toEqual([]);
    expect(encounterObjectiveLabel(state)).toBe("Survive 1s");
    expect(tickEncounterRunner(state, 501)).toEqual([{ type: "won" }]);
    expect(encounterObjectiveLabel(state)).toBe("Survive 0s");
  });

  it("tracks multi-enemy groups until every member is defeated", () => {
    const state = createEncounterRunner(
      makeEncounter({
        groups: [{ atSec: 0, enemyId: "grunt", count: 2 }],
      }),
    );
    tickEncounterRunner(state, 0);
    expect(noteEncounterEnemyKilled(state, 0)).toEqual([]);
    expect(state.groups[0]).toMatchObject({ remaining: 1, cleared: false });
    expect(noteEncounterEnemyKilled(state, 0)).toEqual([{ type: "won" }]);
    expect(state.groups[0]).toMatchObject({ remaining: 0, cleared: true });
  });

  it("wins boss only when the authored boss enemy dies", () => {
    const state = createEncounterRunner(
      makeEncounter({
        objective: { kind: "boss", bossEnemyId: "shaman" },
        groups: [
          { atSec: 0, enemyId: "grunt" },
          { atSec: 0, enemyId: "shaman" },
        ],
      }),
    );
    tickEncounterRunner(state, 0);
    expect(noteEncounterEnemyKilled(state, 0)).toEqual([]);
    expect(state.bossDefeated).toBe(false);
    expect(noteEncounterEnemyKilled(state, 1)).toEqual([{ type: "won" }]);
  });

  it("ignores an unspawned group kill and reports all objective labels", () => {
    const clear = createEncounterRunner(makeEncounter());
    expect(noteEncounterEnemyKilled(clear, 0)).toEqual([]);
    expect(encounterObjectiveLabel(clear)).toBe("Defeat all groups (0/2)");
    tickEncounterRunner(clear, 0);
    noteEncounterEnemyKilled(clear, 0);
    expect(encounterObjectiveLabel(clear)).toBe("Defeat all groups (1/2)");

    const reach = createEncounterRunner(
      makeEncounter({
        objective: { kind: "reachExit", exitZone: "east" },
        groups: [],
      }),
    );
    expect(encounterObjectiveLabel(reach)).toBe("Reach east");
    const reachId = createEncounterRunner(
      makeEncounter({
        objective: { kind: "reachExit", exitZone: "blackwater_jetty" },
        groups: [],
      }),
    );
    expect(encounterObjectiveLabel(reachId)).toBe("Reach blackwater jetty");

    const interact = createEncounterRunner(
      makeEncounter({
        objective: { kind: "interact", interactables: ["a"] },
        groups: [],
      }),
    );
    expect(encounterObjectiveLabel(interact)).toBe("Use all markings (0/1)");
    triggerEncounterInteractable(interact, "a");
    expect(encounterObjectiveLabel(interact)).toBe("Use all markings (1/1)");

    const escort = createEncounterRunner(
      makeEncounter({
        objective: { kind: "escortHp", escortHp: 12, exitZone: "gate" },
        groups: [],
      }),
    );
    expect(encounterObjectiveLabel(escort)).toBe("Protect escort: 12/12 HP");
    damageEncounterEscort(escort, 5);
    expect(encounterObjectiveLabel(escort)).toBe("Protect escort: 7/12 HP");

    const boss = createEncounterRunner(
      makeEncounter({
        objective: { kind: "boss", bossEnemyId: "shaman" },
        groups: [],
      }),
    );
    expect(encounterObjectiveLabel(boss)).toBe("Defeat Shaman");
    expect(encounterObjectiveLabel(boss, () => "Shaman Oracle")).toBe(
      "Defeat Shaman Oracle",
    );
  });

  it("ignores exit reach for objectives that do not use an exit", () => {
    const state = createEncounterRunner(makeEncounter());
    expect(reachEncounterExit(state, "east")).toEqual([]);
  });

  it("fails a running encounter once", () => {
    const state = createEncounterRunner(makeEncounter());
    expect(failEncounterRunner(state)).toEqual([{ type: "lost" }]);
    expect(failEncounterRunner(state)).toEqual([]);
  });
});

describe("rollAdventureRandomEvent", () => {
  const CFG: AdventureRandomEventsConfig = {
    events: [
      { id: "ambush", activityId: "mist_hunt" },
      { id: "shrine_choice", activityId: "mist_hunt" },
      { id: "other", activityId: "quarry_run" },
    ],
  };

  it("never rolls for an activity with no events or an empty pool", () => {
    const rng = vi.fn(() => 0);
    expect(
      rollAdventureRandomEvent("heartwood_cutting", CFG, rng),
    ).toBeUndefined();
    expect(rng).not.toHaveBeenCalled();
    expect(
      rollAdventureRandomEvent("mist_hunt", { events: [] }, rng),
    ).toBeUndefined();
  });

  it("returns no event at or above the 25 percent chance", () => {
    expect(
      rollAdventureRandomEvent(
        "mist_hunt",
        CFG,
        rngFrom([ADVENTURE_RANDOM_EVENT_CHANCE]),
      ),
    ).toBeUndefined();
    expect(
      rollAdventureRandomEvent("mist_hunt", CFG, rngFrom([0.9])),
    ).toBeUndefined();
  });

  it("picks one event when the roll hits for any activity with a pool", () => {
    expect(
      rollAdventureRandomEvent("mist_hunt", CFG, rngFrom([0.1, 0])),
    ).toEqual({ id: "ambush", activityId: "mist_hunt" });
    expect(
      rollAdventureRandomEvent("mist_hunt", CFG, rngFrom([0.1, 0.9])),
    ).toEqual({ id: "shrine_choice", activityId: "mist_hunt" });
    expect(
      rollAdventureRandomEvent("quarry_run", CFG, rngFrom([0.1, 0])),
    ).toEqual({ id: "other", activityId: "quarry_run" });
  });
});

describe("appendEncounterGroup", () => {
  it("adds a spawned extra group and returns its spawn event", () => {
    const state = createEncounterRunner(makeEncounter());
    const event = appendEncounterGroup(state, "skirmisher", 2, "north");
    expect(event).toMatchObject({
      type: "spawn",
      enemyId: "skirmisher",
      count: 2,
      groupIndex: state.groups.length - 1,
    });
    expect(state.groups.at(-1)).toMatchObject({
      enemyId: "skirmisher",
      spawned: true,
      remaining: 2,
      blocksWin: true,
    });
  });

  it("blocks a win until the appended group is cleared", () => {
    const state = createEncounterRunner(
      makeEncounter({
        groups: [{ atSec: 0, enemyId: "grunt" }],
      }),
    );
    appendEncounterGroup(state, "skirmisher", 1, undefined);
    tickEncounterRunner(state, 0);
    expect(noteEncounterEnemyKilled(state, 0)).toEqual([]);
    expect(state.status).toBe("running");
    expect(noteEncounterEnemyKilled(state, 1)).toMatchObject([{ type: "won" }]);
  });
});
