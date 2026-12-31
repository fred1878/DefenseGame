import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../config";
import { playerTuning } from "../config/player";
import { worldDisplayPx, worldUnit } from "../config/worldScale";
import {
  contractAllyAnimClip,
  contractAllyClipDurationMs,
  contractAllyDisplaySize,
  contractAllyHasSheet,
  contractAllyOctant,
  contractAllyOriginY,
  contractAllySpawnTexture,
  playContractAllyAnim,
} from "../content/contractAllySprites";
import {
  enemySpriteDisplaySize,
  enemySpriteTexture,
} from "../content/enemySpriteSheets";
import type { Damageable, DamageType } from "../combat/rules/DamageSystem";
import type { EnemyDef } from "../core/data/DataStore";
import type { AllyDef, AllyKit, AllyRole } from "../core/data/normalizeAllies";
import {
  createNavPathState,
  type NavPathState,
} from "../pathfinding/navigation";

export type ContractAllyPhase = "idle" | "windup" | "active" | "recovery";

/** Everything a contracted support ally fights with, from `allies.json`. */
export type ContractAllySpec = {
  allyId: string;
  displayName: string;
  textureKey: string;
  maxHp: number;
  damage: number;
  damageType: DamageType;
  moveSpeedWu: number;
  bodyRadiusWu: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  rangeWu: number;
  arcDeg: number;
  role: AllyRole;
  kit: AllyKit;
};

export type ContractAllyInstance = {
  id: string;
  allyId: string;
  displayName: string;
  sprite: Phaser.Physics.Arcade.Sprite;
  damageable: Damageable;
  spec: ContractAllySpec;
  phase: ContractAllyPhase;
  phaseMs: number;
  cooldownMs: number;
  hitThisSwing: boolean;
  facing: number;
  /** Nav-grid path to the ally's current goal. */
  nav: NavPathState;
  /** Last clear position, used by the settling rescue fallback. */
  safe: { x: number; y: number };
  /** Remaining healer pulse cooldown. */
  healCooldownMs: number;
  /** Remaining trapper snare cooldown. */
  snareCooldownMs: number;
  /** Remaining heal/snare attack playback. */
  supportActionMs: number;
  /** True when this tick's path step moved the body. */
  moving: boolean;
};

const DEATH_FADE_MS = 220;
const DEATH_TINT = 0x6d5c5c;

/** Build a contract ally's stats from its ally row and enemy template. */
export function contractAllySpec(
  def: AllyDef,
  enemy: EnemyDef,
): ContractAllySpec {
  const t = playerTuning();
  return {
    allyId: def.id,
    displayName: def.displayName,
    textureKey: enemy.textureKey,
    maxHp: Math.max(1, Math.round(enemy.hp * def.hpMul)),
    damage: enemy.damage * def.damageMul,
    damageType: enemy.damageType,
    moveSpeedWu: enemy.speedWu,
    bodyRadiusWu: enemy.bodyRadiusWu,
    windupMs: t.meleeWindupMs,
    activeMs: t.meleeActiveMs,
    recoveryMs: t.meleeRecoveryMs,
    rangeWu: t.meleeStrikeRangeWu,
    arcDeg: t.meleeArcDeg,
    role: def.role,
    kit: def.kit,
  };
}

function sheetLoaded(scene: Phaser.Scene, allyId: string): boolean {
  if (!contractAllyHasSheet(allyId)) return false;
  return (
    scene.textures?.exists(contractAllySpawnTexture(allyId, "", true)) === true
  );
}

export function createContractAlly(
  scene: Phaser.Scene,
  opts: {
    id: string;
    spec: ContractAllySpec;
    x: number;
    y: number;
  },
): ContractAllyInstance {
  const loaded = sheetLoaded(scene, opts.spec.allyId);
  const spawnTexture = contractAllySpawnTexture(
    opts.spec.allyId,
    opts.spec.textureKey,
    loaded,
  );
  const texture = loaded ? spawnTexture : enemySpriteTexture(spawnTexture);
  const display = loaded
    ? contractAllyDisplaySize()
    : enemySpriteDisplaySize(opts.spec.textureKey);
  const side = worldDisplayPx(display, scene.registry);
  const sprite = scene.physics.add
    .sprite(opts.x, opts.y, texture)
    .setDisplaySize(side, side)
    .setOrigin(0.5, loaded ? contractAllyOriginY() : 0.85)
    .setDepth(DEFENSE_RENDER_DEPTH.player - 1);
  if (loaded) {
    sprite.setFlipX?.(false);
    playContractAllyAnim(sprite, opts.spec.allyId, "idle", "s");
  }
  const body = sprite.body as Phaser.Physics.Arcade.Body | null;
  if (body) {
    body.setCircle(worldUnit(opts.spec.bodyRadiusWu, scene.registry));
    body.moves = false;
  }
  const damageable: Damageable = {
    id: opts.id,
    hp: opts.spec.maxHp,
    maxHp: opts.spec.maxHp,
    alive: true,
    team: "ally",
  };
  return {
    id: opts.id,
    allyId: opts.spec.allyId,
    displayName: opts.spec.displayName,
    sprite,
    damageable,
    spec: opts.spec,
    phase: "idle",
    phaseMs: 0,
    cooldownMs: 0,
    hitThisSwing: false,
    facing: Math.PI / 2,
    nav: createNavPathState(),
    safe: { x: opts.x, y: opts.y },
    healCooldownMs: 0,
    snareCooldownMs: 0,
    supportActionMs: 0,
    moving: false,
  };
}

/**
 * Point the contract ally toward its movement or swing direction.
 * Packed sheets pick an octant; placeholder enemy art still flips left/right.
 */
export function faceContractAlly(
  ally: ContractAllyInstance,
  dx: number,
  dy: number,
): void {
  if (dx === 0 && dy === 0) return;
  ally.facing = Math.atan2(dy, dx);
  if (sheetLoaded(ally.sprite.scene, ally.allyId)) {
    ally.sprite.setFlipX?.(false);
    return;
  }
  ally.sprite.setFlipX?.(dx < 0);
}

/** Start the attack clip used by a heal pulse or a snare set. */
export function beginContractAllySupportAction(
  ally: ContractAllyInstance,
  targetX: number,
  targetY: number,
): void {
  faceContractAlly(ally, targetX - ally.sprite.x, targetY - ally.sprite.y);
  const duration = contractAllyClipDurationMs(
    ally.sprite.scene,
    ally.allyId,
    "attack",
  );
  ally.supportActionMs = duration > 0 ? duration : 800;
}

/** Play idle, walk or attack for the ally's current facing. */
export function syncContractAllyPresentation(ally: ContractAllyInstance): void {
  if (!sheetLoaded(ally.sprite.scene, ally.allyId)) return;
  const clip = contractAllyAnimClip({
    phase: ally.phase,
    supportActionMs: ally.supportActionMs,
    moving: ally.moving,
  });
  ally.sprite.setFlipX?.(false);
  playContractAllyAnim(
    ally.sprite,
    ally.allyId,
    clip,
    contractAllyOctant(ally.facing),
  );
}

export function retireContractAlly(
  ally: ContractAllyInstance,
  fade = false,
): void {
  const sprite = ally.sprite;
  if (!fade) {
    sprite.destroy();
    return;
  }
  sprite.setTint?.(DEATH_TINT);
  const tweens = sprite.scene?.tweens;
  if (!tweens?.add) {
    sprite.destroy();
    return;
  }
  tweens.add({
    targets: sprite,
    alpha: 0,
    duration: DEATH_FADE_MS,
    onComplete: () => sprite.destroy(),
  });
}
