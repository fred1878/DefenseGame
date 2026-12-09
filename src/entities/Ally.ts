import type Phaser from "phaser";
import { createEnemyNav, type EnemyNavState } from "../ai/brainShared";
import { DEFENSE_RENDER_DEPTH } from "../config";
import {
  allyTextureKey,
  SPRITE_DISPLAY,
  type PlayerCardinal,
} from "../content/assets";
import type { Damageable } from "../combat/rules/DamageSystem";
import { worldDisplayPx, worldUnit } from "../config/worldScale";
import { cardinalFromDelta } from "./playerFacing";

/** Bone Choir's two risen bodies. */
export type AllyKind = "zombie" | "wraith";

export type AllyPhase = "idle" | "windup" | "active" | "recovery";

/**
 * Everything one ally fights with. Built once per summon from the player's
 * stats and the learned talents, so the zombie can read half of a melee stat
 * and the wraith all of it.
 */
export type AllySpec = {
  kind: AllyKind;
  maxHp: number;
  /** Flat armour; the shared armour curve turns it into a damage share. */
  armour: number;
  /** Flat damage removed after armour. */
  flatReduction: number;
  damage: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  rangeWu: number;
  arcDeg: number;
  moveSpeedWu: number;
  critChancePct: number;
  critDamagePct: number;
  lifeStealPct: number;
  /** Extra frost damage as a share of each melee hit (The Choir). */
  frostRiderPct: number;
};

export type AllyInstance = {
  id: string;
  kind: AllyKind;
  sprite: Phaser.Physics.Arcade.Sprite;
  damageable: Damageable;
  spec: AllySpec;
  phase: AllyPhase;
  phaseMs: number;
  /** Rest between swings, in ms. */
  cooldownMs: number;
  /** The active frame of this swing already landed. */
  hitThisSwing: boolean;
  /** Wraith: the enemy the player last damaged, held until it dies. */
  holdId: string | null;
  /** Wraith: ms the held enemy has stayed beyond the player's leash. */
  holdAwayMs: number;
  /** Last position this body stood clear: the settle's rescue fallback. */
  safe: { x: number; y: number };
  /** Zombie: nav-grid path to its current goal (the wraith flies straight). */
  nav: EnemyNavState;
  facing: number;
  cardinal: PlayerCardinal;
  /** Fractional lifesteal carried between swings. */
  lifeStealCarry: number;
  /** HUD: show leash-recall until the body finishes the pull home. */
  leashRecallHud: boolean;
};

/** Ally body radius in world units at the default 2× scale. */
export const ALLY_BODY_RADIUS_WU = 16;

export function createAlly(
  scene: Phaser.Scene,
  opts: {
    id: string;
    kind: AllyKind;
    spec: AllySpec;
    x: number;
    y: number;
  },
): AllyInstance {
  const side = worldDisplayPx(SPRITE_DISPLAY.ally, scene.registry);
  const sprite = scene.physics.add
    .sprite(opts.x, opts.y, allyTextureKey(opts.kind, "s"))
    .setDisplaySize(side, side)
    .setOrigin(0.5, 0.85)
    // Below the hero: a wraith standing beside the player must not hide it.
    .setDepth(DEFENSE_RENDER_DEPTH.player - 1);
  // The controller owns movement, so the body is inert: it exists only so the
  // sprite is an Arcade sprite enemy shots can address. No collider is added;
  // overlap with other bodies is resolved by the ally controller instead (see
  // `allyBodySeparation`).
  if (opts.kind === "wraith") sprite.setTint(0xc9b6ff);
  const body = sprite.body as Phaser.Physics.Arcade.Body | null;
  if (body) {
    body.setCircle(worldUnit(ALLY_BODY_RADIUS_WU, scene.registry));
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
    kind: opts.kind,
    sprite,
    damageable,
    spec: opts.spec,
    phase: "idle",
    phaseMs: 0,
    cooldownMs: 0,
    hitThisSwing: false,
    holdId: null,
    holdAwayMs: 0,
    safe: { x: opts.x, y: opts.y },
    nav: createEnemyNav(),
    facing: Math.PI / 2,
    cardinal: "s",
    lifeStealCarry: 0,
    leashRecallHud: false,
  };
}

export function allyKindDisplayName(kind: AllyKind): string {
  return kind === "wraith" ? "Wraith" : "Zombie";
}

/** Point the sprite's card art the way it is moving or swinging. */
export function faceAlly(ally: AllyInstance, dx: number, dy: number): void {
  if (dx === 0 && dy === 0) return;
  ally.facing = Math.atan2(dy, dx);
  const card = cardinalFromDelta(dx, dy) ?? ally.cardinal;
  if (card !== ally.cardinal) {
    ally.cardinal = card;
    ally.sprite.setTexture(allyTextureKey(ally.kind, card));
  }
}

export function retireAlly(ally: AllyInstance): void {
  ally.sprite.destroy();
}
