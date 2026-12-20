import { tuning } from "../tuning/gameTuning";
import type { EnemyBehaviorId } from "../core/enemyBehaviorIds";
import Phaser from "phaser";
import {
  SPRITE_DISPLAY,
  enemyTextureKey,
  type PlayerCardinal,
} from "../content/assets";
import { resolveEnemyCardinal } from "./enemyFacing";
import {
  ENEMY_ANIM_MOVE_MIN_SPEED_WU,
  enemySpriteDisplaySize,
  enemySpriteSheetFor,
  enemySpriteTexture,
  type EnemySwingTiming,
  playEnemyAnim,
} from "../content/enemySpriteSheets";
import { worldDisplayPx, worldUnit } from "../config/worldScale";
import { DEFENSE_RENDER_DEPTH } from "../config";
import type { EnemyDef } from "../core/data/DataStore";
import {
  resolveEnemyCombat,
  type ResolvedEnemyCombat,
} from "../core/enemyTuning";
import { gearNoteEnemyKilled } from "../gear/gearRuntime";
import {
  noteTalentEnemyDied,
  noteTalentEnemyKilled,
} from "../combat/rules/talentHooks";
import type {
  DamageHit,
  Damageable,
  DamageType,
} from "../combat/rules/DamageSystem";
import { createEnemyCombat, type EnemyCombatState } from "./EnemyCombat";
import {
  createArrowRainCombatState,
  createJavelineerCombatState,
  createStationaryRangedCombatState,
  createLobberCombatState,
  createRangedHybridCombatState,
  createStructureCastState,
  type ArrowRainCombatState,
  type JavelineerCombatState,
  type StructureCastState,
  type LobberCombatState,
  type RangedHybridCombatState,
  type StationaryRangedCombatState,
} from "./EnemyRangedCombat";

import type { EnemyNavState } from "../ai/brainShared";
import { createEnemyNav } from "../ai/brainShared";
import {
  enemyCollisionBodyRadius,
  tuneArcadeDynamicBody,
} from "./entityPhysics";
import { reapplySpriteHitFlashIfActive } from "../combat/fx/HitFlash";
import {
  createEnemyNameplate,
  prepareEnemyNameplateForRespawn,
  recycleEnemyNameplateAfterDeath,
  updateEnemyNameplate,
  type EnemyNameplate,
} from "../ui/hud/enemyNameplate";
import {
  cancelEnemyMeleeFxTimer,
  stopEnemyMeleeFx,
} from "../combat/fx/enemyMeleeFxSchedule";

export type EnemyBehaviorExtra = {
  strafeSign: 1 | -1;
  strafeFlipMs: number;
  chargeWindupMs: number;
  chargeActiveMs: number;
  chargeCooldownMs: number;
  /** Player position when charge windup began (world px). */
  chargeAimX: number;
  chargeAimY: number;
  /** Normalized dash heading, locked when windup ends. */
  chargeDashDirX: number;
  chargeDashDirY: number;
  /** Prevents multi-hit during a single dash burst. */
  chargeHitThisDash: boolean;
  /** Remaining ms to hold at the ward screen post without micro-repositioning. */
  wardPostGraceMs: number;
  wardPostSnapPlayerX: number;
  wardPostSnapPlayerY: number;
  wardPostSnapAllyX: number;
  wardPostSnapAllyY: number;
  wardPostAnchorGoalX: number;
  wardPostAnchorGoalY: number;
  wardPostWasInHoldRadius: boolean;
  /** Set each brain tick — idle combat must not overwrite ward screen facing. */
  wardPostHolding: boolean;
  /** Ms left before a shield bearer may block another shot. */
  shieldBlockCooldownMs: number;
  /** Ms left of a blink windup before the stalker lands. */
  blinkWindupMs: number;
  /** Ms left before the stalker may blink again. */
  blinkCooldownMs: number;
  /** Ms left before a shaman may heal an ally again. */
  healCooldownMs: number;
};

export type EnemyInstance = {
  id: string;
  defId: string;
  behavior: EnemyBehaviorId;
  speedWu: number;
  damage: number;
  /** Authored kit damage type (`enemies.json`); every hit this body deals uses it. */
  damageType: DamageType;
  weight: number;
  textureKey: string;
  cardinalFacing: PlayerCardinal;
  combatTuning: ResolvedEnemyCombat;
  sprite: Phaser.Physics.Arcade.Sprite;
  damageable: Damageable;
  combat: EnemyCombatState;
  nav: EnemyNavState;
  behaviorExtra: EnemyBehaviorExtra;
  arrowRain?: ArrowRainCombatState;
  javelineer?: JavelineerCombatState;
  stationaryRanged?: StationaryRangedCombatState;
  lobber?: LobberCombatState;
  caster?: StructureCastState;
  artillery?: StructureCastState;
  rangedHybrid?: RangedHybridCombatState;
  nameplate: EnemyNameplate;
  displayName: string;
  /** Per-frame status slow from spells (do not persist). */
  statusSpeedMul: number;
  /** Per-frame herald aura speed buff (1 = none, refreshed each tick). */
  auraSpeedMul: number;
  /** Per-frame terrain slow from Scorched Ground, in percent (refreshed each tick). */
  terrainSlowPct?: number;
  /** Wave-group elite flag (boss-like body for wall-defense resistance). */
  elite?: boolean;
  /** Residual slide from player hits; merged into velocity after AI intent. */
  knockbackVx: number;
  knockbackVy: number;
  /** Elite ground aura (see `scenes/defense/EliteEnemyFx`); null/absent for normal enemies. */
  eliteAura?: Phaser.GameObjects.Arc | null;
  /**
   * Set for a body that spawned past the field edge (a side wave): it walks in
   * and is not held to the play bounds, so its spawn stays off camera.
   */
  enteringField?: boolean;
};

function defaultBehaviorExtra(
  combatTuning: ResolvedEnemyCombat,
): EnemyBehaviorExtra {
  return {
    strafeSign: 1,
    strafeFlipMs: combatTuning.javelineer?.orbitFlipMs ?? 0,
    chargeWindupMs: 0,
    chargeActiveMs: 0,
    chargeCooldownMs: 0,
    chargeAimX: 0,
    chargeAimY: 0,
    chargeDashDirX: 0,
    chargeDashDirY: 0,
    chargeHitThisDash: false,
    wardPostGraceMs: 0,
    wardPostSnapPlayerX: 0,
    wardPostSnapPlayerY: 0,
    wardPostSnapAllyX: 0,
    wardPostSnapAllyY: 0,
    wardPostAnchorGoalX: 0,
    wardPostAnchorGoalY: 0,
    wardPostWasInHoldRadius: false,
    wardPostHolding: false,
    shieldBlockCooldownMs: 0,
    blinkWindupMs: 0,
    blinkCooldownMs: 0,
    healCooldownMs: 0,
  };
}

function bindEnemyBehaviorSubstate(
  enemy: EnemyInstance,
  behavior: EnemyBehaviorId,
): void {
  delete enemy.arrowRain;
  delete enemy.javelineer;
  delete enemy.stationaryRanged;
  delete enemy.lobber;
  delete enemy.caster;
  delete enemy.artillery;
  delete enemy.rangedHybrid;
  if (behavior === "arrowRainArcher") {
    enemy.arrowRain = createArrowRainCombatState();
  } else if (behavior === "javelineer") {
    enemy.javelineer = createJavelineerCombatState();
  } else if (behavior === "stationaryRanged") {
    enemy.stationaryRanged = createStationaryRangedCombatState();
  } else if (behavior === "lobber") {
    enemy.lobber = createLobberCombatState();
  } else if (behavior === "caster") {
    enemy.caster = createStructureCastState();
  } else if (behavior === "artillery") {
    enemy.artillery = createStructureCastState();
  } else if (behavior === "rangedHybrid") {
    enemy.rangedHybrid = createRangedHybridCombatState();
  }
}

function bindEnemySpriteTap(
  sprite: Phaser.Physics.Arcade.Sprite,
  onTap?: () => void,
): void {
  sprite.removeAllListeners("pointerdown");
  if (!onTap) return;
  sprite.on(
    "pointerdown",
    (
      _pointer: Phaser.Input.Pointer,
      _lx: number,
      _ly: number,
      event: Phaser.Types.Input.EventData,
    ) => {
      event.stopPropagation();
      onTap();
    },
  );
}

/** Reset a pooled enemy shell for a new spawn (PR12 pooling). */
export function reconfigureEnemyInstance(
  enemy: EnemyInstance,
  scene: Phaser.Scene,
  id: string,
  x: number,
  y: number,
  def: EnemyDef,
  defId: string,
  onDeath: () => void,
  onTap?: () => void,
): void {
  const combatTuning = resolveEnemyCombat(def.behavior, def.combat, defId);
  const sheet = enemySpriteSheetFor(def.textureKey);
  const side = worldDisplayPx(SPRITE_DISPLAY.enemy, scene.registry);
  const texKey = enemySpriteTexture(def.textureKey);

  cancelEnemyMeleeFxTimer(enemy.combat);
  enemy.id = id;
  enemy.defId = defId;
  enemy.behavior = def.behavior;
  enemy.speedWu = def.speedWu;
  enemy.damage = def.damage;
  enemy.damageType = def.damageType;
  enemy.weight = def.weight;
  enemy.textureKey = def.textureKey;
  enemy.cardinalFacing = "s";
  enemy.displayName = def.displayName;
  enemy.combatTuning = combatTuning;
  enemy.combat = createEnemyCombat();
  enemy.nav = createEnemyNav();
  enemy.statusSpeedMul = 1;
  enemy.auraSpeedMul = 1;
  enemy.terrainSlowPct = 0;
  enemy.elite = def.elite === true;
  enemy.knockbackVx = 0;
  enemy.knockbackVy = 0;
  enemy.behaviorExtra = defaultBehaviorExtra(combatTuning);
  bindEnemyBehaviorSubstate(enemy, def.behavior);

  enemy.damageable.id = id;
  enemy.damageable.hp = def.hp;
  enemy.damageable.maxHp = def.hp;
  enemy.damageable.alive = true;
  enemy.damageable.onDeath = bindEnemyDeath(enemy, scene, onDeath);

  const sprite = enemy.sprite;
  const displaySide = worldDisplayPx(
    enemySpriteDisplaySize(def.textureKey),
    scene.registry,
  );
  sprite.setTexture(texKey);
  sprite.setPosition(x, y);
  sprite.setDisplaySize(displaySide, displaySide);
  if (sheet) playEnemyAnim(sprite, sheet, "idle", "s");
  tuneArcadeDynamicBody(
    sprite,
    worldUnit(enemyCollisionBodyRadius(defId), scene.registry),
    { pushable: true, worldBounds: true },
  );
  sprite.setDepth(DEFENSE_RENDER_DEPTH.enemy);
  sprite.clearTint();
  sprite.setAlpha(1);
  sprite.setActive(true).setVisible(true);
  const body = sprite.body as Phaser.Physics.Arcade.Body;
  body.reset(x, y);
  body.enable = true;
  body.setVelocity(0, 0);
  bindEnemySpriteTap(sprite, onTap);

  prepareEnemyNameplateForRespawn(enemy.nameplate, scene);
  enemy.nameplate.nameText.setText(def.displayName);
  updateEnemyNameplate(enemy.nameplate, x, y, side, enemy.damageable);
}

export function spawnEnemy(
  scene: Phaser.Scene,
  id: string,
  x: number,
  y: number,
  def: EnemyDef,
  defId: string,
  onDeath: () => void,
  onTap?: () => void,
): EnemyInstance {
  const sheet = enemySpriteSheetFor(def.textureKey);
  const sprite = scene.physics.add.sprite(
    x,
    y,
    enemySpriteTexture(def.textureKey),
  );
  const side = worldDisplayPx(SPRITE_DISPLAY.enemy, scene.registry);
  const displaySide = worldDisplayPx(
    enemySpriteDisplaySize(def.textureKey),
    scene.registry,
  );
  sprite.setDisplaySize(displaySide, displaySide);
  if (sheet) playEnemyAnim(sprite, sheet, "idle", "s");
  tuneArcadeDynamicBody(
    sprite,
    worldUnit(enemyCollisionBodyRadius(defId), scene.registry),
    { pushable: true, worldBounds: true },
  );
  sprite.setDepth(DEFENSE_RENDER_DEPTH.enemy);
  sprite.setInteractive(
    new Phaser.Geom.Circle(
      0,
      0,
      worldUnit(tuning("spellInput").enemyTapRadiusWu, scene.registry),
    ),
    Phaser.Geom.Circle.Contains,
  );
  bindEnemySpriteTap(sprite, onTap);
  const damageable: Damageable = {
    id,
    hp: def.hp,
    maxHp: def.hp,
    alive: true,
    team: "enemy",
  };
  const combatTuning = resolveEnemyCombat(def.behavior, def.combat, defId);
  const nameplate = createEnemyNameplate(scene, x, y, def.displayName, side);
  updateEnemyNameplate(nameplate, x, y, side, damageable);

  const enemy: EnemyInstance = {
    id,
    defId,
    behavior: def.behavior,
    speedWu: def.speedWu,
    damage: def.damage,
    damageType: def.damageType,
    weight: def.weight,
    textureKey: def.textureKey,
    cardinalFacing: "s",
    displayName: def.displayName,
    combatTuning,
    sprite,
    damageable,
    combat: createEnemyCombat(),
    nav: createEnemyNav(),
    nameplate,
    statusSpeedMul: 1,
    auraSpeedMul: 1,
    terrainSlowPct: 0,
    elite: def.elite === true,
    knockbackVx: 0,
    knockbackVy: 0,
    behaviorExtra: defaultBehaviorExtra(combatTuning),
  };
  bindEnemyBehaviorSubstate(enemy, def.behavior);
  damageable.onDeath = bindEnemyDeath(enemy, scene, onDeath);
  return enemy;
}

/**
 * The death hook both spawn paths share. Only the player's own damage banks
 * kill-triggered gear and talents: a risen ally credits its own revive charge
 * (`noteAllyKillingBlow`), and a structure's or the world's kill credits
 * nothing.
 */
function bindEnemyDeath(
  enemy: EnemyInstance,
  scene: Phaser.Scene,
  onDeath: () => void,
): (hit: DamageHit) => void {
  return (hit) => {
    if (enemy.combatTuning.melee?.fxRecycleOnDeath) {
      stopEnemyMeleeFx(enemy.combat);
    }
    recycleEnemyNameplateAfterDeath(enemy.nameplate, scene, () => {});
    const now = scene.time?.now ?? 0;
    // A death-scoped talent (Burning Effigy's blast) pays on any kill; kill
    // talents (stacks, HP, revives) only credit the player's own blows.
    noteTalentEnemyDied(now, enemy.id);
    if (hit.origin === "player") {
      gearNoteEnemyKilled(now, {
        id: enemy.id,
        x: enemy.sprite.x,
        y: enemy.sprite.y,
        maxHp: enemy.damageable.maxHp,
      });
      noteTalentEnemyKilled(now, hit);
    }
    onDeath();
  };
}

/** The body's melee swing phases, for clips that follow the swing's clock. */
function enemyMeleeSwing(enemy: EnemyInstance): EnemySwingTiming | undefined {
  const melee = enemy.combatTuning.melee;
  if (!melee) return undefined;
  return {
    windupMs: melee.windupMs,
    activeMs: melee.activeMs,
    recoveryMs: melee.recoveryMs,
  };
}

export function updateEnemySpriteFacing(enemy: EnemyInstance): void {
  const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
  const vx = body?.velocity.x ?? 0;
  const vy = body?.velocity.y ?? 0;
  const combatActive = enemy.combat.phase !== "idle";
  const card = resolveEnemyCardinal(
    vx,
    vy,
    enemy.combat.facing,
    enemy.cardinalFacing,
    combatActive,
  );
  const sheet = enemySpriteSheetFor(enemy.textureKey);
  if (sheet) {
    const moving = Math.hypot(vx, vy) > ENEMY_ANIM_MOVE_MIN_SPEED_WU;
    const clip = combatActive ? "attack" : moving ? "walk" : "idle";
    // Hold the row a swing started on: a facing flip mid-swing plays another
    // row's attack clip, which restarts the one-shot and pushes its strike
    // frame past the hit.
    const onAttackRow = !!enemy.sprite.anims?.currentAnim?.key?.startsWith(
      `enemy_${sheet.id}_attack`,
    );
    const row = clip === "attack" && onAttackRow ? enemy.cardinalFacing : card;
    enemy.cardinalFacing = row;
    playEnemyAnim(
      enemy.sprite,
      sheet,
      clip,
      row,
      sheet.attackSpansSwing || sheet.attackStrikeFrame !== undefined
        ? enemyMeleeSwing(enemy)
        : undefined,
    );
    return;
  }
  if (card === enemy.cardinalFacing) return;
  enemy.cardinalFacing = card;
  const key = enemyTextureKey(enemy.textureKey, card);
  if (enemy.sprite.texture.key === key) return;
  enemy.sprite.setTexture(key);
  const reg = enemy.sprite.scene.registry;
  const side = worldDisplayPx(SPRITE_DISPLAY.enemy, reg);
  enemy.sprite.setDisplaySize(side, side);
  reapplySpriteHitFlashIfActive(enemy.sprite);
}
