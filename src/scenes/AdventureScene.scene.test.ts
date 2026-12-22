import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AdventureScene } from "./AdventureScene";
import type { TownScene } from "./TownScene";
import type { EncounterDef } from "../core/data/normalizeAdventureEncounters";
import { getDataStore, getSave, peekSave, setSave } from "../core/registryKeys";
import { getE2EState } from "../e2e/e2eGlobal";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import {
  findText,
  tapText,
  tapTown,
  waitForScene,
} from "../test/scene/sceneFlow";

describe("AdventureScene (real Phaser)", { timeout: 60_000 }, () => {
  let boot: TownBoot;
  let town: TownScene;
  const h = () => boot.h;

  beforeAll(async () => {
    seedMathRandom(17);
    boot = await bootToTown({
      save: (s) => ({
        ...s,
        night: 6,
        day: { segment: "morning", spent: [] },
      }),
    });
    town = boot.town;
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()[
          "town-building-town_special_gallows_square"
        ] !== undefined,
      { maxFrames: 1500 },
    );
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("commits mist_hunt, loads its map, shows full HP, and returns to Town", async () => {
    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()["day-activity-commit-mist_hunt"] !==
        undefined,
      { maxFrames: 600 },
    );
    tapTown(h(), town, "day-activity-commit-mist_hunt");
    const adv = await waitForScene<AdventureScene>(h(), "Adventure");
    await h().stepUntil(() => findText(adv, "Morrow Copse") !== null, {
      maxFrames: 600,
    });
    await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
      maxFrames: 120,
    });

    expect(h().game.scene.isActive("Adventure")).toBe(true);
    expect(findText(adv, "Mist hunt")).not.toBeNull();
    expect(findText(adv, "north_thicket")).not.toBeNull();
    expect(findText(adv, /^HP \d+\/\d+$/)).not.toBeNull();
    expect(findText(adv, /^Defeat all groups/)).not.toBeNull();
    expect(findText(adv, /^Skirmisher \d+$/)).toBeNull();
    expect(findText(adv, "Attack")).not.toBeNull();

    const save = peekSave(town.registry)!;
    expect(save.day?.activeRun).toEqual({ activityId: "mist_hunt" });
    expect(save.day?.spent).toEqual(["morning"]);
    expect(save.gold).toBe(0);
    expect(adv.e2eGetUiTapTargets()["adventure-flee"]).toBeDefined();

    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    const after = peekSave(town.registry)!;
    expect(after.day?.activeRun).toBeUndefined();
    expect(after.day?.spent).toEqual(["morning"]);
    expect(after.gold).toBe(0);
  });

  function stageCommittedMistHunt(hpMax = 100): void {
    const current = getSave(town.registry);
    setSave(town.registry, {
      ...current,
      player: { ...current.player, hp: hpMax, hpMax },
      day: {
        segment: "morning",
        spent: ["morning"],
        beforeCommit: { segment: "morning", spent: [] },
        activeRun: { activityId: "mist_hunt" },
        activityCooldownAnchor: { mist_hunt: 6 },
      },
    });
  }

  async function enterMistHunt(): Promise<AdventureScene> {
    tapTown(h(), town, "town-building-town_special_gallows_square");
    await h().stepUntil(
      () =>
        town.e2eGetUiTapTargets()["day-activity-commit-mist_hunt"] !==
        undefined,
      { maxFrames: 600 },
    );
    tapTown(h(), town, "day-activity-commit-mist_hunt");
    return waitForScene<AdventureScene>(h(), "Adventure");
  }

  it("ignores enemy hits while e2eGodMode is on", async () => {
    town.registry.set("e2eGodMode", true);
    stageCommittedMistHunt(500);
    const adv = await enterMistHunt();
    await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
      maxFrames: 600,
    });
    const hpLabel = () => findText(adv, /^HP \d+\/\d+$/)?.text;
    const before = hpLabel();
    h().step(900);
    expect(hpLabel()).toBe(before);
    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    town.registry.set("e2eGodMode", false);
  });

  async function withMistEncounter<T>(
    encounter: EncounterDef,
    run: () => Promise<T>,
  ): Promise<T> {
    const store = getDataStore(town.registry);
    const original = store.adventureEncounters;
    store.adventureEncounters = {
      encounters: original.encounters.map((entry) =>
        entry.id === "enc_mist_grove" ? encounter : entry,
      ),
    };
    try {
      return await run();
    } finally {
      store.adventureEncounters = original;
    }
  }

  async function attackUntil(
    adv: AdventureScene,
    stop: () => boolean,
    maxFrames: number,
  ): Promise<void> {
    let frames = 0;
    while (
      h().game.scene.isActive("Adventure") &&
      !stop() &&
      frames < maxFrames
    ) {
      tapText(h(), adv, "Attack");
      h().step(4);
      frames += 9;
    }
  }

  it("resumes the committed outing card without committing again", async () => {
    stageCommittedMistHunt();
    const adv = await enterMistHunt();
    await h().stepUntil(() => findText(adv, "Morrow Copse") !== null, {
      maxFrames: 600,
    });
    expect(peekSave(town.registry)?.day?.activeRun).toEqual({
      activityId: "mist_hunt",
    });

    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    expect(peekSave(town.registry)?.day?.activeRun).toBeUndefined();
  });

  it("opens the cache, uses the lantern trigger, clears both groups and wins", async () => {
    stageCommittedMistHunt(1000);
    const goldBefore = peekSave(town.registry)!.gold;
    const adv = await enterMistHunt();
    await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
      maxFrames: 600,
    });
    expect(findText(adv, /^Defeat all groups \(0\/2\)$/)).not.toBeNull();
    expect(findText(adv, "Loot: none")).not.toBeNull();

    tapText(h(), adv, "Open grove_cache");
    await h().stepUntil(() => findText(adv, "Open grove_cache") === null, {
      maxFrames: 20,
    });
    expect(findText(adv, /^Loot: /)).not.toBeNull();
    tapText(h(), adv, "Use lanternPostsLit");
    await h().stepUntil(() => findText(adv, "Use lanternPostsLit") === null, {
      maxFrames: 20,
    });

    await attackUntil(
      adv,
      () => findText(adv, /^Defeat all groups \(1\/2\)$/) !== null,
      3000,
    );
    expect(findText(adv, /^Defeat all groups \(1\/2\)$/)).not.toBeNull();

    await h().stepUntil(() => findText(adv, "Grunt Veteran") !== null, {
      maxFrames: 1500,
    });
    expect(findText(adv, /^HP \d+\/\d+$/)).not.toBeNull();
    await attackUntil(adv, () => !h().game.scene.isActive("Adventure"), 3000);
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    const after = peekSave(town.registry)!;
    expect(after.day?.activeRun).toBeUndefined();
    expect(after.day?.spent).toEqual(["morning"]);
    expect(after.gold).toBeGreaterThan(goldBefore);

    // A second end check after the scene returned is a no-op.
    (adv as unknown as { finishIfEnded(): void }).finishIfEnded();
    expect(h().game.scene.isActive("Town")).toBe(true);
  });

  it("wipe returns to Town with spent time and no reward", async () => {
    stageCommittedMistHunt(14);
    const goldBefore = peekSave(town.registry)!.gold;
    const adv = await enterMistHunt();
    await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
      maxFrames: 600,
    });
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 2400,
    });
    const after = peekSave(town.registry)!;
    expect(after.day?.activeRun).toBeUndefined();
    expect(after.day?.spent).toEqual(["morning"]);
    expect(after.gold).toBe(goldBefore);
  });

  it("routes enemy hits to the escort for an escortHp encounter", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "escortHp", escortHp: 5, durationSec: 30 },
        groups: [{ atSec: 0, enemyId: "skirmisher", count: 1 }],
      },
      async () => {
        stageCommittedMistHunt(100);
        const goldBefore = peekSave(town.registry)!.gold;
        const adv = await enterMistHunt();
        await h().stepUntil(
          () => findText(adv, "Protect escort: 5/5 HP") !== null,
          { maxFrames: 600 },
        );
        await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
          maxFrames: 120,
        });
        await h().stepUntil(() => h().game.scene.isActive("Town"), {
          maxFrames: 2400,
        });
        const after = peekSave(town.registry)!;
        expect(after.day?.activeRun).toBeUndefined();
        expect(after.day?.spent).toEqual(["morning"]);
        expect(after.gold).toBe(goldBefore);
      },
    );
  });

  it("wins a timed encounter without ticking the combat stage after it ends", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "surviveSec", durationSec: 1 },
        groups: [],
      },
      async () => {
        stageCommittedMistHunt(100);
        const adv = await enterMistHunt();
        await h().stepUntil(() => findText(adv, "Morrow Copse") !== null, {
          maxFrames: 600,
        });
        await h().stepUntil(() => h().game.scene.isActive("Town"), {
          maxFrames: 600,
        });
        const after = peekSave(town.registry)!;
        expect(after.day?.activeRun).toBeUndefined();
      },
    );
  });

  it("spawns ranged enemies, fires projectiles and hurts the hero", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "clearGroups" },
        groups: [
          { atSec: 0, enemyId: "sentry_archer" },
          { atSec: 0, enemyId: "caster" },
        ],
      },
      async () => {
        stageCommittedMistHunt(1000);
        const adv = await enterMistHunt();
        await h().stepUntil(() => findText(adv, "Sentry Archer") !== null, {
          maxFrames: 600,
        });
        expect(findText(adv, "Caster")).not.toBeNull();
        const stage = (
          adv as unknown as {
            stage: {
              enemyProjectiles: unknown[];
              stick: { setE2eOverride(x: number, y: number): void };
            };
          }
        ).stage;
        stage.stick.setE2eOverride(0, -1);
        h().step(150);
        stage.stick.setE2eOverride(0, 0);
        await h().stepUntil(
          () => {
            const hp = findText(adv, /^HP \d+\/\d+$/);
            return hp !== null && hp.text !== "HP 1000/1000";
          },
          { maxFrames: 900 },
        );
        await h().stepUntil(() => stage.enemyProjectiles.length === 0, {
          maxFrames: 600,
        });

        tapText(h(), adv, "Flee");
        await h().stepUntil(() => h().game.scene.isActive("Town"), {
          maxFrames: 600,
        });
      },
    );
  });

  it("publishes the Adventure scene to the E2E hook", async () => {
    vi.stubEnv("VITE_E2E", "true");
    const current = getSave(town.registry);
    setSave(town.registry, {
      ...current,
      night: 6,
      day: { segment: "morning", spent: [] },
    });
    try {
      const adv = await enterMistHunt();
      expect(getE2EState().scene).toBe("Adventure");
      tapText(h(), adv, "Flee");
      await h().stepUntil(() => h().game.scene.isActive("Town"), {
        maxFrames: 600,
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
