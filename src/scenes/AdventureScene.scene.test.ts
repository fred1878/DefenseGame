import { setTalentAbilities } from "../talents/talentCombatInstall";
import { talentCombatAbilities } from "../talents/talentCombat";
import type { AdventureCombatStage } from "./adventure/adventureCombatStage";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AdventureScene } from "./AdventureScene";
import type { TownScene } from "./TownScene";
import {
  frostArmorMitigateMelee,
  syncFrostArmorFromRun,
} from "../combat/rules/frostArmorRuntime";
import type { EncounterDef } from "../core/data/normalizeAdventureEncounters";
import { getSpellCatalog, setSpellCatalog } from "../content/spells";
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
import { applySaveLoadout } from "../talents/talentRuntime";
import type { TalentBuffBar } from "../ui/hud/talentBuffBar";
import { TALENT_ICON_SHEET } from "../ui/talentPanel/talentIcons";
import {
  adventureBakedGroundKey,
  adventureMapArtKey,
  drawAdventureMap,
} from "./adventure/adventureMapView";
import { playerHasSight } from "./defense/DefenseEnemyTargets";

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
    expect(adv.e2eLivingEnemyHps().length).toBeGreaterThan(0);
    const enemyPos = adv.e2eLivingEnemyPositions();
    expect(enemyPos.length).toBe(adv.e2eLivingEnemyHps().length);
    expect(enemyPos[0]?.hp).toBe(adv.e2eLivingEnemyHps()[0]);
    const start = adv.e2ePlayerPosition();
    adv.e2eSetPlayerPosition(start.x + 12, start.y - 8);
    expect(adv.e2ePlayerPosition()).toEqual({
      x: start.x + 12,
      y: start.y - 8,
    });
    adv.e2eSetPlayerPosition(start.x, start.y);

    expect(h().game.scene.isActive("Adventure")).toBe(true);
    expect(adv.textures.exists(adventureMapArtKey("adv-mist-grove"))).toBe(
      true,
    );
    expect(adv.textures.exists(adventureBakedGroundKey("adv-mist-grove"))).toBe(
      true,
    );
    expect(findText(adv, "Mist hunt")).not.toBeNull();
    expect(findText(adv, "North thicket")).not.toBeNull();
    expect(findText(adv, /^HP \d+\/\d+$/)).not.toBeNull();
    expect(findText(adv, /^Defeat all groups/)).not.toBeNull();
    expect(findText(adv, /^Skirmisher \d+$/)).toBeNull();
    expect(findText(adv, "Attack")).not.toBeNull();

    const save = peekSave(town.registry)!;
    expect(save.day?.activeRun).toMatchObject({ activityId: "mist_hunt" });
    expect(save.day?.spent).toEqual(["morning"]);
    expect(save.gold).toBe(0);
    expect(adv.e2eGetUiTapTargets()["adventure-flee"]).toBeDefined();
    expect(adv.e2eGetUiTapTargets()["spell-slot-0"]).toBeDefined();
    expect(adv.e2eAutoAttackEnabled()).toBe(true);
    adv.e2eSetAutoAttackEnabled(false);
    expect(adv.e2eAutoAttackEnabled()).toBe(false);
    adv.e2eSetAutoAttackEnabled(true);
    expect(adv.e2ePlayerHp()).toBeGreaterThan(0);
    const attackTap = adv.e2eGetUiTapTargets()["adventure-attack"];
    expect(attackTap).toBeDefined();
    expect(attackTap!.x).toBeGreaterThan(420);
    expect(attackTap!.x).toBeLessThan(540);
    expect(attackTap!.y).toBeGreaterThan(1080);
    expect(attackTap!.y).toBeLessThan(1200);

    const modeTap = adv.e2eGetUiTapTargets()["adventure-mode"];
    expect(modeTap).toBeDefined();
    h().tap(modeTap!.x, modeTap!.y);
    expect(
      (adv as unknown as { stage: { player: { mode: string } } }).stage.player
        .mode,
    ).toBe("ranged");

    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    expect(
      town.textures.exists(adventureBakedGroundKey("adv-mist-grove")),
    ).toBe(false);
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
        activeRun: {
          activityId: "mist_hunt",
          randomEventRolled: true,
          randomEventId: "",
          randomEventLeg: 0,
        },
        activityCooldownAnchor: { mist_hunt: 6 },
      },
    });
  }

  type InteractionAccess = {
    boot: {
      map: {
        id: string;
        size: { cols: number; rows: number };
      };
      encounter?: {
        interactionPoints?: Record<string, { x: number; y: number }>;
      };
    };
    stage: {
      player: { sprite: { setPosition: (x: number, y: number) => void } };
    };
    e2eGetUiTapTargets(): Record<string, { x: number; y: number }>;
  };

  /** Stand the hero on an authored interaction spot of the current map. */
  function moveHeroToInteraction(adv: AdventureScene, id: string): void {
    const a = adv as unknown as InteractionAccess;
    const at = a.boot.encounter?.interactionPoints?.[id];
    if (!at) throw new Error(`no interaction point ${id}`);
    const w = a.boot.map.size.cols * 32;
    const hPx = a.boot.map.size.rows * 32;
    a.stage.player.sprite.setPosition(
      24 + (492 - w) / 2 + at.x * w,
      164 + (672 - hPx) / 2 + at.y * hPx,
    );
  }

  function tapInteractionButton(adv: AdventureScene, testId: string): void {
    const t = (adv as unknown as InteractionAccess).e2eGetUiTapTargets()[
      testId
    ];
    if (!t) throw new Error(`no visible ${testId}`);
    h().tap(t.x, t.y);
  }

  async function enterMistHunt(): Promise<AdventureScene> {
    if (town.e2eGetUiTapTargets()["inv-close"] !== undefined) {
      tapTown(h(), town, "inv-close");
      await h().stepUntil(
        () => town.e2eGetUiTapTargets()["inv-close"] === undefined,
        { maxFrames: 120 },
      );
    }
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
    const stage = (adv as unknown as { stage: StageDebug }).stage;
    const enemy = stage.enemies[0]!;
    const hit = { damage: 5, critChancePct: 0, critDamagePct: 0 };
    const hpBefore = stage.player.damageable.hp;
    // Deliver a hit directly so the check does not depend on the map layout.
    stage.landEnemyHit(enemy, hit);
    expect(stage.player.damageable.hp).toBe(hpBefore);
    h().step(900);
    expect(stage.player.damageable.hp).toBe(hpBefore);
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

  function tapAdventure(adv: AdventureScene, id: string): void {
    const target = adv.e2eGetUiTapTargets()[id];
    if (!target) throw new Error(`no Adventure tap target ${id}`);
    h().tap(target.x, target.y);
  }

  it("pauses the run, opens Settings, resumes and abandons with the day restored", async () => {
    stageCommittedMistHunt(1000);
    const adv = await enterMistHunt();
    await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
      maxFrames: 600,
    });
    const stage = (
      adv as unknown as {
        stage: {
          player: { sprite: { x: number; y: number } };
          requestAttack(): void;
        };
        openPause(): void;
        onUseActiveAbility(id: string): void;
      }
    ).stage;
    const x = stage.player.sprite.x;
    const y = stage.player.sprite.y;
    expect(adv.e2eGetUiTapTargets()["adventure-pause"]).toBeDefined();

    tapAdventure(adv, "adventure-pause");
    expect(adv.e2eGetUiTapTargets()["adventure-resume"]).toBeDefined();
    expect(adv.e2eGetUiTapTargets()["adventure-settings"]).toBeDefined();
    // Paused: a direct action call is refused and the fight does not advance.
    stage.requestAttack();
    (
      adv as unknown as {
        onUseActiveAbility(id: string): void;
        openPause(): void;
      }
    ).onUseActiveAbility("warbanner_rally");
    (adv as unknown as { openPause(): void }).openPause();
    h().step(1200);
    expect(stage.player.sprite.x).toBe(x);
    expect(stage.player.sprite.y).toBe(y);

    // Settings opens over a covered pause menu and closes back to it.
    tapAdventure(adv, "adventure-settings");
    expect(adv.e2eGetUiTapTargets()["settings-close-button"]).toBeDefined();
    tapAdventure(adv, "settings-close");
    expect(adv.e2eGetUiTapTargets()["adventure-resume"]).toBeDefined();

    tapAdventure(adv, "adventure-resume");
    expect(adv.e2eGetUiTapTargets()["adventure-resume"]).toBeUndefined();
    h().step(200);

    tapAdventure(adv, "adventure-pause");
    tapAdventure(adv, "adventure-abandon");
    expect(adv.e2eGetUiTapTargets()["adventure-abandon-stay"]).toBeDefined();
    expect(adv.e2eGetUiTapTargets()["adventure-abandon-confirm"]).toBeDefined();
    tapAdventure(adv, "adventure-abandon-stay");
    tapAdventure(adv, "adventure-abandon");
    tapAdventure(adv, "adventure-abandon-confirm");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    const after = peekSave(town.registry)!;
    expect(after.day?.activeRun).toBeUndefined();
    expect(after.day?.segment).toBe("morning");
    expect(after.day?.spent).toEqual([]);
    expect(after.day?.activityCooldownAnchor).toBeUndefined();
  });

  it("keeps playing when Abandon is called with no active outing", async () => {
    stageCommittedMistHunt(1000);
    const adv = await enterMistHunt();
    await h().stepUntil(() => findText(adv, "Morrow Copse") !== null, {
      maxFrames: 600,
    });
    tapAdventure(adv, "adventure-pause");
    const save = getSave(town.registry);
    const day = { ...save.day! };
    delete day.activeRun;
    setSave(town.registry, { ...save, day });
    (adv as unknown as { abandonOuting(): void }).abandonOuting();
    await h().step(200);
    expect(h().game.scene.isActive("Adventure")).toBe(true);
    expect(adv.e2eGetUiTapTargets()["adventure-resume"]).toBeUndefined();
    tapAdventure(adv, "adventure-flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
  });

  it("loads a map with no backdrop art", async () => {
    const store = getDataStore(town.registry);
    const originalMaps = store.adventureMaps;
    store.adventureMaps = {
      maps: originalMaps.maps.map((map) => {
        if (map.id !== "adv-mist-grove") return map;
        const plain = { ...map };
        delete plain.artImage;
        return plain;
      }),
    };
    const current = getSave(town.registry);
    setSave(town.registry, {
      ...current,
      night: 6,
      player: { ...current.player, hp: 1000, hpMax: 1000 },
      day: { segment: "morning", spent: [] },
    });
    town.textures.remove(adventureMapArtKey("adv-mist-grove"));
    try {
      const adv = await enterMistHunt();
      await h().stepUntil(() => findText(adv, "Morrow Copse") !== null, {
        maxFrames: 600,
      });
      expect(adv.textures.exists(adventureMapArtKey("adv-mist-grove"))).toBe(
        false,
      );
      tapAdventure(adv, "adventure-flee");
      await h().stepUntil(() => h().game.scene.isActive("Town"), {
        maxFrames: 600,
      });
    } finally {
      store.adventureMaps = originalMaps;
    }
  });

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
    expect(peekSave(town.registry)?.day?.activeRun).toMatchObject({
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
    expect(findText(adv, /^Defeat all groups \(0\/2\)/)).not.toBeNull();
    expect(findText(adv, "Loot: none")).not.toBeNull();

    moveHeroToInteraction(adv, "grove_cache");
    h().step(2);
    tapInteractionButton(adv, "adventure-use-interactable-grove_cache");
    h().step(2);
    expect(findText(adv, /^Loot: /)).not.toBeNull();
    moveHeroToInteraction(adv, "lanternPostsLit");
    h().step(2);
    tapInteractionButton(adv, "adventure-use-trigger-lanternPostsLit");
    h().step(2);

    await attackUntil(
      adv,
      () => findText(adv, /^Defeat all groups \(1\/2\)/) !== null,
      3000,
    );
    expect(findText(adv, /^Defeat all groups \(1\/2\)/)).not.toBeNull();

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

  it("applies a shrine buff when the outing ends and not when it is abandoned", async () => {
    stageCommittedMistHunt(1000);
    const staged = getSave(town.registry);
    setSave(town.registry, {
      ...staged,
      day: {
        ...staged.day!,
        activeRun: {
          activityId: "mist_hunt",
          randomEventRolled: true,
          randomEventId: "shrine_choice",
          randomEventLeg: 0,
        },
      },
    });
    const adv = await enterMistHunt();
    await h().stepUntil(() => findText(adv, "Event: shrine choice") !== null, {
      maxFrames: 600,
    });
    expect(peekSave(town.registry)?.nightBuffs ?? []).toEqual([]);
    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    expect(peekSave(town.registry)?.nightBuffs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ buffId: "wall_repair_boost" }),
      ]),
    );

    stageCommittedMistHunt(1000);
    const again = getSave(town.registry);
    setSave(town.registry, {
      ...again,
      nightBuffs: [],
      day: {
        ...again.day!,
        activeRun: {
          activityId: "mist_hunt",
          randomEventRolled: true,
          randomEventId: "shrine_choice",
          randomEventLeg: 0,
        },
      },
    });
    const abandoned = await enterMistHunt();
    await h().stepUntil(
      () => findText(abandoned, "Event: shrine choice") !== null,
      {
        maxFrames: 600,
      },
    );
    tapAdventure(abandoned, "adventure-pause");
    tapAdventure(abandoned, "adventure-abandon");
    tapAdventure(abandoned, "adventure-abandon-confirm");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    expect(peekSave(town.registry)?.nightBuffs ?? []).toEqual([]);
  });

  it("wipe returns to Town with spent time and no reward", async () => {
    stageCommittedMistHunt(14);
    const goldBefore = peekSave(town.registry)!.gold;
    const adv = await enterMistHunt();
    adv.e2eSetAutoAttackEnabled(false);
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
        adv.e2eSetAutoAttackEnabled(false);
        await h().stepUntil(
          () => findText(adv, /^Protect escort: 5\/5 HP/) !== null,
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
        // Walk toward the archers until one lands a hit: on a half-scale map
        // the hero moves at half speed and the enemies shoot from half the
        // range, so a fixed walk time would stop short of their reach.
        // Props block the hero now, so start right of the rocks that sit
        // straight above the spawn, leaving a clear path north.
        const walker = stage as unknown as {
          player: {
            sprite: {
              body: { reset: (x: number, y: number) => void; y: number };
            };
          };
        };
        const archerSprite = (
          stage as unknown as {
            enemies: Array<{ sprite: { x: number; y: number } }>;
          }
        ).enemies[0]!.sprite;
        walker.player.sprite.body.reset(
          archerSprite.x + 20,
          archerSprite.y + 120,
        );
        const hurt = () => {
          const hp = findText(adv, /^HP \d+\/\d+$/);
          return hp !== null && hp.text !== "HP 1000/1000";
        };
        adv.e2eSetAutoAttackEnabled(false);
        stage.stick.setE2eOverride(0, 0);
        await h().stepUntil(hurt, { maxFrames: 1800 });
        stage.stick.setE2eOverride(0, 0);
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

  type StagePriv = {
    enemies: Array<{
      sprite: {
        x: number;
        y: number;
        setPosition(x: number, y: number): void;
        body: {
          reset(x: number, y: number): void;
          velocity: { x: number; y: number };
        } | null;
      };
      damageable: { hp: number; maxHp: number };
      combat: {
        phase: "idle" | "windup" | "active" | "recovery";
        phaseMs: number;
      };
    }>;
    player: {
      sprite: { x: number; y: number; setPosition(x: number, y: number): void };
      damageable: { hp: number; maxHp: number };
    };
    spellDirector: {
      onSpellCastRequest(spellId: string, x?: number, y?: number): void;
    };
  };
  type HudPriv = {
    consumables: { use(kind: "heal" | "bomb"): void };
  };
  type HudControls = HudPriv & {
    consumables: {
      resetCooldowns(): void;
      host: {
        enemyTargets(): unknown[];
        focusEnemyId(): string | null;
        enemySpellStatus(): unknown;
        registerWorldDraw(go: unknown): void;
        registerUiDraw(go: unknown): void;
        flashNova(x: number, y: number, r: number, def: unknown): void;
      };
    };
  };
  type StageDebug = StagePriv & {
    fieldBounds: { minX: number; maxX: number; minY: number; maxY: number };
    registry: unknown;
    findEnemy(id: string): unknown;
    findEnemyInstance(id: string): unknown;
    onWeaponHit(enemyId: string, damage: number): void;
    onPlayerProjectileDebuffs(debuffs: unknown[]): void;
    gearEnemyLookup(id: string): unknown;
    nextPlayerProjectileId(): string;
    flashNova(x: number, y: number, r: number, def?: unknown): void;
    delayedCall(ms: number, fn: () => void): void;
    resolveStrikeMode(auto: boolean): "melee" | "ranged";
    onFrostArmorShatter(): void;
    requestAttack(): void;
    updateEnemies(delta: number): void;
    landEnemyHit(enemy: unknown, hit: unknown, allyId?: string | null): void;
    flushDeaths(): void;
    pendingDeaths: unknown[];
    hooks: { canAct: () => boolean };
    enemySpellStatus: {
      isStunned(id: string): boolean;
      isSlowed(id: string): boolean;
      applyStun(id: string, ms: number): void;
      applySlow(
        enemyId: string,
        slowPct: number,
        durationMs: number,
        opts?: { raw?: boolean },
      ): void;
    };
    navGrid: Parameters<typeof playerHasSight>[0];
    targeting: { canSeeEnemy(enemy: unknown): boolean };
    spellBar: unknown;
    pendingGroundCast: string | null;
    spellCaster: { isChanneling(): boolean };
    totems: unknown[];
    iceWallExpires: unknown[];
    lightningShieldCharges: number;
    lightningShieldStunMs: number;
    lightningShieldShockDamage: number;
    lightningShieldEndsAt: number;
    frostArmorChargesLeft: number;
    player: StagePriv["player"] & {
      setAttackMode(mode: "melee" | "ranged" | "auto"): void;
      canAttack(): boolean;
      faceToward(x: number, y: number): void;
    };
    stick: { setE2eOverride(x: number, y: number): void };
    enemies: Array<
      StagePriv["enemies"][number] & {
        id: string;
        damageable: { hp: number; maxHp: number; alive: boolean };
      }
    >;
  };

  it("casts a spell from the shared spell bar and hurts an enemy", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "clearGroups" },
        groups: [{ atSec: 0, enemyId: "skirmisher" }],
      },
      async () => {
        stageCommittedMistHunt(1000);
        const before = peekSave(town.registry)!;
        setSave(town.registry, {
          ...before,
          spellBar: {
            slots: ["fire_bolt", "", "", "", "", "", "", ""],
            autoCastSpellIds: [],
          },
        });
        try {
          const adv = await enterMistHunt();
          adv.e2eSetAutoAttackEnabled(false);
          await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
            maxFrames: 600,
          });
          const stage = (adv as unknown as { stage: StagePriv }).stage;
          const enemy = stage.enemies[0]!;
          enemy.sprite.setPosition(
            stage.player.sprite.x,
            stage.player.sprite.y - 60,
          );
          enemy.sprite.body?.reset(enemy.sprite.x, enemy.sprite.y);
          const hpBefore = enemy.damageable.hp;
          stage.spellDirector.onSpellCastRequest("fire_bolt", 0, 0);
          await h().stepUntil(
            () =>
              stage.enemies.length === 0 ||
              stage.enemies[0]!.damageable.hp < hpBefore,
            { maxFrames: 300 },
          );
          expect(
            stage.enemies.length === 0 ||
              stage.enemies[0]!.damageable.hp < hpBefore,
          ).toBe(true);
          tapText(h(), adv, "Flee");
          await h().stepUntil(() => h().game.scene.isActive("Town"), {
            maxFrames: 600,
          });
        } finally {
          setSave(town.registry, before);
        }
      },
    );
  });

  it("shows the active Frost Armor buff in the Adventure buff bar", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "clearGroups" },
        groups: [{ atSec: 0, enemyId: "skirmisher" }],
      },
      async () => {
        stageCommittedMistHunt(1000);
        const adv = await enterMistHunt();
        adv.e2eSetAutoAttackEnabled(false);
        await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
          maxFrames: 600,
        });
        // The launch gate loaded the Town icon batch before Adventure began.
        expect(adv.textures.exists("spell_icon_frost_armor")).toBe(true);
        expect(adv.textures.exists(TALENT_ICON_SHEET.key)).toBe(true);

        const priv = adv as unknown as {
          stage: StagePriv;
          combatHud: { talentBuffBar: TalentBuffBar };
        };
        type BuffRoot = {
          type?: string;
          visible?: boolean;
          text?: string;
          texture?: { key?: string };
        };
        const roots = () =>
          priv.combatHud.talentBuffBar.roots as unknown as BuffRoot[];
        const visibleRoots = () => roots().filter((go) => go.visible !== false);
        expect(
          visibleRoots().some(
            (go) =>
              go.type === "Image" &&
              go.texture?.key?.includes("frost_armor") === true,
          ),
        ).toBe(false);

        priv.stage.spellDirector.onSpellCastRequest("frost_armor", 0, 0);
        await h().stepUntil(
          () =>
            visibleRoots().some(
              (go) =>
                go.type === "Image" &&
                go.texture?.key?.includes("frost_armor") === true,
            ),
          { maxFrames: 60 },
        );
        expect(
          visibleRoots().some(
            (go) =>
              go.type === "Image" &&
              go.texture?.key?.includes("frost_armor") === true,
          ),
        ).toBe(true);
        expect(
          visibleRoots().some(
            (go) => go.type === "Text" && /^\d+$/.test(go.text ?? ""),
          ),
        ).toBe(true);

        tapText(h(), adv, "Flee");
        await h().stepUntil(() => h().game.scene.isActive("Town"), {
          maxFrames: 600,
        });
      },
    );
  });

  it("hides an enemy behind a neutral map rock from targeting and spells", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "clearGroups" },
        groups: [{ atSec: 0, enemyId: "skirmisher" }],
      },
      async () => {
        stageCommittedMistHunt(1000);
        const before = peekSave(town.registry)!;
        setSave(town.registry, {
          ...before,
          spellBar: {
            slots: ["fire_bolt", "", "", "", "", "", "", ""],
            autoCastSpellIds: [],
          },
        });
        const store = getDataStore(town.registry);
        const originalMaps = store.adventureMaps;
        // Legacy stage: x=24, y=164, 492 x 672. The fixture rock is centred
        // at (171.6, 553.76) and there are no other obstacles.
        store.adventureMaps = {
          maps: originalMaps.maps.map((map) =>
            map.id === "adv-mist-grove"
              ? {
                  id: "adv-mist-grove",
                  locationLabel: map.locationLabel,
                  spawnZones: ["north_thicket"],
                  zonePositions: { north_thicket: { x: 0.5, y: 0.12 } },
                  playerStart: { x: 0.16, y: 0.86 },
                  props: [{ x: 0.3, y: 0.58, w: 0.1, h: 0.07 }],
                }
              : map,
          ),
        };
        try {
          const adv = await enterMistHunt();
          await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
            maxFrames: 600,
          });
          const stage = (adv as unknown as { stage: StageDebug }).stage;
          const enemy = stage.enemies[0]!;
          const grid = stage.navGrid;
          const pin = (x: number, y: number) => {
            enemy.sprite.setPosition(x, y);
            enemy.sprite.body?.reset(x, y);
          };
          // Hero left of the fixture rock, enemy right of it: the rock hides the enemy.
          stage.player.sprite.setPosition(100, 554);
          pin(250, 554);
          h().step(1);
          stage.player.sprite.setPosition(100, 554);
          stage.player.faceToward(250, 554);
          expect(playerHasSight(grid, 100, 554, 250, 554)).toBe(false);
          expect(stage.targeting.canSeeEnemy(enemy)).toBe(false);
          const hp0 = enemy.damageable.hp;
          stage.spellDirector.onSpellCastRequest("fire_bolt", 0, 0);
          for (let i = 0; i < 120; i++) {
            pin(250, 554);
            stage.player.sprite.setPosition(100, 554);
            h().step(1);
          }
          expect(enemy.damageable.hp).toBe(hp0);
          // Enemy in the open above the rock: visible and hit by the bolt.
          pin(250, 380);
          stage.player.sprite.setPosition(100, 554);
          h().step(1);
          stage.player.sprite.setPosition(100, 554);
          stage.player.faceToward(250, 380);
          expect(playerHasSight(grid, 100, 554, 250, 380)).toBe(true);
          expect(stage.targeting.canSeeEnemy(enemy)).toBe(true);
          stage.spellDirector.onSpellCastRequest("fire_bolt", 0, 0);
          for (let i = 0; i < 150 && enemy.damageable.hp === hp0; i++) {
            pin(250, 380);
            stage.player.sprite.setPosition(100, 554);
            h().step(1);
          }
          expect(enemy.damageable.hp).toBeLessThan(hp0);
          tapText(h(), adv, "Flee");
          await h().stepUntil(() => h().game.scene.isActive("Town"), {
            maxFrames: 600,
          });
        } finally {
          store.adventureMaps = originalMaps;
          setSave(town.registry, before);
        }
      },
    );
  });

  it("spends shared consumable charges and keeps the spend after Flee", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "clearGroups" },
        groups: [{ atSec: 0, enemyId: "skirmisher" }],
      },
      async () => {
        stageCommittedMistHunt(1000);
        const before = peekSave(town.registry)!;
        setSave(town.registry, {
          ...before,
          consumables: { healing_potion: 2, thunder_bomb: 1 },
        });
        try {
          const adv = await enterMistHunt();
          await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
            maxFrames: 600,
          });
          const priv = adv as unknown as {
            stage: StageDebug;
            combatHud: HudControls;
            consumables: HudControls["consumables"];
          };
          const tapTarget = (id: string): void => {
            const target = adv.e2eGetUiTapTargets()[id];
            expect(target, id).toBeDefined();
            h().tap(target!.x, target!.y);
          };
          // At full HP the potion button shows its toast and spends nothing.
          tapTarget("adventure-potion");
          expect(peekSave(town.registry)?.consumables.healing_potion).toBe(2);
          priv.consumables.resetCooldowns();
          priv.stage.player.damageable.hp = 400;
          tapTarget("adventure-potion");
          expect(priv.stage.player.damageable.hp).toBeGreaterThan(400);
          expect(peekSave(town.registry)?.consumables.healing_potion).toBe(1);

          const enemy = priv.stage.enemies[0]!;
          enemy.damageable.maxHp = 500;
          enemy.damageable.hp = 500;
          enemy.sprite.setPosition(
            priv.stage.player.sprite.x,
            priv.stage.player.sprite.y - 60,
          );
          enemy.sprite.body?.reset(enemy.sprite.x, enemy.sprite.y);
          tapTarget("adventure-bomb");
          await h().stepUntil(
            () => priv.stage.enemySpellStatus.isStunned(enemy.id),
            { maxFrames: 60 },
          );
          expect(priv.stage.enemySpellStatus.isStunned(enemy.id)).toBe(true);
          h().step(40);
          // Auto-attack toggle: off then back on through the HUD button.
          tapTarget("adventure-auto-attack");
          expect(adv.e2eAutoAttackEnabled()).toBe(false);
          tapTarget("adventure-auto-attack");
          expect(adv.e2eAutoAttackEnabled()).toBe(true);
          expect(
            peekSave(town.registry)?.consumables.thunder_bomb,
          ).toBeUndefined();
          expect(enemy.damageable.hp).toBeLessThan(500);

          tapText(h(), adv, "Flee");
          await h().stepUntil(() => h().game.scene.isActive("Town"), {
            maxFrames: 600,
          });
          expect(peekSave(town.registry)?.consumables.healing_potion).toBe(1);
          expect(
            peekSave(town.registry)?.consumables.thunder_bomb,
          ).toBeUndefined();
        } finally {
          setSave(town.registry, before);
        }
      },
    );
  });

  it("shows and uses a gear active ability in an adventure", async () => {
    const original = peekSave(town.registry)!;
    const withRelic = {
      ...original,
      permanents: [...new Set([...(original.permanents ?? []), "relic_slot"])],
      gear: {
        items: [
          {
            uid: 1,
            baseId: "war_relic",
            rarity: "legendary" as const,
            itemLevel: 14,
            uniqueId: "warbanner",
            affixes: [],
          },
        ],
        equipped: { relic: 1 },
        nextUid: 2,
      },
    };
    setSave(town.registry, withRelic);
    applySaveLoadout(withRelic);
    try {
      await withMistEncounter(
        {
          id: "enc_mist_grove",
          adventureMapId: "adv-mist-grove",
          objective: { kind: "clearGroups" },
          groups: [{ atSec: 0, enemyId: "skirmisher" }],
        },
        async () => {
          stageCommittedMistHunt(1000);
          const adv = await enterMistHunt();
          await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
            maxFrames: 600,
          });
          expect(
            adv.e2eGetUiTapTargets()["adventure-active-ability"],
          ).toBeDefined();
          const stage = (adv as unknown as { stage: StagePriv }).stage;
          stage.player.damageable.hp = 400;
          tapText(h(), adv, "Rally");
          expect(stage.player.damageable.hp).toBeGreaterThan(400);
          const guard = adv as unknown as {
            encounter: { status: string };
            onUseActiveAbility(id: string): void;
          };
          const status = guard.encounter.status;
          guard.encounter.status = "lost";
          guard.onUseActiveAbility("rally");
          guard.encounter.status = status;
          tapText(h(), adv, "Flee");
          await h().stepUntil(() => h().game.scene.isActive("Town"), {
            maxFrames: 600,
          });
        },
      );
    } finally {
      setSave(town.registry, original);
      applySaveLoadout(original);
    }
  });

  it("hosts shared Defense spell, status and destroy adapters", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "clearGroups" },
        groups: [{ atSec: 0, enemyId: "skirmisher" }],
      },
      async () => {
        stageCommittedMistHunt(1000);
        const adv = await enterMistHunt();
        adv.e2eSetAutoAttackEnabled(false);
        await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
          maxFrames: 600,
        });
        const priv = adv as unknown as {
          stage: StageDebug;
          combatHud: HudControls;
          consumables: HudControls["consumables"];
        };
        const stage = priv.stage;
        const enemy = stage.enemies[0]!;
        enemy.damageable.maxHp = 100_000;
        enemy.damageable.hp = 100_000;
        enemy.sprite.setPosition(
          stage.player.sprite.x,
          stage.player.sprite.y - 60,
        );
        enemy.sprite.body?.reset(enemy.sprite.x, enemy.sprite.y);
        const bar = stage.spellBar as unknown as {
          onCastRequest(id: string, slot: number): void;
          onAutoCastToggle(slot: number): void;
          onGroundCastArm(id: string, pointer: unknown): void;
          onGroundCastCancel(): void;
        };

        const bounds = stage.fieldBounds;
        expect(bounds.maxX).toBeGreaterThan(bounds.minX);
        expect(stage.registry).toBe(adv.registry);
        expect(stage.findEnemy("missing")).toBeUndefined();
        expect(stage.findEnemy(enemy.id)).toBeDefined();
        expect(stage.findEnemyInstance("missing")).toBeUndefined();
        expect(stage.findEnemyInstance(enemy.id)).toBeDefined();
        expect(stage.gearEnemyLookup("missing")).toBeUndefined();
        expect(stage.gearEnemyLookup(enemy.id)).toBeDefined();
        stage.onWeaponHit(enemy.id, 1);
        stage.onPlayerProjectileDebuffs([]);
        stage.nextPlayerProjectileId();
        stage.flashNova(enemy.sprite.x, enemy.sprite.y, 10, {
          blastTextureKey: "missing",
        });
        stage.delayedCall(1, () => {});
        h().step(2);
        expect(["melee", "ranged"]).toContain(stage.resolveStrikeMode(false));
        expect(["melee", "ranged"]).toContain(stage.resolveStrikeMode(true));

        const host = priv.consumables.host;
        expect(host.enemyTargets().length).toBeGreaterThan(0);
        expect(host.focusEnemyId()).not.toBeUndefined();
        expect(host.enemySpellStatus()).toBeDefined();
        const drawable = adv.add.rectangle(0, 0, 1, 1);
        host.registerWorldDraw(drawable);
        host.registerUiDraw(drawable);
        host.flashNova(enemy.sprite.x, enemy.sprite.y, 10, {
          blastTextureKey: "missing",
        });
        drawable.destroy();

        bar.onGroundCastArm("flamestrike", {});
        expect(stage.pendingGroundCast).toBe("flamestrike");
        bar.onGroundCastCancel();
        expect(stage.pendingGroundCast).toBeNull();
        bar.onAutoCastToggle(99);
        bar.onCastRequest("fire_bolt", 0);
        h().step(30);

        const hooks = stage.hooks;
        const originalCanAct = hooks.canAct;
        hooks.canAct = () => false;
        stage.requestAttack();
        bar.onCastRequest("fire_bolt", 0);
        bar.onGroundCastArm("flamestrike", {});
        hooks.canAct = originalCanAct;
        expect(stage.pendingGroundCast).toBeNull();

        stage.player.damageable.hp = 400;
        stage.spellDirector.onSpellCastRequest("heal", 0, 0);
        h().step(2);
        expect(stage.spellCaster.isChanneling()).toBe(true);
        stage.requestAttack();
        stage.stick.setE2eOverride(0, -1);
        h().step(2);
        stage.stick.setE2eOverride(0, 0);
        expect(stage.spellCaster.isChanneling()).toBe(false);

        stage.enemySpellStatus.applySlow(enemy.id, 0.45, 800, { raw: true });
        expect(stage.enemySpellStatus.isSlowed(enemy.id)).toBe(true);
        h().step(30);
        expect(stage.enemySpellStatus.isSlowed(enemy.id)).toBe(true);

        enemy.damageable.alive = false;
        stage.updateEnemies(16);
        stage.requestAttack();
        enemy.damageable.alive = true;
        await h().stepUntil(() => stage.player.canAttack(), {
          maxFrames: 300,
        });

        stage.player.setAttackMode("auto");
        stage.requestAttack();
        await h().stepUntil(() => stage.player.canAttack(), {
          maxFrames: 300,
        });
        stage.player.setAttackMode("ranged");
        stage.requestAttack();
        await h().stepUntil(() => stage.player.canAttack(), {
          maxFrames: 300,
        });
        stage.player.setAttackMode("melee");

        stage.spellDirector.onSpellCastRequest("lightning_shield", 0, 0);
        expect(stage.lightningShieldCharges).toBeGreaterThan(0);
        const hit = { damage: 5, critChancePct: 0, critDamagePct: 0 };
        stage.landEnemyHit(enemy, hit);
        stage.lightningShieldStunMs = 0;
        stage.lightningShieldShockDamage = 0;
        stage.lightningShieldCharges = 1;
        stage.lightningShieldEndsAt = adv.time.now + 8000;
        stage.landEnemyHit(enemy, hit);

        stage.spellDirector.onSpellCastRequest("frost_armor", 0, 0);
        h().step(30);
        expect(stage.frostArmorChargesLeft).toBe(3);
        syncFrostArmorFromRun({
          endsAt: adv.time.now - 1,
          chargesLeft: 1,
          absorbPerCharge: 10,
        });
        h().step(2);
        expect(stage.frostArmorChargesLeft).toBe(0);
        syncFrostArmorFromRun({
          endsAt: adv.time.now - 1,
          chargesLeft: 0,
          absorbPerCharge: 10,
        });
        h().step(2);
        syncFrostArmorFromRun({
          endsAt: adv.time.now + 10_000,
          chargesLeft: 3,
          absorbPerCharge: 100,
        });
        h().step(2);
        frostArmorMitigateMelee(100);
        frostArmorMitigateMelee(100);
        frostArmorMitigateMelee(100);
        h().step(2);
        const catalog = getSpellCatalog();
        setSpellCatalog(catalog.filter((s) => s.id !== "frost_armor"));
        try {
          stage.onFrostArmorShatter();
        } finally {
          setSpellCatalog(catalog);
        }

        stage.spellDirector.onSpellCastRequest("blink", 0, 0);
        stage.spellDirector.onSpellCastRequest("water_totem", 0, 0);
        stage.spellDirector.onSpellCastRequest("ice_wall", 0, 0);
        h().step(2);
        expect(stage.totems.length).toBeGreaterThan(0);
        expect(stage.iceWallExpires.length).toBeGreaterThan(0);

        stage.pendingDeaths.push({ id: "ghost" });
        stage.flushDeaths();

        tapText(h(), adv, "Flee");
        await h().stepUntil(() => h().game.scene.isActive("Town"), {
          maxFrames: 600,
        });
      },
    );
  });

  it("spawns contract allies that fight beside the hero", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "clearGroups" },
        groups: [{ atSec: 0, enemyId: "skirmisher" }],
      },
      async () => {
        stageCommittedMistHunt(1000);
        const before = peekSave(town.registry)!;
        setSave(town.registry, {
          ...before,
          allies: [{ allyId: "militia-captain", nightsLeft: 2 }],
        });
        try {
          const adv = await enterMistHunt();
          adv.e2eSetAutoAttackEnabled(false);
          await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
            maxFrames: 600,
          });
          const stage = (
            adv as unknown as {
              stage: StageDebug & {
                pickEnemyTarget(enemy: unknown): { allyId: string | null };
                allyBodies(): unknown[];
                enemyTargetCommit: Map<unknown, string | null>;
                allyNameplates: {
                  plates: Map<
                    string,
                    {
                      lastHpLabel: string;
                      lastDisplayName: string;
                    }
                  >;
                };
                contractAllies: {
                  aliveCount(): number;
                  livingAllies(): Array<{
                    id: string;
                    spec: { bodyRadiusWu: number };
                    sprite: {
                      x: number;
                      y: number;
                      setPosition(x: number, y: number): void;
                    };
                    damageable: {
                      hp: number;
                      maxHp: number;
                      alive: boolean;
                    };
                  }>;
                };
              };
            }
          ).stage;
          expect(stage.contractAllies.aliveCount()).toBe(1);
          const ally = stage.contractAllies.livingAllies()[0]!;
          expect(adv.e2eLivingAllyHps()).toEqual([
            Math.floor(ally.damageable.hp),
          ]);
          expect(adv.e2eLivingAllyNames()).toEqual(["Captain Thess"]);
          expect(adv.e2eContractAllyPositions()).toEqual([
            expect.objectContaining({
              allyId: "militia-captain",
              role: "tank",
            }),
          ]);
          expect(adv.e2eAllySquadOrder()).toBe("follow");
          expect(stage.allyBodies()).toHaveLength(1);
          h().step(2);
          tapAdventure(adv, "adventure-squad-order");
          h().step(2);
          expect(adv.e2eAllySquadOrder()).toBe("hold");
          const plate = stage.allyNameplates.plates.get(ally.id);
          expect(plate).toBeDefined();
          expect(plate!.lastDisplayName).toBe("Captain Thess");
          expect(plate!.lastHpLabel).toBe(
            `${ally.damageable.hp}/${ally.damageable.maxHp}`,
          );
          const enemy = stage.enemies[0]!;
          enemy.sprite.setPosition(
            stage.player.sprite.x + 4,
            stage.player.sprite.y,
          );
          const playerTarget = stage.pickEnemyTarget(enemy);
          expect(playerTarget.allyId).toBeNull();
          // Heading for the hero with the ally as a peer still moves the enemy.
          enemy.sprite.setPosition(
            stage.player.sprite.x - 100,
            stage.player.sprite.y,
          );
          stage.updateEnemies(16);
          const velocity = enemy.sprite.body?.velocity;
          expect(
            Math.hypot(velocity?.x ?? 0, velocity?.y ?? 0),
          ).toBeGreaterThan(0);
          // Stand on the ally, well away from the hero beside it.
          enemy.sprite.setPosition(ally.sprite.x, ally.sprite.y + 6);
          enemy.sprite.body?.reset(enemy.sprite.x, enemy.sprite.y);
          expect(stage.pickEnemyTarget(enemy).allyId).toBe(ally.id);
          const allyHp = ally.damageable.hp;
          const enemyHp = enemy.damageable.hp;
          await h().stepUntil(() => enemy.damageable.hp < enemyHp, {
            maxFrames: 1200,
          });
          expect(enemy.damageable.hp).toBeLessThan(enemyHp);
          const hpLabelBefore = plate!.lastHpLabel;
          stage.landEnemyHit(
            enemy,
            { damage: 10, critChancePct: 0, critDamagePct: 0 },
            ally.id,
          );
          expect(ally.damageable.hp).toBeLessThan(allyHp);
          h().step(2);
          expect(plate!.lastHpLabel).not.toBe(hpLabelBefore);

          // Sticky target: a swing locks onto the hero even when the ally is closer.
          stage.enemyTargetCommit.delete(enemy);
          enemy.sprite.setPosition(
            stage.player.sprite.x,
            stage.player.sprite.y,
          );
          enemy.combat.phase = "windup";
          enemy.combat.phaseMs = 0;
          stage.updateEnemies(0);
          expect(stage.enemyTargetCommit.get(enemy)).toBeNull();
          ally.sprite.setPosition(enemy.sprite.x, enemy.sprite.y - 1);
          expect(stage.pickEnemyTarget(enemy).allyId).toBeNull();
          // Once the swing is idle the lock drops and the nearer ally wins.
          enemy.combat.phase = "idle";
          expect(stage.pickEnemyTarget(enemy).allyId).toBe(ally.id);

          // A swing on an ally stays on it when the hero steps closer; if the
          // ally dies mid-swing the enemy falls back to the hero.
          const heroX = stage.player.sprite.x;
          const heroY = stage.player.sprite.y;
          enemy.sprite.setPosition(ally.sprite.x, ally.sprite.y);
          enemy.combat.phase = "windup";
          enemy.combat.phaseMs = 0;
          stage.updateEnemies(0);
          expect(stage.enemyTargetCommit.get(enemy)).toBe(ally.id);
          stage.player.sprite.setPosition(enemy.sprite.x, enemy.sprite.y - 1);
          expect(stage.pickEnemyTarget(enemy).allyId).toBe(ally.id);
          ally.damageable.alive = false;
          expect(stage.pickEnemyTarget(enemy).allyId).toBeNull();
          expect(stage.enemyTargetCommit.has(enemy)).toBe(false);
          ally.damageable.alive = true;
          stage.player.sprite.setPosition(heroX, heroY);

          tapText(h(), adv, "Flee");
          await h().stepUntil(() => h().game.scene.isActive("Town"), {
            maxFrames: 600,
          });
          expect(stage.allyNameplates.plates.size).toBe(0);
        } finally {
          setSave(town.registry, before);
        }
      },
    );
  });

  it("lets a contracted trapper snare and slow adventure prey", async () => {
    await withMistEncounter(
      {
        id: "enc_mist_grove",
        adventureMapId: "adv-mist-grove",
        objective: { kind: "clearGroups" },
        groups: [{ atSec: 0, enemyId: "skirmisher" }],
      },
      async () => {
        stageCommittedMistHunt(1000);
        const before = peekSave(town.registry)!;
        setSave(town.registry, {
          ...before,
          allies: [{ allyId: "snare-setter", nightsLeft: 2 }],
        });
        try {
          const adv = await enterMistHunt();
          adv.e2eSetAutoAttackEnabled(false);
          await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
            maxFrames: 600,
          });
          const stage = (
            adv as unknown as {
              stage: StageDebug & {
                contractAllies: {
                  livingAllies(): Array<{
                    sprite: { x: number; y: number };
                  }>;
                };
              };
            }
          ).stage;
          expect(adv.e2eLivingAllyNames()).toEqual(["Nell Wire"]);
          const trapper = stage.contractAllies.livingAllies()[0]!;
          const prey = stage.enemies[0]!;
          prey.sprite.setPosition(trapper.sprite.x + 12, trapper.sprite.y);
          prey.sprite.body?.reset(prey.sprite.x, prey.sprite.y);
          await h().stepUntil(() => stage.enemySpellStatus.isSlowed(prey.id), {
            maxFrames: 180,
          });
          expect(stage.enemySpellStatus.isSlowed(prey.id)).toBe(true);
          tapText(h(), adv, "Flee");
          await h().stepUntil(() => h().game.scene.isActive("Town"), {
            maxFrames: 600,
          });
        } finally {
          setSave(town.registry, before);
        }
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
      const bootData = (
        adv as unknown as {
          boot: Parameters<typeof drawAdventureMap>[1];
        }
      ).boot;
      adv.textures.remove(adventureMapArtKey(bootData.map.id));
      drawAdventureMap(adv, bootData);
      drawAdventureMap(adv, {
        ...bootData,
        map: { ...bootData.map, spawnZones: [] },
      });
      tapText(h(), adv, "Flee");
      await h().stepUntil(() => h().game.scene.isActive("Town"), {
        maxFrames: 600,
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("transitions across linked maps when stepping into an exit and preserves player HP", async () => {
    const store = getDataStore(town.registry);
    const gate = store.adventureMaps.maps.find(
      (m) => m.id === "adv-hamlet-gate",
    )!;
    const forum = store.adventureMaps.maps.find(
      (m) => m.id === "adv-lost-hamlet",
    )!;
    const enc = store.adventureEncounters.encounters[0]!;
    const act = {
      id: "mist_hunt",
      label: "Mist hunt",
      kind: "adventure" as const,
      durationSegments: 1,
      adventureMapId: gate.id,
      encounterId: enc.id,
    };

    // Start on Cinderford Gate with an extra bogus exit to cover missing-target branch
    const gateWithMissing = {
      ...gate,
      exits: [
        ...(gate.exits ?? []),
        { x: 0.1, y: 0.1, w: 0.1, h: 0.1, toMap: "nonexistent-map" },
      ],
    };
    town.scene.start("Adventure", {
      ok: true,
      activityId: act.id,
      activity: act,
      map: gateWithMissing,
      encounter: enc,
      playerHp: 654,
      route: null,
    });
    const adv = await waitForScene<AdventureScene>(h(), "Adventure");
    await h().stepUntil(() => findText(adv, "Cinderford Gate") !== null, {
      maxFrames: 400,
    });

    // Step onto nonexistent exit first (should stay on adv-hamlet-gate)
    const stageAny = adv as unknown as {
      stage: {
        player: { sprite: { setPosition: (x: number, y: number) => void } };
        playerHp: number;
      };
      boot: {
        map: {
          id: string;
          size: { cols: number; rows: number };
          exits: Array<{ x: number; y: number }>;
        };
      };
    };
    const w = gate.size!.cols * 32;
    const hPx = gate.size!.rows * 32;
    const wx = 24 + (492 - w) / 2;
    const wy = 164 + (672 - hPx) / 2;
    stageAny.stage.player.sprite.setPosition(wx + 0.1 * w, wy + 0.1 * hPx);
    h().step(5);
    expect(stageAny.boot.map.id).toBe("adv-hamlet-gate");

    // Now step onto real exit to Cinderford Forum
    const realExit = gate.exits![0]!;
    stageAny.stage.player.sprite.setPosition(
      wx + realExit.x * w,
      wy + realExit.y * hPx,
    );
    await h().stepUntil(
      () => {
        const cur = h().game.scene.getScene("Adventure") as unknown as {
          sys?: { isActive: () => boolean };
          boot?: { map?: { id: string } };
        };
        return Boolean(cur?.sys?.isActive() && cur?.boot?.map?.id === forum.id);
      },
      { maxFrames: 400 },
    );
    // Step through transition grace period (>900ms)
    h().step(70);
    const afterAdv = h().game.scene.getScene("Adventure") as unknown as {
      boot: { map: { id: string } };
      stage: { playerHp: number };
    };
    expect(afterAdv.boot.map.id).toBe(forum.id);
    expect(afterAdv.stage.playerHp).toBe(654);
    h().game.scene.getScene("Adventure").scene.start("Town");
    await h().stepUntil(
      () =>
        h().game.scene.isActive("Town") &&
        town.e2eGetUiTapTargets()[
          "town-building-town_special_gallows_square"
        ] !== undefined,
      { maxFrames: 600 },
    );
  });

  it("keeps the hero's maximum HP across a linked-map transition while hurt", async () => {
    const store = getDataStore(town.registry);
    const gate = store.adventureMaps.maps.find(
      (m) => m.id === "adv-hamlet-gate",
    )!;
    const forum = store.adventureMaps.maps.find(
      (m) => m.id === "adv-lost-hamlet",
    )!;
    const enc = store.adventureEncounters.encounters[0]!;
    town.scene.start("Adventure", {
      ok: true,
      activityId: "mist_hunt",
      activity: {
        id: "mist_hunt",
        label: "Mist hunt",
        kind: "adventure",
        durationSegments: 1,
        adventureMapId: gate.id,
        encounterId: enc.id,
      },
      map: gate,
      encounter: enc,
      playerHp: 1000,
      playerHpMax: 1000,
      route: null,
    });
    await waitForScene<AdventureScene>(h(), "Adventure");
    type Access = {
      stage: {
        player: {
          sprite: { setPosition: (x: number, y: number) => void };
          damageable: { hp: number; maxHp: number };
        };
        playerHp: number;
        playerHpMax: number;
      };
      boot: { map: { id: string } };
    };
    const current = () =>
      h().game.scene.getScene("Adventure") as unknown as Access;
    const adv = current();
    adv.stage.player.damageable.hp = 400;
    const w = gate.size!.cols * 32;
    const hPx = gate.size!.rows * 32;
    const wx = 24 + (492 - w) / 2;
    const wy = 164 + (672 - hPx) / 2;
    const exit = gate.exits![0]!;
    adv.stage.player.sprite.setPosition(wx + exit.x * w, wy + exit.y * hPx);
    await h().stepUntil(
      () => {
        const cur = h().game.scene.getScene("Adventure") as unknown as {
          sys?: { isActive: () => boolean };
          boot?: { map?: { id: string } };
        };
        return Boolean(cur?.sys?.isActive() && cur?.boot?.map?.id === forum.id);
      },
      { maxFrames: 400 },
    );
    h().step(70);
    const after = current();
    expect(after.boot.map.id).toBe(forum.id);
    expect(after.stage.playerHp).toBe(400);
    expect(after.stage.playerHpMax).toBe(1000);
    // Walk back so the return trip is covered too.
    const back = forum.exits!.find((e) => e.toMap === gate.id)!;
    const fw = forum.size!.cols * 32;
    const fh = forum.size!.rows * 32;
    after.stage.player.sprite.setPosition(
      24 + (492 - fw) / 2 + back.x * fw,
      164 + (672 - fh) / 2 + back.y * fh,
    );
    await h().stepUntil(
      () => {
        const cur = h().game.scene.getScene("Adventure") as unknown as {
          sys?: { isActive: () => boolean };
          boot?: { map?: { id: string } };
        };
        return Boolean(cur?.sys?.isActive() && cur?.boot?.map?.id === gate.id);
      },
      { maxFrames: 400 },
    );
    h().step(70);
    expect(current().stage.playerHp).toBe(400);
    expect(current().stage.playerHpMax).toBe(1000);
    h().game.scene.getScene("Adventure").scene.start("Town");
    await h().stepUntil(
      () =>
        h().game.scene.isActive("Town") &&
        town.e2eGetUiTapTargets()[
          "town-building-town_special_gallows_square"
        ] !== undefined,
      { maxFrames: 600 },
    );
  });

  it("shows a Defeat outcome card after a wipe, then returns to Town", async () => {
    stageCommittedMistHunt(14);
    const adv = await enterMistHunt();
    adv.e2eSetAutoAttackEnabled(false);
    await h().stepUntil(
      () => adv.e2eGetUiTapTargets()["adventure-outcome-card"] !== undefined,
      { maxFrames: 2400 },
    );
    expect(findText(adv, "DEFEAT")).not.toBeNull();
    expect(h().game.scene.isActive("Town")).toBe(false);
    tapTown(h(), adv as unknown as TownScene, "adventure-outcome-card");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
  });

  it("hides objective buttons until the hero is near, and marks their spots", async () => {
    stageCommittedMistHunt(1000);
    const adv = await enterMistHunt();
    adv.e2eSetAutoAttackEnabled(false);
    h().step(3);
    const targets = () => adv.e2eGetUiTapTargets();
    expect(targets()["adventure-use-trigger-lanternPostsLit"]).toBeUndefined();
    expect(targets()["adventure-use-interactable-grove_cache"]).toBeUndefined();
    expect(findText(adv, /Light lantern posts to draw out/)).not.toBeNull();
    moveHeroToInteraction(adv, "lanternPostsLit");
    h().step(3);
    expect(targets()["adventure-use-trigger-lanternPostsLit"]).toBeDefined();
    expect(targets()["adventure-use-interactable-grove_cache"]).toBeUndefined();
    tapInteractionButton(adv, "adventure-use-trigger-lanternPostsLit");
    h().step(3);
    expect(targets()["adventure-use-trigger-lanternPostsLit"]).toBeUndefined();
    tapText(h(), adv, "Flee");
    tapTown(h(), adv as unknown as TownScene, "adventure-outcome-card");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
  });

  it("shows a Fled outcome card before returning to Town", async () => {
    stageCommittedMistHunt(1000);
    const adv = await enterMistHunt();
    h().step(5);
    const flee = adv.e2eGetUiTapTargets()["adventure-flee"]!;
    h().tap(flee.x, flee.y);
    h().step(5);
    await h().stepUntil(
      () => adv.e2eGetUiTapTargets()["adventure-outcome-card"] !== undefined,
      { maxFrames: 300 },
    );
    expect(findText(adv, "FLED")).not.toBeNull();
    expect(h().game.scene.isActive("Town")).toBe(false);
    tapTown(h(), adv as unknown as TownScene, "adventure-outcome-card");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    expect(h().game.scene.isActive("Town")).toBe(true);
  });

  it("raises a bone wall when a contract ally dies in an adventure", async () => {
    stageCommittedMistHunt(1000);
    const adv = await enterMistHunt();
    adv.e2eSetAutoAttackEnabled(false);
    await h().stepUntil(() => findText(adv, "Skirmisher") !== null, {
      maxFrames: 600,
    });
    const previous = talentCombatAbilities();
    try {
      type Access = AdventureCombatStage;
      const stage = (adv as unknown as { stage: Access }).stage;
      const priv = stage as unknown as {
        landEnemyHit(enemy: unknown, hit: unknown, allyId?: string): void;
        pickEnemyTarget(enemy: unknown): { allyId: string | null };
        enemyTargetBody(id: string): { allyId: string | null } | null;
        enemies: Array<{
          id: string;
          sprite: {
            x: number;
            y: number;
            setPosition(x: number, y: number): unknown;
          };
          damageable: { hp: number; maxHp: number; alive: boolean };
        }>;
        player: { sprite: { x: number; y: number } };
      };
      const store = getDataStore(town.registry);
      const enemy = priv.enemies[0]!;
      enemy.damageable.hp = 100;
      enemy.damageable.maxHp = 100;

      setTalentAbilities({ ...previous, boneWall: null });
      stage.contractAllies.spawnNight(
        [{ allyId: "militia-captain", nightsLeft: 1 }],
        store.allies,
        store.enemies,
      );
      stage.contractAllies.livingAllies()[0]!.damageable.alive = false;
      stage.contractAllies.tick(16);
      expect(stage.boneWalls.living()).toHaveLength(0);

      setTalentAbilities({
        ...previous,
        boneWall: {
          hp: 60,
          ms: 4000,
          damage: 2,
          slowPct: 10,
          cursePct: 5,
          debuffMs: 2000,
        },
      });
      stage.contractAllies.spawnNight(
        [{ allyId: "militia-captain", nightsLeft: 1 }],
        store.allies,
        store.enemies,
      );
      const ally = stage.contractAllies.livingAllies()[0]!;
      ally.sprite.setPosition(priv.player.sprite.x + 150, priv.player.sprite.y);
      const deathAt = { x: ally.sprite.x, y: ally.sprite.y };
      ally.damageable.alive = false;
      stage.contractAllies.tick(16);
      const wall = stage.boneWalls.living()[0]!;
      expect({ x: wall.x, y: wall.y }).toEqual(deathAt);
      expect(
        stage.allyBodies().some((body) => body.damageable === wall.damageable),
      ).toBe(true);

      enemy.sprite.setPosition(wall.x + 5, wall.y);
      expect(priv.pickEnemyTarget(enemy).allyId).toBe(wall.id);
      enemy.sprite.setPosition(priv.player.sprite.x, priv.player.sprite.y);
      expect(priv.pickEnemyTarget(enemy).allyId).toBeNull();
      expect(priv.enemyTargetBody(wall.id)?.allyId).toBe(wall.id);

      const hit = { damage: 5, critChancePct: 0, critDamagePct: 0 };
      priv.landEnemyHit(enemy, hit, wall.id);
      expect(wall.damageable.hp).toBe(55);
      stage.boneWalls.flushRetaliation();
      expect(enemy.damageable.hp).toBeLessThan(100);
      expect(stage.enemySpellStatus.cursePct(enemy.id)).toBe(5);
      expect(stage.enemySpellStatus.isSlowed(enemy.id)).toBe(true);

      // An enemy standing inside the wall is pushed out by it.
      enemy.sprite.setPosition(wall.x, wall.y);
      h().step(2);
      expect(
        Math.hypot(enemy.sprite.x - wall.x, enemy.sprite.y - wall.y),
      ).toBeGreaterThan(0);
    } finally {
      setTalentAbilities(previous);
    }
    const finalStage = (adv as unknown as { stage: AdventureCombatStage })
      .stage;
    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
    expect(finalStage.boneWalls.living()).toHaveLength(0);
  });

  it("restores undefeated enemies with their HP after a linked-map round trip", async () => {
    const store = getDataStore(town.registry);
    const jetty = store.adventureMaps.maps.find(
      (m) => m.id === "adv-smuggler-jetty",
    )!;
    const enc = store.adventureEncounters.encounters.find(
      (e) => e.adventureMapId === jetty.id,
    )!;
    town.scene.start("Adventure", {
      ok: true,
      activityId: "mist_hunt",
      activity: {
        id: "mist_hunt",
        label: "Mist hunt",
        kind: "adventure" as const,
        durationSegments: 1,
        adventureMapId: jetty.id,
        encounterId: enc.id,
      },
      map: jetty,
      encounter: enc,
      playerHp: 1000,
      route: null,
    });
    type SceneAccess = {
      boot: { map: { id: string; exits: Array<{ x: number; y: number }> } };
      stage: {
        layout: { world: { x: number; y: number; w: number; h: number } };
        player: {
          sprite: {
            setPosition: (x: number, y: number) => void;
            body: { reset: (x: number, y: number) => void };
          };
        };
        enemies: Array<{
          id: string;
          damageable: { hp: number; alive: boolean };
        }>;
      };
      encounter: { objectiveLabel: () => string; status: string };
    };
    const current = () =>
      h().game.scene.getScene("Adventure") as unknown as SceneAccess;
    const waitMap = async (id: string) => {
      await h().stepUntil(
        () => {
          const cur = h().game.scene.getScene("Adventure") as unknown as {
            sys?: { isActive: () => boolean };
            boot?: { map?: { id: string } };
          };
          return Boolean(cur?.sys?.isActive() && cur?.boot?.map?.id === id);
        },
        { maxFrames: 400 },
      );
      h().step(70);
    };
    const stepToExit = (exitIdx: number) => {
      const s = current();
      const w = s.stage.layout.world;
      const ex = s.boot.map.exits[exitIdx]!;
      const x = w.x + ex.x * w.w;
      const y = w.y + ex.y * w.h;
      s.stage.player.sprite.setPosition(x, y);
      s.stage.player.sprite.body.reset(x, y);
    };

    await waitForScene<AdventureScene>(h(), "Adventure");
    await waitMap(jetty.id);
    const start = current();
    const before = start.stage.enemies.filter((e) => e.damageable.alive);
    expect(before.length).toBeGreaterThan(0);
    before[0]!.damageable.hp = 3;
    const ids = before.map((e) => e.id).sort();

    // Jetty west exit -> Undercroft Slip.
    stepToExit(0);
    await waitMap("adv-smuggler-tunnels");
    // Undercroft Slip starts its own configured encounter on first entry.
    const slip = current().stage.enemies.filter((e) => e.damageable.alive);
    const slipEncounter = store.adventureEncounters.encounters.find(
      (e) => e.adventureMapId === "adv-smuggler-tunnels",
    )!;
    expect(slip.length).toBe(
      slipEncounter.groups.reduce((n, g) => n + (g.count ?? 1), 0),
    );
    expect(slip.some((e) => ids.includes(e.id))).toBe(false);
    slip[0]!.damageable.hp = 5;
    const slipIds = slip.map((e) => e.id).sort();

    // Slip north exit -> back to the jetty.
    stepToExit(1);
    await waitMap(jetty.id);
    const back = current();
    const restored = back.stage.enemies.filter((e) => e.damageable.alive);
    expect(restored.map((e) => e.id).sort()).toEqual(ids);
    expect(restored.find((e) => e.id === before[0]!.id)!.damageable.hp).toBe(3);
    expect(back.encounter.status).toBe("running");

    // Back to the Slip: its own enemies return with their saved HP, not respawned.
    stepToExit(0);
    await waitMap("adv-smuggler-tunnels");
    const slipBack = current().stage.enemies.filter((e) => e.damageable.alive);
    expect(slipBack.map((e) => e.id).sort()).toEqual(slipIds);
    expect(slipBack.find((e) => e.id === slip[0]!.id)!.damageable.hp).toBe(5);

    h().game.scene.getScene("Adventure").scene.start("Town");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
  });

  it("stops the adventure hero at prop edges", async () => {
    stageCommittedMistHunt(1000);
    const adv = await enterMistHunt();
    adv.e2eSetAutoAttackEnabled(false);
    const stage = (adv as unknown as { stage: AdventureCombatStage }).stage;
    const priv = stage as unknown as {
      obstacleBlockers: Array<{ x: number; y: number; w: number; h: number }>;
      enemies: Array<{
        sprite: { setPosition: (x: number, y: number) => void };
      }>;
      player: {
        sprite: {
          x: number;
          y: number;
          setPosition: (x: number, y: number) => void;
          body: {
            reset: (x: number, y: number) => void;
            left: number;
            right: number;
            top: number;
            bottom: number;
            immovable: boolean;
          };
        };
      };
      stick: { setE2eOverride: (x: number, y: number) => void };
    };
    for (const e of priv.enemies) e.sprite.setPosition(-5000, -5000);
    const prop = priv.obstacleBlockers
      .slice()
      .sort((a, b) => b.w * b.h - a.w * a.h)[0]!;
    const x = prop.x - prop.w / 2 - 60;
    priv.player.sprite.setPosition(x, prop.y);
    priv.player.sprite.body.reset(x, prop.y);
    priv.stick.setE2eOverride(1, 0);
    h().step(120);
    priv.stick.setE2eOverride(0, 0);
    const b = priv.player.sprite.body;
    const overlaps =
      b.right > prop.x - prop.w / 2 + 2 &&
      b.left < prop.x + prop.w / 2 - 2 &&
      b.bottom > prop.y - prop.h / 2 + 2 &&
      b.top < prop.y + prop.h / 2 - 2;
    expect(overlaps).toBe(false);
    expect(priv.player.sprite.x).toBeGreaterThan(x + 5);

    // Enemy contact marks the hero immovable so the crowd cannot shove it,
    // and the next frame's move step clears the flag again.
    const toucher = priv as unknown as {
      enemies: Array<{
        sprite: {
          x: number;
          y: number;
          setPosition: (x: number, y: number) => void;
          body?: { reset: (x: number, y: number) => void };
        };
      }>;
    };
    const foe = toucher.enemies[0]!;
    foe.sprite.setPosition(priv.player.sprite.x, priv.player.sprite.y);
    foe.sprite.body?.reset(priv.player.sprite.x, priv.player.sprite.y);
    // Step away from the prop first so only enemy contact decides the flag.
    const clear = prop.x;
    priv.player.sprite.setPosition(clear, prop.y + prop.h / 2 + 80);
    priv.player.sprite.body.reset(clear, prop.y + prop.h / 2 + 80);
    h().step(2);
    for (let i = 0; i < 5; i++) {
      const pb = priv.player.sprite.body as unknown as {
        center: { x: number; y: number };
      };
      const fb = foe.sprite.body as unknown as {
        center: { x: number; y: number };
        reset: (x: number, y: number) => void;
      };
      // Body.reset takes the body's top-left, so offset by the body centre.
      fb.reset(
        pb.center.x - (fb.center.x - foe.sprite.x),
        pb.center.y - (fb.center.y - foe.sprite.y),
      );
      h().step(1);
    }
    foe.sprite.setPosition(-5000, -5000);
    foe.sprite.body?.reset(-5000, -5000);
    h().step(2);
    tapText(h(), adv, "Flee");
    await h().stepUntil(() => h().game.scene.isActive("Town"), {
      maxFrames: 600,
    });
  });
});
