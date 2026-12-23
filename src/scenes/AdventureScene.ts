import Phaser from "phaser";
import { GAME } from "../config";
import type { DataStore } from "../core/data/DataStore";
import { getDataStore, getSave, setSave } from "../core/registryKeys";
import { gameplayRandom } from "../core/rng";
import { saveProgress } from "../core/save/autoSave";
import { foundUniqueIds } from "../gear/uniqueCodex";
import { configureSceneInput } from "../input/inputTuning";
import { resolveAdventureEndSave } from "../systems/adventureEndRules";
import type { AdventureBootstrapOk } from "../systems/adventureBootstrap";
import {
  advanceRouteRunner,
  createRouteRunner,
  routeTravelLocation,
  travelBeatLabel,
  type AdventureRouteRunnerState,
} from "../systems/adventureRouteRunner";
import { uiTextStyle } from "../ui/layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../ui/theme/uiPalette";
import { createTouchButton } from "../ui/touch/touchButton";
import { AdventureCombatStage } from "./adventure/adventureCombatStage";
import {
  AdventureEncounterController,
  type AdventureInteractionTarget,
} from "./adventure/adventureEncounterController";
import {
  ADVENTURE_MAP_RECT,
  adventureInteractionPosition,
} from "./adventure/adventureLayout";
import { drawAdventureMap } from "./adventure/adventureMapView";
import { continueAdventureRoute } from "./adventure/adventureRouteContinuation";
import { showAdventureTravelCard } from "./adventure/adventureTravelCard";
import { adventureSceneE2eTapTargets } from "./adventure/adventureSceneE2E";
import { isE2EEnabled } from "../e2e/e2eMode";
import { publishE2E } from "../e2e/e2eGlobal";

/**
 * Daytime adventure scene (`docs/ADVENTURE.md` WP7/WP8): receives the resolved
 * map payload from `launchAdventureScene`, draws the map stage, runs the
 * encounter with real Player/Enemy combat entities, and returns to Town on win,
 * wipe, escort loss or Flee. Route wins persist `activeRun.routeLeg`, show a
 * travel beat, then restart on the next map leg.
 */
export class AdventureScene extends Phaser.Scene {
  private boot!: AdventureBootstrapOk;
  private store!: DataStore;
  private encounter!: AdventureEncounterController;
  private stage!: AdventureCombatStage;
  private routeRunner: AdventureRouteRunnerState | null = null;
  private objectiveText!: Phaser.GameObjects.Text;
  private lootText!: Phaser.GameObjects.Text;
  private playerHpText!: Phaser.GameObjects.Text;
  private finished = false;

  constructor() {
    super({ key: "Adventure" });
  }

  init(data: AdventureBootstrapOk): void {
    this.boot = data;
  }

  create(): void {
    configureSceneInput(this);
    const mapView = drawAdventureMap(this, this.boot);
    this.store = getDataStore(this.registry);
    this.routeRunner = this.boot.route
      ? createRouteRunner(this.boot.route.def, this.boot.route.legIndex)
      : null;
    const save = getSave(this.registry);
    this.encounter = new AdventureEncounterController({
      encounter: this.boot.encounter,
      activityId: this.boot.activityId,
      randomEvents: this.store.adventureRandomEvents,
      rng: gameplayRandom,
      enemyDefs: this.store.enemies,
      catalog: this.store.items,
      loot: this.store.loot,
      claimedUniques: foundUniqueIds(save),
    });
    this.stage = new AdventureCombatStage(this, this.boot.playerHp, {
      onEnemyDefeated: (spawnId) => {
        this.encounter.noteEnemyKilled(spawnId);
        this.syncSpawns();
      },
      onPlayerDied: () => {
        this.encounter.fail();
      },
      escortTargeted: () => this.encounter.isEscortObjective(),
      onEscortHit: (damage) => {
        this.encounter.damageEscort(damage);
      },
    });
    this.events.once("shutdown", () => this.stage.destroy());
    this.playerHpText = mapView.playerHpText;
    this.finished = false;
    // E2E: `installE2E` only sees Town, Defense and Boot here; an adventure run
    // must publish itself so specs can poll `scene === "Adventure"`.
    if (isE2EEnabled()) {
      publishE2E({ scene: "Adventure", ready: true });
    }

    const centerX = GAME.width / 2;
    const hudY = ADVENTURE_MAP_RECT.y + ADVENTURE_MAP_RECT.h;
    this.objectiveText = this.add
      .text(
        centerX,
        hudY + 130,
        this.encounter.objectiveLabel(),
        uiTextStyle(this, {
          fontSize: "17px",
          color: PALETTE_CSS.amber200,
          align: "center",
        }),
      )
      .setOrigin(0.5)
      .setDepth(200);
    this.add
      .text(
        centerX,
        hudY + 156,
        this.encounter.eventLabel,
        uiTextStyle(this, {
          fontSize: "14px",
          color: PALETTE_CSS.zinc300,
          align: "center",
        }),
      )
      .setOrigin(0.5)
      .setDepth(200);
    this.lootText = this.add
      .text(
        centerX,
        hudY + 180,
        this.encounter.lootLabel(),
        uiTextStyle(this, {
          fontSize: "14px",
          color: PALETTE_CSS.zinc200,
          align: "center",
        }),
      )
      .setOrigin(0.5)
      .setDepth(200);

    this.encounter.interactionTargets().forEach((target, index) => {
      const pos = adventureInteractionPosition(index);
      const button = createTouchButton(
        this,
        pos.x,
        pos.y,
        target.label,
        () => this.onUseInteraction(target, button.container),
        {
          width: 144,
          height: 42,
          depth: 160,
          fontSize: "12px",
          fillColor: PALETTE.zinc700,
          strokeColor: PALETTE.zinc400,
        },
      );
      button.container.setData(
        "testid",
        `adventure-use-${target.kind}-${target.id}`,
      );
    });

    const attack = createTouchButton(
      this,
      160,
      hudY + 236,
      "Attack",
      () => this.stage.requestAttack(),
      {
        width: 200,
        height: 56,
        depth: 210,
        fontSize: "18px",
        fillColor: PALETTE.zinc700,
        strokeColor: PALETTE.zinc400,
      },
    );
    attack.container.setData("testid", "adventure-attack");

    const flee = createTouchButton(
      this,
      380,
      hudY + 236,
      "Flee",
      () => this.onFlee(),
      {
        width: 200,
        height: 56,
        depth: 210,
        fontSize: "18px",
        fillColor: PALETTE.zinc700,
        strokeColor: PALETTE.zinc400,
      },
    );
    flee.container.setData("testid", "adventure-flee");
  }

  override update(_time: number, delta: number): void {
    this.encounter.tick(delta);
    this.syncSpawns();
    if (this.encounter.status === "running") {
      this.stage.tick(delta);
      this.syncSpawns();
    }
    this.syncEncounterView();
    this.finishIfEnded();
  }

  private syncSpawns(): void {
    for (const spawn of this.encounter.drainSpawns()) {
      this.stage.spawn(spawn, this.store.enemies[spawn.enemyId]!);
    }
  }

  private syncEncounterView(): void {
    this.objectiveText.setText(this.encounter.objectiveLabel());
    this.lootText.setText(this.encounter.lootLabel());
    this.playerHpText.setText(
      `HP ${Math.ceil(this.stage.playerHp)}/${this.stage.playerHpMax}`,
    );
  }

  private onUseInteraction(
    target: AdventureInteractionTarget,
    container: Phaser.GameObjects.Container,
  ): void {
    this.encounter.useInteraction(target);
    this.syncSpawns();
    container.destroy();
    this.syncEncounterView();
    this.finishIfEnded();
  }

  private onFlee(): void {
    this.encounter.fail();
    this.syncEncounterView();
    this.finishIfEnded();
  }

  private finishIfEnded(): void {
    if (this.encounter.status === "running") return;
    if (this.finished) return;
    this.finished = true;
    const won = this.encounter.status === "won";
    const travel =
      won && this.routeRunner
        ? advanceRouteRunner(this.routeRunner)
        : undefined;
    const resolved = resolveAdventureEndSave({
      save: getSave(this.registry),
      quests: this.store.quests,
      result: {
        activityId: this.boot.activityId,
        won,
        drops: this.encounter.drops,
        ...(travel !== undefined ? { nextRouteLeg: travel.nextRouteLeg } : {}),
      },
    });
    saveProgress(resolved.save);
    setSave(this.registry, resolved.save);
    if (travel) {
      this.showTravelBeat(travel);
      return;
    }
    this.scene.start("Town", { statusMessage: resolved.unlockedLine });
  }

  private showTravelBeat(
    travel: NonNullable<ReturnType<typeof advanceRouteRunner>>,
  ): void {
    const nextMap = this.store.adventureMaps.maps.find(
      (map) => map.id === travel.nextMapLeg.adventureMapId,
    );
    const nextLocation = routeTravelLocation(travel.nextMapLeg, nextMap);
    showAdventureTravelCard(this, {
      caption: travelBeatLabel(travel.travel, nextLocation),
      nextLocation,
      legLabel: `Leg ${travel.nextRouteLeg + 1} of ${travel.legCount}`,
      onContinue: () => continueAdventureRoute(this, this.store),
    });
  }

  e2eGetUiTapTargets(): Record<string, { x: number; y: number }> {
    return adventureSceneE2eTapTargets(this);
  }
}
