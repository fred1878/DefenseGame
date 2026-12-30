import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../config";
import { playerTuning } from "../config/player";
import { worldDisplayPx, worldUnit } from "../config/worldScale";
import {
  contractAllyDisplaySize,
  contractAllySpawnTexture,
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
};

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

export function createContractAlly(
  scene: Phaser.Scene,
  opts: {
    id: string;
    spec: ContractAllySpec;
    x: number;
    y: number;
  },
): ContractAllyInstance {
  const spawnTexture = contractAllySpawnTexture(
    opts.spec.allyId,
    opts.spec.textureKey,
  );
  const side = worldDisplayPx(
    contractAllyDisplaySize(
      opts.spec.allyId,
      enemySpriteDisplaySize(opts.spec.textureKey),
    ),
    scene.registry,
  );
  const sprite = scene.physics.add
    .sprite(opts.x, opts.y, enemySpriteTexture(spawnTexture))
    .setDisplaySize(side, side)
    .setOrigin(0.5, 0.85)
    .setDepth(DEFENSE_RENDER_DEPTH.player - 1);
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
  };
}

/**
 * Point the contract ally toward its movement or swing direction.
 * `ally.facing` is the 8-dir source; once `contractAllyFacingTexture` has a
 * sheet, swap the sprite here instead of flipping.
 */
export function faceContractAlly(
  ally: ContractAllyInstance,
  dx: number,
  dy: number,
): void {
  if (dx === 0 && dy === 0) return;
  ally.facing = Math.atan2(dy, dx);
  ally.sprite.setFlipX?.(dx < 0);
}

export function retireContractAlly(ally: ContractAllyInstance): void {
  ally.sprite.destroy();
}
