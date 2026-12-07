import { defenseMapArt, defenseObstaclePlacements } from "../../config/defense";
import { playerTuning } from "../../config/player";
import Phaser from "phaser";
import { recordPlayerHealed, recordPlayerHit } from "../../e2e/combatTally";
import { isE2EEnabled } from "../../e2e/e2eMode";
import {
  DEFENSE_RENDER_DEPTH,
  type DefenseObstacleRect,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseObstacleSpriteDisplayPosition,
} from "../../config";
import type { DamageHit } from "../../combat/rules/DamageSystem";
import { flashSpriteTint } from "../../combat/fx/HitFlash";
import { playBlockedHitSfx } from "../../audio/blockedHitSfx";
import { Player } from "../../entities/Player";
import { DamageNumberFx } from "./DamageNumberFx";
import { worldUnit } from "../../config/worldScale";
import {
  correctPlayerObstacleBlockerOverlap,
  createDefenseObstacleCollider,
  defenseObstacleBlockerRects,
} from "../../world/defenseObstacleBlocker";
import { buildGroundDecorLayer } from "../../world/buildGroundDecorLayer";
import { buildGroundLayer } from "../../world/buildGroundLayer";
import { buildRoadLayer } from "../../world/buildRoadLayer";
import {
  setupDefenseCameraRig,
  type DefenseCameraRig,
} from "../../world/defenseCamera";
import {
  DEFENSE_WORLD_LAYER_REGISTRY_KEY,
  installDefenseWorldLayerHook,
  setDefenseWorldLayerTarget,
} from "../../world/defenseWorldAddHook";
import { configureDefenseObstacleArt } from "../../world/defenseObstacleSprite";
import { createWallBand, type WallBand } from "./WallBandArt";
import { defensePlayerStart } from "../../world/defenseSpawns";
import {
  defensePlayAreaLayout,
  readSafeInsets,
} from "../../ui/layout/screenLayout";

export type DefenseWorldBootstrapResult = {
  player: Player;
  playerInvulnMs: number;
  /** Live gameplay blockers (nav + path debug + Arcade) after world-layer adopt. */
  obstacleBlockers: DefenseObstacleRect[];
  obstacleGroup: Phaser.Physics.Arcade.StaticGroup;
  enemyGroup: Phaser.Physics.Arcade.Group;
  /** Player ↔ enemy bodies; Drift turns it off for the night. */
  playerEnemyCollider: Phaser.Physics.Arcade.Collider;
  cameraRig: DefenseCameraRig;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
  registerUiDraw: (go: Phaser.GameObjects.GameObject) => void;
  damageNumbers: DamageNumberFx;
  /** Cobblestone wall band that cracks as `run.wallHp` drops (null in endless). */
  wallBand: WallBand | null;
};

export type DefenseWorldBootstrapInput = {
  scene: Phaser.Scene;
  night: number;
  playerHpMax: number;
  endless: boolean;
  /** Damage the hero took, for the night report's telemetry. */
  onPlayerHit?: (amount: number, hit: DamageHit) => void;
  /** HP the hero actually regained, for the night report's telemetry. */
  onPlayerHealed?: (amount: number) => void;
};

/** Nav, ground, obstacles, player, play-area camera viewport. */
export function bootstrapDefenseWorld(
  input: DefenseWorldBootstrapInput,
): DefenseWorldBootstrapResult {
  const { scene, night, playerHpMax, endless } = input;
  const reg = scene.registry;
  const halfW = defenseHalfWidth(reg);
  const halfH = defenseHalfHeight(reg);
  scene.registry.remove(DEFENSE_WORLD_LAYER_REGISTRY_KEY);
  scene.physics.world.setBounds(-halfW, -halfH, halfW * 2, halfH * 2);
  const mapArt = defenseMapArt();
  const groundLayer = buildGroundLayer(
    scene,
    halfW,
    halfH,
    mapArt?.floorTextureKeys,
  );
  const decorLayer = buildGroundDecorLayer(scene, halfW, halfH, night);
  const roadLayer = mapArt?.roadTextureKeys
    ? buildRoadLayer(
        scene,
        halfW,
        halfH,
        mapArt.roadTextureKeys,
        mapArt.roadTilesWide ?? 4,
        mapArt.roadEdgeTextureKeys,
        mapArt.roadTracksTextureKey,
      )
    : null;

  const safe = readSafeInsets();
  const playArea = defensePlayAreaLayout(scene, safe);

  const start = defensePlayerStart();
  const player = new Player(scene, start.x, start.y, playerHpMax);
  player.damageable.hp = playerHpMax;
  player.damageable.alive = true;
  const damageNumbers = new DamageNumberFx(scene);
  player.damageable.onDamaged = (amount, hit) => {
    input.onPlayerHit?.(amount, hit);
    if (isE2EEnabled()) recordPlayerHit(amount);
    flashSpriteTint(scene, player.sprite, hit.type);
    damageNumbers.floatFromSource(player.damageable.id, player.sprite, amount, {
      damageType: hit.type,
      incoming: true,
    });
  };
  // Aegis blocks cost no HP, so the damage path never reaches `onDamaged`:
  // show the word where the number would be and play the armour clank.
  player.damageable.onBlocked = () => {
    if (isE2EEnabled()) recordPlayerHit(0, true);
    playBlockedHitSfx(scene);
    damageNumbers.floatFromSource(player.damageable.id, player.sprite, 1, {
      blocked: true,
    });
  };
  player.damageable.onHealed = (amount) => {
    input.onPlayerHealed?.(amount);
    if (isE2EEnabled()) recordPlayerHealed(amount);
    damageNumbers.floatFromSource(player.damageable.id, player.sprite, amount, {
      heal: true,
    });
  };

  const cameraRig = setupDefenseCameraRig(scene, player.sprite, playArea);
  const { registerUi, registerWorld, worldLayer } = cameraRig;
  setDefenseWorldLayerTarget(scene, worldLayer);

  registerWorld(groundLayer);
  registerWorld(decorLayer);
  if (roadLayer) registerWorld(roadLayer);
  registerWorld(player.sprite);

  let wallBand: WallBand | null = null;
  if (!endless) {
    // Runs from the field edge to the old 40 px face: the extra 20 px of
    // backdrop near doubles the masonry scale, so cracks read at gameplay zoom.
    const wallTop = -halfH;
    const bandHeight = worldUnit(60, scene.registry);
    wallBand = createWallBand({
      scene,
      leftX: -halfW,
      topY: wallTop,
      width: halfW * 2,
      tileSize: bandHeight,
      ...(mapArt?.gateTextureKey
        ? {
            gate: {
              setKey: mapArt.gateTextureKey,
              tilesWide: mapArt.gateTilesWide ?? 4,
            },
          }
        : {}),
      registerWorldDraw: registerWorld,
    });
  }

  const obstacleGroup = scene.physics.add.staticGroup();
  const obstacleBlockers = defenseObstacleBlockerRects(scene.registry);
  for (let i = 0; i < defenseObstaclePlacements().length; i++) {
    const placement = defenseObstaclePlacements()[i]!;
    const blocker = obstacleBlockers[i]!;
    const displayPos = defenseObstacleSpriteDisplayPosition(placement, reg);
    const art = scene.add.image(
      displayPos.x,
      displayPos.y,
      placement.textureKey,
    );
    art.setDepth(DEFENSE_RENDER_DEPTH.obstacleRock);
    configureDefenseObstacleArt(art, placement.textureKey, reg);
    registerWorld(art);

    const collider = createDefenseObstacleCollider(
      scene,
      blocker,
      DEFENSE_RENDER_DEPTH.obstacleRock - 1,
    );
    registerWorld(collider);
    obstacleGroup.add(collider);
  }

  scene.cameras.main.setBounds(-halfW, -halfH, halfW * 2, halfH * 2);

  const playerInvulnMs = playerTuning().nightSpawnInvulnMs;
  scene.physics.add.collider(player.sprite, obstacleGroup);
  const enemyGroup = scene.physics.add.group();
  // The crowd may press on the hero but must never shove it: run enemy
  // separation with the player body marked immovable so only the enemy is
  // moved out. Player.setVelocityFromStick clears the flag every frame.
  const playerBody = player.sprite.body as Phaser.Physics.Arcade.Body;
  const playerEnemyCollider = scene.physics.add.collider(
    player.sprite,
    enemyGroup,
    undefined,
    () => {
      playerBody.immovable = true;
      return true;
    },
  );
  scene.physics.add.collider(enemyGroup, enemyGroup);
  scene.physics.add.collider(enemyGroup, obstacleGroup);

  installDefenseWorldLayerHook(scene, worldLayer);

  return {
    player,
    playerInvulnMs,
    obstacleBlockers,
    obstacleGroup,
    enemyGroup,
    playerEnemyCollider,
    cameraRig,
    registerWorldDraw: registerWorld,
    registerUiDraw: registerUi,
    damageNumbers,
    wallBand,
  };
}

/** Push the player out of obstacle blockers after every Arcade world step (unbound on shutdown). */
export function bindPlayerObstacleCorrection(
  scene: Phaser.Scene,
  getPlayer: () => Player,
  getObstacleBlockers: () => DefenseObstacleRect[],
): void {
  const onObstacleWorldStep = (): void => {
    correctPlayerObstacleBlockerOverlap(
      getPlayer().sprite,
      getObstacleBlockers(),
    );
  };
  scene.physics.world.on(
    Phaser.Physics.Arcade.Events.WORLD_STEP,
    onObstacleWorldStep,
  );
  scene.events.once("shutdown", () => {
    scene.physics.world?.off(
      Phaser.Physics.Arcade.Events.WORLD_STEP,
      onObstacleWorldStep,
    );
  });
}
