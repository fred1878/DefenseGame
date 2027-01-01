import { describe, expect, it } from "vitest";
import type { EnemyDef } from "../../core/data/DataStore";
import type {
  EncounterDef,
  EncounterLoot,
} from "../../core/data/normalizeAdventureEncounters";
import type { AdventureRandomEventsConfig } from "../../core/data/normalizeAdventureRandomEvents";
import type { LootConfig } from "../../gear/loot";
import { createNewSave } from "../../core/save/GameState";
import { gearFixture } from "../../test/gearFixture";
import {
  AdventureEncounterController,
  resolveOutingRandomEvent,
  type AdventureEncounterOptions,
  type AdventureInteractionTarget,
} from "./adventureEncounterController";

const CATALOG = gearFixture();

const LOOT: LootConfig = {
  inventoryCapacity: 20,
  sellBackPct: 50,
  lostNightGoldPct: 40,
  tables: {
    hunt: {
      minRolls: 1,
      maxRolls: 1,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 100 } }],
    },
    double: {
      minRolls: 2,
      maxRolls: 2,
      minItemLevelOffset: 0,
      maxItemLevelOffset: 0,
      rarityByLevel: [{ fromLevel: 1, weights: { common: 100 } }],
    },
  },
};

function enemy(hp: number, damage: number, displayName = "Grunt"): EnemyDef {
  return {
    hp,
    speedWu: 40,
    damage,
    damageType: "impact",
    weight: 1,
    challengeRating: 1,
    behavior: "meleeChaser",
    textureKey: "enemy_grunt",
    displayName,
    bodyRadiusWu: 18,
    combat: {},
  };
}

const ENEMIES: Record<string, EnemyDef> = {
  grunt: enemy(30, 5, "Grunt"),
};

const ENCOUNTER: EncounterDef = {
  id: "enc_test",
  adventureMapId: "adv-a",
  objective: { kind: "clearGroups" },
  groups: [{ atSec: 0, enemyId: "grunt" }],
};

const EVENTS: AdventureRandomEventsConfig = {
  events: [{ id: "ambush", activityId: "mist_hunt" }],
};

function makeController(
  over: Partial<AdventureEncounterOptions> = {},
): AdventureEncounterController {
  return new AdventureEncounterController({
    encounter: ENCOUNTER,
    activityId: "mist_hunt",
    randomEvents: EVENTS,
    rng: () => 0.9,
    enemyDefs: ENEMIES,
    catalog: CATALOG,
    loot: LOOT,
    ...over,
  });
}

function chestLoot(tableId = "hunt", rolls = 1): EncounterLoot {
  return { tableId, rolls, level: 1 };
}

describe("AdventureEncounterController", () => {
  it("owns the runner, labels its objective and queues due spawns", () => {
    const controller = makeController({ rng: () => 0 });
    expect(controller.objectiveLabel()).toBe("Defeat all groups (0/2)");
    expect(controller.eventLabel).toBe("Event: ambush");
    expect(controller.lootLabel()).toBe("Loot: none");
    expect(controller.isEscortObjective()).toBe(false);
    expect(controller.tick(0)).toMatchObject([
      { type: "spawn", enemyId: "grunt" },
    ]);
    expect(controller.tick(0)).toEqual([]);
    expect(controller.drainSpawns().map((spawn) => spawn.enemyId)).toEqual([
      "skirmisher",
      "skirmisher",
      "grunt",
    ]);
    expect(controller.drainSpawns()).toEqual([]);
  });

  it("builds trigger, chest, marking and exit targets once each", () => {
    const controller = makeController({
      encounter: {
        ...ENCOUNTER,
        objective: {
          kind: "interact",
          interactables: ["lever", "ward", "lever"],
          exitZone: "gate",
        },
        groups: [
          { atSec: 0, enemyId: "grunt", trigger: "lanterns" },
          { atSec: 0, enemyId: "grunt" },
        ],
        chests: [
          { id: "cache", loot: chestLoot() },
          { id: "lever", loot: chestLoot() },
        ],
      },
    });
    expect(controller.interactionTargets()).toEqual([
      {
        kind: "trigger",
        id: "lanterns",
        label: "Use lanterns",
        mapId: "adv-a",
        at: { x: 0.5, y: 0.5 },
        chest: false,
      },
      {
        kind: "interactable",
        id: "cache",
        label: "Open cache",
        mapId: "adv-a",
        at: { x: 0.5, y: 0.5 },
        chest: false,
      },
      {
        kind: "interactable",
        id: "lever",
        label: "Open lever",
        mapId: "adv-a",
        at: { x: 0.5, y: 0.5 },
        chest: false,
      },
      {
        kind: "interactable",
        id: "ward",
        label: "Use ward",
        mapId: "adv-a",
        at: { x: 0.5, y: 0.5 },
        chest: false,
      },
      {
        kind: "exit",
        id: "gate",
        label: "Reach gate",
        mapId: "adv-a",
        at: { x: 0.5, y: 0.5 },
        chest: false,
      },
    ]);

    const plain = makeController({ encounter: { ...ENCOUNTER, groups: [] } });
    expect(plain.interactionTargets()).toEqual([]);
  });

  it("names the boss in a boss objective, with a humanised fallback", () => {
    const boss = {
      ...ENCOUNTER,
      objective: { kind: "boss" as const, bossEnemyId: "grunt" },
      groups: [],
    };
    expect(makeController({ encounter: boss }).objectiveLabel()).toBe(
      "Defeat Grunt",
    );
    const unknown = {
      ...ENCOUNTER,
      objective: { kind: "boss" as const, bossEnemyId: "shaman_t3" },
      groups: [],
    };
    expect(makeController({ encounter: unknown }).objectiveLabel()).toBe(
      "Defeat Shaman t3",
    );
  });

  it("humanises raw ids in button and event labels", () => {
    const controller = makeController({
      randomEvents: {
        events: [{ id: "shrine_choice", activityId: "mist_hunt" }],
      },
      rng: () => 0,
      encounter: {
        ...ENCOUNTER,
        objective: {
          kind: "interact",
          interactables: ["crypt_ward"],
          exitZone: "blackwater_jetty",
        },
        groups: [{ atSec: 0, enemyId: "grunt", trigger: "lanternPostsLit" }],
        chests: [{ id: "grove_cache", loot: chestLoot() }],
      },
    });
    expect(controller.eventLabel).toBe("Event: shrine choice");
    expect(controller.interactionTargets().map((t) => t.label)).toEqual([
      "Light lantern posts",
      "Open grove cache",
      "Use crypt ward",
      "Reach blackwater jetty",
    ]);
  });

  it("ignores a shrine hit and a cache row with no table", () => {
    const shrine = makeController({
      rng: () => 0,
      randomEvents: {
        events: [
          {
            id: "shrine_choice",
            activityId: "mist_hunt",
            kind: "shrine",
            buffId: "wall_repair_boost",
          },
        ],
      },
    });
    expect(shrine.eventLabel).toBe("Event: shrine choice");
    expect(shrine.drainSpawns()).toEqual([]);
    const cache = makeController({
      rng: () => 0,
      randomEvents: {
        events: [{ id: "trap_cache", activityId: "mist_hunt" }],
      },
    });
    expect(cache.drops).toEqual([]);
  });

  it("rolls cache loot into the run drops", () => {
    const controller = makeController({
      rng: () => 0,
      level: 7,
      randomEvents: {
        events: [
          {
            id: "trap_cache",
            activityId: "mist_hunt",
            kind: "cache",
            tableId: "hunt",
          },
        ],
      },
    });
    expect(controller.eventLabel).toBe("Event: trap cache");
    expect(controller.drops.length).toBeGreaterThan(0);
    expect(controller.drops[0]?.itemLevel).toBe(7);
  });

  it("keeps a clearGroups win open until the ambush group is dead", () => {
    const controller = makeController({ rng: () => 0 });
    controller.tick(0);
    const spawns = controller.drainSpawns();
    expect(spawns.map((spawn) => spawn.groupIndex)).toEqual([1, 1, 0]);
    expect(controller.noteEnemyKilled(spawns[2]!.id)).toEqual([]);
    expect(controller.status).toBe("running");
    expect(controller.noteEnemyKilled(spawns[0]!.id)).toEqual([]);
    expect(controller.noteEnemyKilled(spawns[1]!.id)).toEqual([
      { type: "won" },
    ]);
  });

  it("skips a stored miss and does not reapply a later-leg event", () => {
    const missed = makeController({ randomEvent: null, rng: () => 0 });
    expect(missed.eventLabel).toBe("");
    expect(missed.drainSpawns()).toEqual([]);
    const later = makeController({
      rng: () => 0,
      randomEvent: { id: "ambush", activityId: "mist_hunt" },
      applyEventEffects: false,
    });
    expect(later.eventLabel).toBe("Event: ambush");
    expect(later.drainSpawns()).toEqual([]);
    later.tick(0);
    expect(later.drainSpawns().map((spawn) => spawn.enemyId)).toEqual([
      "grunt",
    ]);
  });

  it("handles a missing encounter without crashing", () => {
    const controller = makeController({
      encounter: undefined,
      rng: () => 0.9,
    });
    expect(controller.objectiveLabel()).toBe("No encounter data.");
    expect(controller.eventLabel).toBe("");
    expect(controller.lootLabel()).toBe("Loot: none");
    expect(controller.isEscortObjective()).toBe(false);
    expect(controller.tick(16)).toEqual([]);
    expect(controller.noteEnemyKilled("e1")).toEqual([]);
    expect(controller.damageEscort(5)).toEqual([]);
    const target: AdventureInteractionTarget = {
      kind: "trigger",
      id: "x",
      label: "Use x",
    };
    expect(controller.useInteraction(target)).toEqual([]);
    expect(controller.fail()).toEqual([{ type: "lost" }]);
    expect(controller.fail()).toEqual([]);
    expect(controller.tick(16)).toEqual([]);
    expect(controller.damageEscort(5)).toEqual([]);
    expect(controller.noteEnemyKilled("e1")).toEqual([]);
    expect(controller.useInteraction(target)).toEqual([]);
  });

  it("queues spawn descriptors with fallback enemy data and elite HP multipliers", () => {
    const controller = makeController({
      encounter: {
        ...ENCOUNTER,
        groups: [
          {
            atSec: 0,
            enemyId: "grunt",
            count: 2,
            spawn: { zone: "north" },
            elite: { hpMul: 2 },
          },
          { atSec: 0, enemyId: "missing", elite: {} },
          { atSec: 0, enemyId: "grunt" },
        ],
      },
    });
    expect(controller.tick(0)).toHaveLength(3);
    expect(controller.spawnedEnemies).toHaveLength(4);
    expect(controller.spawnedEnemies[0]).toMatchObject({
      id: "e1",
      slot: 0,
      groupIndex: 0,
      enemyId: "grunt",
      displayName: "Grunt",
      maxHp: 60,
      spawnZone: "north",
      defeated: false,
    });
    expect(controller.spawnedEnemies[1]).toMatchObject({ id: "e2", maxHp: 60 });
    expect(controller.spawnedEnemies[2]).toMatchObject({
      id: "e3",
      groupIndex: 1,
      enemyId: "missing",
      displayName: "missing",
      maxHp: 1,
    });
    expect(controller.spawnedEnemies[3]).toMatchObject({
      id: "e4",
      groupIndex: 2,
      maxHp: 30,
    });
    expect(controller.drainSpawns()).toHaveLength(4);
  });

  it("reports kills once per spawn and ends the encounter when cleared", () => {
    const controller = makeController({
      encounter: {
        ...ENCOUNTER,
        groups: [{ atSec: 0, enemyId: "grunt", count: 2 }],
      },
    });
    controller.tick(0);
    expect(controller.noteEnemyKilled("unknown")).toEqual([]);
    expect(controller.noteEnemyKilled("e1")).toEqual([]);
    expect(controller.spawnedEnemies[0]!.defeated).toBe(true);
    expect(controller.noteEnemyKilled("e1")).toEqual([]);
    expect(controller.noteEnemyKilled("e2")).toEqual([{ type: "won" }]);
    expect(controller.status).toBe("won");
    expect(controller.noteEnemyKilled("e2")).toEqual([]);
    expect(controller.tick(1500)).toEqual([]);
  });

  it("routes damage to the escort for escortHp objectives", () => {
    const controller = makeController({
      encounter: {
        ...ENCOUNTER,
        objective: {
          kind: "escortHp",
          escortHp: 10,
          durationSec: 20,
        },
        groups: [{ atSec: 0, enemyId: "grunt", count: 1 }],
      },
    });
    expect(controller.isEscortObjective()).toBe(true);
    controller.tick(0);
    expect(controller.damageEscort(0)).toEqual([]);
    expect(controller.damageEscort(5)).toEqual([]);
    expect(controller.objectiveLabel()).toBe("Protect escort: 5/10 HP");
    expect(controller.damageEscort(5)).toEqual([{ type: "lost" }]);
    expect(controller.status).toBe("lost");
    expect(controller.damageEscort(1)).toEqual([]);

    const failed = makeController();
    failed.tick(0);
    failed.fail();
    expect(failed.damageEscort(1)).toEqual([]);
  });

  it("emits loot on chest interaction and labels one or many items", () => {
    const one = makeController({
      encounter: {
        ...ENCOUNTER,
        objective: { kind: "interact", interactables: ["cache"] },
        groups: [],
        chests: [{ id: "cache", loot: chestLoot() }],
      },
    });
    one.tick(0);
    expect(
      one.useInteraction({
        kind: "interactable",
        id: "cache",
        label: "Open cache",
      }),
    ).toMatchObject([{ type: "loot" }, { type: "won" }]);
    expect(one.drops).toHaveLength(1);
    expect(one.lootLabel()).toBe("Loot: 1 item");

    const many = makeController({
      encounter: {
        ...ENCOUNTER,
        objective: { kind: "interact", interactables: ["cache"] },
        groups: [],
        chests: [{ id: "cache", loot: chestLoot("double") }],
      },
    });
    many.tick(0);
    expect(
      many.useInteraction({
        kind: "interactable",
        id: "cache",
        label: "Open cache",
      }),
    ).toMatchObject([{ type: "loot" }, { type: "won" }]);
    expect(many.drops).toHaveLength(2);
    expect(many.lootLabel()).toBe("Loot: 2 items");
    expect(
      many.useInteraction({ kind: "exit", id: "gate", label: "go" }),
    ).toEqual([]);
  });

  it("emits completion loot on a kill and stops further actions", () => {
    const controller = makeController({
      encounter: {
        ...ENCOUNTER,
        lootOnComplete: chestLoot("hunt"),
      },
    });
    controller.tick(0);
    expect(controller.noteEnemyKilled("e1")).toMatchObject([
      { type: "loot", source: "objectiveComplete" },
      { type: "won" },
    ]);
    expect(controller.drops).toHaveLength(1);
    expect(controller.lootLabel()).toBe("Loot: 1 item");
    expect(
      controller.useInteraction({ kind: "trigger", id: "x", label: "x" }),
    ).toEqual([]);
  });

  it("uses triggers, interactables and exits through the same entry point", () => {
    const trigger = makeController({
      encounter: {
        ...ENCOUNTER,
        groups: [{ atSec: 0, enemyId: "grunt", trigger: "lanterns" }],
      },
    });
    trigger.tick(0);
    expect(trigger.spawnedEnemies).toHaveLength(0);
    expect(
      trigger.useInteraction({
        kind: "trigger",
        id: "lanterns",
        label: "Use lanterns",
      }),
    ).toMatchObject([{ type: "spawn" }]);
    expect(trigger.spawnedEnemies).toHaveLength(1);
    expect(trigger.drainSpawns()).toHaveLength(1);

    const lever = makeController({
      encounter: {
        ...ENCOUNTER,
        objective: { kind: "interact", interactables: ["lever"] },
        groups: [],
      },
    });
    lever.tick(0);
    expect(
      lever.useInteraction({
        kind: "interactable",
        id: "lever",
        label: "Use lever",
      }),
    ).toEqual([{ type: "won" }]);

    const exit = makeController({
      encounter: {
        ...ENCOUNTER,
        objective: { kind: "reachExit", exitZone: "gate" },
        groups: [],
      },
    });
    exit.tick(0);
    expect(
      exit.useInteraction({ kind: "exit", id: "gate", label: "Reach gate" }),
    ).toEqual([{ type: "won" }]);
  });

  it("wins timed objectives during tick and fails on Flee", () => {
    const timed = makeController({
      encounter: {
        ...ENCOUNTER,
        objective: { kind: "surviveSec", durationSec: 1 },
        groups: [],
      },
    });
    expect(timed.tick(1000)).toEqual([{ type: "won" }]);
    expect(timed.status).toBe("won");
    expect(timed.tick(1)).toEqual([]);

    const fled = makeController();
    fled.tick(0);
    expect(fled.fail()).toEqual([{ type: "lost" }]);
    expect(fled.status).toBe("lost");
    expect(fled.fail()).toEqual([]);
    expect(fled.useInteraction({ kind: "exit", id: "x", label: "x" })).toEqual(
      [],
    );
  });

  it("spawns an ambush without a runner when encounter data is missing", () => {
    const controller = makeController({ encounter: undefined, rng: () => 0 });
    const spawns = controller.drainSpawns();
    expect(spawns).toMatchObject([
      { enemyId: "skirmisher", groupIndex: -1 },
      { enemyId: "skirmisher", groupIndex: -1 },
    ]);
    expect(controller.noteEnemyKilled(spawns[0]!.id)).toEqual([]);
  });
});

describe("resolveOutingRandomEvent", () => {
  const events: AdventureRandomEventsConfig = {
    events: [{ id: "ambush", activityId: "mist_hunt", kind: "ambush" }],
  };

  it("rolls once, stores the result, and reuses it on later legs", () => {
    const fresh = createNewSave();
    const local = resolveOutingRandomEvent(
      fresh,
      "mist_hunt",
      events,
      () => 0,
      0,
    );
    expect(local.event?.id).toBe("ambush");
    expect(local.save).toBe(fresh);

    const started = {
      ...fresh,
      day: {
        segment: "morning" as const,
        spent: ["morning" as const],
        activeRun: { activityId: "mist_hunt" },
      },
    };
    const rolled = resolveOutingRandomEvent(
      started,
      "mist_hunt",
      events,
      () => 0,
      0,
    );
    expect(rolled.save.day?.activeRun).toMatchObject({
      randomEventRolled: true,
      randomEventId: "ambush",
      randomEventLeg: 0,
    });
    const later = resolveOutingRandomEvent(
      rolled.save,
      "mist_hunt",
      events,
      () => 0,
      1,
    );
    expect(later.event?.id).toBe("ambush");
    expect(later.applyEffects).toBe(false);
    const resume = resolveOutingRandomEvent(
      rolled.save,
      "mist_hunt",
      events,
      () => 0.9,
      0,
    );
    expect(resume.applyEffects).toBe(true);

    const missed = resolveOutingRandomEvent(
      {
        ...started,
        day: {
          ...started.day,
          activeRun: {
            activityId: "mist_hunt",
            randomEventRolled: true,
          },
        },
      },
      "mist_hunt",
      events,
      () => 0,
      0,
    );
    expect(missed.event).toBeNull();
    const unknown = resolveOutingRandomEvent(
      {
        ...started,
        day: {
          ...started.day,
          activeRun: {
            activityId: "mist_hunt",
            randomEventRolled: true,
            randomEventId: "gone",
          },
        },
      },
      "mist_hunt",
      events,
      () => 0,
      0,
    );
    expect(unknown.event).toBeNull();
  });
});

describe("AdventureEncounterController linked-map spawn ownership", () => {
  const twoGroups: EncounterDef = {
    id: "enc_linked",
    adventureMapId: "map-a",
    objective: { kind: "clearGroups" },
    groups: [
      { atSec: 0, enemyId: "grunt", count: 2 },
      { atSec: 5, enemyId: "grunt" },
    ],
  };

  it("restores undefeated spawns with their saved HP only on the map that owns them", () => {
    const c = makeController({ encounter: twoGroups });
    c.tick(0);
    const placed = c.drainSpawns("map-a");
    expect(placed).toHaveLength(2);
    const [first, second] = placed;
    c.noteEnemyKilled(second!.id);

    // Leave map-a with the survivor hurt, visit map-b.
    c.leaveMap("map-a", [{ id: first!.id, hp: 12 }]);
    expect(c.restoreSpawnsForMap("map-b")).toEqual([]);
    expect(c.drainSpawns("map-b")).toEqual([]);

    // A timed group fires while the hero is on map-b: it belongs to map-b.
    c.tick(5000);
    const late = c.drainSpawns("map-b");
    expect(late).toHaveLength(1);
    expect(c.drainSpawns("map-b")).toEqual([]);

    // Back on map-a: only the surviving map-a spawn returns, at 12 HP.
    c.leaveMap("map-b", [{ id: late[0]!.id, hp: 20 }]);
    expect(c.restoreSpawnsForMap("map-a")).toEqual([{ spawn: first, hp: 12 }]);
    expect(c.restoreSpawnsForMap("map-b")).toEqual([
      { spawn: late[0], hp: 20 },
    ]);

    // Clearing the restored spawn completes the objective.
    c.noteEnemyKilled(first!.id);
    c.noteEnemyKilled(late[0]!.id);
    expect(c.status).toBe("won");
    expect(c.restoreSpawnsForMap("map-a")).toEqual([]);
  });

  it("keeps queued spawns for their own map and clamps restored HP", () => {
    const c = makeController({ encounter: twoGroups });
    c.tick(0);
    // Leave before the first drain: the queued spawns belong to map-a.
    c.leaveMap("map-a", []);
    expect(c.drainSpawns("map-b")).toEqual([]);
    expect(c.restoreSpawnsForMap("map-a")).toEqual([]);
    const placed = c.drainSpawns("map-a");
    expect(placed).toHaveLength(2);
    // Never recorded HP: full HP. Recorded out-of-range HP is clamped.
    expect(c.restoreSpawnsForMap("map-a").map((r) => r.hp)).toEqual([30, 30]);
    c.leaveMap("map-a", [
      { id: placed[0]!.id, hp: 999 },
      { id: placed[1]!.id, hp: 0 },
    ]);
    expect(c.restoreSpawnsForMap("map-a").map((r) => r.hp)).toEqual([30, 1]);
    // Unknown ids in the living list are ignored.
    c.leaveMap("map-a", [{ id: "nope", hp: 3 }]);
    expect(c.restoreSpawnsForMap("map-a")).toHaveLength(2);
  });

  it("reports remaining undefeated enemies grouped by owning map", () => {
    const c = makeController({ encounter: twoGroups });
    c.tick(0);
    // Before drain/leaveMap, spawns have no owner yet -> omitted
    expect(c.remainingEnemiesByMap().size).toBe(0);
    const placedA = c.drainSpawns("map-a");
    expect(c.remainingEnemiesByMap().get("map-a")).toBe(2);
    c.noteEnemyKilled(placedA[0]!.id);
    expect(c.remainingEnemiesByMap().get("map-a")).toBe(1);
    c.leaveMap("map-a", [{ id: placedA[1]!.id, hp: 15 }]);
    c.tick(5000);
    c.drainSpawns("map-b");
    expect(c.remainingEnemiesByMap()).toEqual(
      new Map([
        ["map-a", 1],
        ["map-b", 1],
      ]),
    );
  });

  it("offers interactions only on their own map, near the spot, and until used", () => {
    const controller = makeController({
      encounter: {
        id: "enc_inline",
        adventureMapId: "adv-inline",
        objective: { kind: "clearGroups" },
        groups: [
          { atSec: 0, enemyId: "grunt" },
          { atSec: 0, enemyId: "grunt", trigger: "postsLit" },
        ],
        chests: [{ id: "inline_cache", loot: chestLoot() }],
        interactionPoints: {
          postsLit: { x: 0.5, y: 0.5, label: "Light the posts" },
          inline_cache: { x: 0.1, y: 0.1 },
        },
      },
    });
    const toWorld = (at: { x: number; y: number }) => ({
      x: at.x * 1000,
      y: at.y * 1000,
    });
    const labels = (mapId: string, hero: { x: number; y: number }) =>
      controller
        .availableInteractions(mapId, hero, 100, toWorld)
        .map((t) => t.label);
    expect(labels("adv-inline", { x: 520, y: 500 })).toEqual([
      "Light the posts",
    ]);
    expect(labels("adv-inline", { x: 800, y: 500 })).toEqual([]);
    expect(labels("adv-other", { x: 500, y: 500 })).toEqual([]);
    expect(labels("adv-inline", { x: 100, y: 100 })).toEqual([
      "Open inline cache",
    ]);
    expect(controller.nextStepHint("adv-inline")).toBe(
      "Light the posts to draw out the next group",
    );
    expect(controller.nextStepHint("adv-other")).toBe("");

    const trigger = controller
      .interactionTargets()
      .find((t) => t.kind === "trigger")!;
    controller.useInteraction(trigger);
    expect(controller.isInteractionDone(trigger)).toBe(true);
    expect(labels("adv-inline", { x: 500, y: 500 })).toEqual([]);
    const cache = controller
      .interactionTargets()
      .find((t) => t.id === "inline_cache")!;
    controller.useInteraction(cache);
    expect(controller.isInteractionDone(cache)).toBe(true);
  });

  it("hints at required markings and the exit, and reports nothing without an encounter", () => {
    const markings = makeController({
      encounter: {
        id: "enc_marks",
        adventureMapId: "adv-marks",
        objective: { kind: "interact", interactables: ["old_ward"] },
        groups: [],
      },
    });
    expect(markings.nextStepHint("adv-marks")).toBe("Use old ward");
    const exit = makeController({
      encounter: {
        id: "enc_exit",
        adventureMapId: "adv-exit",
        objective: { kind: "reachExit", exitZone: "far_dock" },
        groups: [],
      },
    });
    const exitTarget = exit.interactionTargets()[0]!;
    expect(exit.nextStepHint("adv-exit")).toBe("Reach far dock");
    exit.useInteraction(exitTarget);
    expect(exit.isInteractionDone(exitTarget)).toBe(true);
    const none = makeController({ encounter: undefined });
    expect(none.nextStepHint("adv-none")).toBe("");
    expect(
      none.availableInteractions("adv-none", { x: 0, y: 0 }, 100, (at) => at),
    ).toEqual([]);
    expect(
      none.isInteractionDone({ kind: "trigger", id: "x", label: "x" }),
    ).toBe(true);
  });

  it("starts a linked map's own encounter once and keeps its enemies on that map", () => {
    const start: EncounterDef = {
      id: "enc_start",
      adventureMapId: "map-start",
      objective: { kind: "clearGroups" },
      groups: [{ atSec: 0, enemyId: "grunt", count: 2 }],
    };
    const linked: EncounterDef = {
      id: "enc_linked",
      adventureMapId: "map-linked",
      objective: { kind: "clearGroups" },
      groups: [
        { atSec: 0, enemyId: "grunt", count: 3 },
        { atSec: 5, enemyId: "grunt", trigger: "bell" },
      ],
      chests: [{ id: "linked_cache", loot: chestLoot() }],
    };
    const controller = makeController({
      encounter: start,
      encounters: [start, linked],
      startMapId: "map-start",
    });
    controller.tick(0);
    expect(controller.drainSpawns("map-start")).toHaveLength(2);
    expect(controller.unvisitedEncounterCount("map-linked")).toBe(3);
    expect(
      controller.expectedEnemiesByMap(["map-linked"]).get("map-linked"),
    ).toBe(3);

    controller.enterLinkedMap("map-linked");
    expect(controller.hasStartedMap("map-linked")).toBe(true);
    const spawned = controller.drainSpawns("map-linked");
    expect(spawned).toHaveLength(3);
    expect(controller.unvisitedEncounterCount("map-linked")).toBe(0);
    expect(controller.remainingEnemiesByMap().get("map-linked")).toBe(3);
    expect(
      controller.interactionTargets().some((t) => t.id === "linked_cache"),
    ).toBe(true);
    expect(controller.objectiveLabel()).toBe("Defeat all groups (0/3)");

    // Revisiting does not spawn the encounter again.
    controller.enterLinkedMap("map-linked");
    expect(controller.drainSpawns("map-linked")).toHaveLength(0);

    // Unknown or already-started maps are no-ops.
    controller.enterLinkedMap("map-none");
    expect(controller.unvisitedEncounterCount("map-unknown")).toBe(0);
    controller.enterLinkedMap("map-start");
    expect(controller.unvisitedEncounterCount("map-none")).toBe(0);
  });

  it("does not start linked encounters without a runner or after the run ended", () => {
    const none = makeController({ encounter: undefined });
    none.enterLinkedMap("map-x");
    expect(none.drainSpawns("map-x")).toHaveLength(0);
    const ended = makeController({
      encounters: [
        {
          id: "enc_l",
          adventureMapId: "map-l",
          objective: { kind: "clearGroups" },
          groups: [{ atSec: 0, enemyId: "grunt" }],
        },
      ],
    });
    ended.fail();
    ended.enterLinkedMap("map-l");
    expect(ended.drainSpawns("map-l")).toHaveLength(0);
    expect(ended.expectedEnemiesByMap(["map-l"]).size).toBe(0);
  });

  it("suggests an optional chest once every group is cleared", () => {
    const controller = makeController({
      encounter: {
        id: "enc_chest",
        adventureMapId: "adv-chest",
        objective: { kind: "surviveSec", durationSec: 600 },
        groups: [],
        chests: [{ id: "side_cache", loot: chestLoot() }],
      },
    });
    expect(controller.nextStepHint("adv-chest")).toBe(
      "Open side cache (optional)",
    );
  });

  it("merges linked chests and markings without duplicating shared ids", () => {
    const start: EncounterDef = {
      id: "enc_s",
      adventureMapId: "map-s",
      objective: { kind: "clearGroups" },
      groups: [{ atSec: 0, enemyId: "grunt" }],
      chests: [{ id: "shared_cache", loot: chestLoot() }],
    };
    const linked: EncounterDef = {
      id: "enc_l",
      adventureMapId: "map-l",
      objective: { kind: "interact", interactables: ["linked_seal"] },
      groups: [{ atSec: 0, enemyId: "grunt" }],
      chests: [
        { id: "shared_cache", loot: chestLoot() },
        { id: "linked_cache", loot: chestLoot() },
      ],
    };
    const controller = makeController({
      encounter: start,
      encounters: [start, linked],
      startMapId: "map-s",
    });
    controller.enterLinkedMap("map-l");
    controller.enterLinkedMap("map-l2");
    const ids = controller.interactionTargets().map((t) => t.id);
    expect(ids.filter((id) => id === "shared_cache")).toHaveLength(1);
    expect(ids).toContain("linked_cache");
    expect(ids).toContain("linked_seal");
    expect(controller.nextStepHint("map-l")).toBe("Open linked cache");
  });

  it("uses the map centre for interactions without an authored spot", () => {
    const controller = makeController({
      encounter: {
        id: "enc_centre",
        adventureMapId: "adv-centre",
        objective: { kind: "clearGroups" },
        groups: [{ atSec: 0, enemyId: "grunt" }],
        chests: [{ id: "middle_cache", loot: chestLoot() }],
      },
    });
    const near = controller.availableInteractions(
      "adv-centre",
      { x: 0.5, y: 0.55 },
      0.1,
      (at) => at,
    );
    expect(near.map((t) => t.id)).toEqual(["middle_cache"]);
  });

  it("keeps earlier pending spawns on their own map when a linked map starts", () => {
    const start: EncounterDef = {
      id: "enc_p",
      adventureMapId: "map-p",
      objective: { kind: "clearGroups" },
      groups: [{ atSec: 0, enemyId: "grunt", count: 2 }],
    };
    const linked: EncounterDef = {
      id: "enc_q",
      adventureMapId: "map-q",
      objective: { kind: "interact", interactables: ["q_seal"] },
      groups: [{ atSec: 0, enemyId: "grunt" }],
    };
    const controller = makeController({
      encounter: start,
      encounters: [start, linked, { ...linked, id: "enc_q2" }],
      startMapId: "map-p",
    });
    controller.tick(0);
    // Start-map spawns are still queued when the linked map starts.
    controller.enterLinkedMap("map-q");
    expect(controller.drainSpawns("map-p")).toHaveLength(2);
    expect(controller.drainSpawns("map-q")).toHaveLength(1);
  });

  it("adds a linked interact objective's markings once", () => {
    const start: EncounterDef = {
      id: "enc_m",
      adventureMapId: "map-m",
      objective: { kind: "interact", interactables: ["m_seal"] },
      groups: [],
    };
    const linked: EncounterDef = {
      id: "enc_n",
      adventureMapId: "map-n",
      objective: { kind: "interact", interactables: ["m_seal", "n_seal"] },
      groups: [],
    };
    const noList: EncounterDef = {
      id: "enc_o",
      adventureMapId: "map-o",
      objective: { kind: "interact" },
      groups: [],
    };
    const controller = makeController({
      encounter: start,
      encounters: [start, linked, noList],
      startMapId: "map-m",
    });
    controller.enterLinkedMap("map-n");
    controller.enterLinkedMap("map-o");
    const ids = controller.interactionTargets().map((t) => t.id);
    expect(ids.filter((id) => id === "m_seal")).toHaveLength(1);
    expect(ids).toContain("n_seal");
  });
});
