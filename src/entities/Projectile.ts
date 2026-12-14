import { tuning } from "../tuning/gameTuning";
import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../config";
import { COMBAT_FX_TEXTURE, SPRITE_DISPLAY } from "../content/assets";
import { worldDisplayPx } from "../config/worldScale";
import type { Damageable, DamageType } from "../combat/rules/DamageSystem";
import {
  applyDamage,
  enemyHit,
  playerSpellHit,
  playerTalentHit,
  playerWeaponHit,
  structureHit,
} from "../combat/rules/DamageSystem";
import type { EnemyOnHitPlayerDebuff } from "../combat/rules/playerDebuffs";
import type { EnemyCritStats } from "../core/enemyTuning";
import { segmentFirstCircleHitT } from "../combat/rules/Hitbox";
import { applyKnockbackFrom } from "../combat/rules/Knockback";
import {
  applyEnemyKnockbackFrom,
  type EnemyKnockbackCarrier,
} from "../combat/rules/enemyKnockback";
import type { IceBoltProjectileFxState } from "../combat/fx/SpellIceBoltProjectileFx";
import type { PvfxProjectileFxState } from "../combat/fx/SpellPvfxProjectileFx";
import { projectileTextureRotationOffset } from "../content/combatPvfxAssets";
import {
  acquireProjectileSprite,
  releaseProjectileSprite,
} from "./projectilePool";

export {
  destroyProjectilePool,
  releaseProjectileSprite,
} from "./projectilePool";

/** Source art faces upper-right at rotation 0. */
const FIRE_BOLT_ROT_OFFSET = Math.PI / 4;
const STONE_THROW_ROT_OFFSET = 0;

export type SpellProjectileBehavior =
  | "default"
  | "pierce"
  | "aoe_on_hit"
  | "tracking";

export type PlayerProjectile = {
  id: string;
  sprite: Phaser.Physics.Arcade.Sprite;
  damage: number;
  damageType: DamageType;
  maxTravel: number;
  traveled: number;
  prevX: number;
  prevY: number;
  spellBehavior?: SpellProjectileBehavior;
  /** World-units blast on detonate (arc bomb). */
  blastRadiusWu?: number;
  pierceRemaining?: number;
  trackEnemyId?: string | null;
  damagedEnemyIds?: Set<string>;
  spellId?: string;
  /**
   * Talent proc bolts (Deathless): same flight and knockback as `spellId`, but
   * damage is talent-sourced and spell on-hit riders are skipped.
   */
  talentHitSourceId?: string;
  pendingDetonation?: ProjectileDetonation;
  /** Owning enemy when spawned from `DefenseEnemyTick`. */
  sourceEnemyId?: string;
  /** Crit stats of the enemy kit that fired it; player shots leave it unset. */
  attackerCrit?: EnemyCritStats;
  /** Debuffs the firing enemy kit applies when this bolt hits the player. */
  onHitPlayerDebuffs?: EnemyOnHitPlayerDebuff[];
  /** Owning Fortify turret (uid): damage source "structure", no on-hit procs. */
  sourceStructureId?: string;
  /** Ice Effect 01 travel overlay for `ice_bolt`. */
  iceBoltFx?: IceBoltProjectileFxState | undefined;
  /** PVFX Foundry seamless flight loop overlay. */
  pvfxFlightFx?: PvfxProjectileFxState | undefined;
  /** Committed lob landing (blast center) while in flight. */
  lobAimX?: number;
  lobAimY?: number;
  /**
   * Travel angle of the last live frame. Impact FX read it after the hit
   * despawns the sprite, when `body.stop()` has already zeroed the velocity.
   */
  travelAngleRad?: number;
  /** Stopped Clock: the shot holds still until this clock (scene-owned). */
  frozenUntilMs?: number;
  frozenVx?: number;
  frozenVy?: number;
};

export type ProjectileDetonation = {
  x: number;
  y: number;
  radiusWu: number;
  damage: number;
  damageType: DamageType;
  /** Carried from the shot so the blast can crit like a direct hit. */
  attackerCrit?: EnemyCritStats;
};

/** MobileRPG atlas projectile slices only (never `fx_fire_bolt`). */
const SPELL_BOLT_TEXTURES = new Set<string>([
  COMBAT_FX_TEXTURE.spellFireBolt,
  COMBAT_FX_TEXTURE.spellIceBolt,
  COMBAT_FX_TEXTURE.spellLightningBolt,
  COMBAT_FX_TEXTURE.spellWaterBolt,
  COMBAT_FX_TEXTURE.spellArcBomb,
]);

function projectileRotOffset(textureKey: string): number {
  const pvfx = projectileTextureRotationOffset(textureKey);
  if (pvfx !== undefined) return pvfx;
  return SPELL_BOLT_TEXTURES.has(textureKey)
    ? FIRE_BOLT_ROT_OFFSET
    : STONE_THROW_ROT_OFFSET;
}

/** Points the sprite along its velocity and returns that travel angle. */
function aimProjectileSprite(
  sprite: Phaser.Physics.Arcade.Sprite,
  textureKey: string,
): number {
  const body = sprite.body as Phaser.Physics.Arcade.Body;
  const angle = Math.atan2(body.velocity.y, body.velocity.x);
  sprite.setRotation(angle + projectileRotOffset(textureKey));
  return angle;
}

function despawnProjectileSprite(sprite: Phaser.Physics.Arcade.Sprite): void {
  releaseProjectileSprite(sprite.scene, sprite);
}

export function spawnPlayerProjectile(
  scene: Phaser.Scene,
  x: number,
  y: number,
  angleRad: number,
  speed: number,
  damage: number,
  maxTravel: number,
  id: string,
  textureKey: string = COMBAT_FX_TEXTURE.stoneThrow,
  damageType: DamageType,
): PlayerProjectile {
  const base = SPELL_BOLT_TEXTURES.has(textureKey)
    ? SPRITE_DISPLAY.fireBolt
    : SPRITE_DISPLAY.stoneThrow;
  const display = worldDisplayPx(base, scene.registry);
  const circleR = worldDisplayPx(4, scene.registry) / 2;
  const sprite = acquireProjectileSprite(
    scene,
    x,
    y,
    textureKey,
    display,
    circleR,
    DEFENSE_RENDER_DEPTH.projectile,
  );
  const vx = Math.cos(angleRad) * speed;
  const vy = Math.sin(angleRad) * speed;
  sprite.setVelocity(vx, vy);
  sprite.setRotation(angleRad + projectileRotOffset(textureKey));
  return {
    id,
    sprite,
    damage,
    damageType,
    maxTravel,
    traveled: 0,
    prevX: x,
    prevY: y,
    spellBehavior: "default",
    damagedEnemyIds: new Set<string>(),
  };
}

function steerProjectileToward(
  projectile: PlayerProjectile,
  tx: number,
  ty: number,
  speed: number,
): void {
  const sprite = projectile.sprite;
  const angle = Math.atan2(ty - sprite.y, tx - sprite.x);
  const body = sprite.body as Phaser.Physics.Arcade.Body;
  body.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
  sprite.setRotation(angle + projectileRotOffset(sprite.texture.key));
}

export type ProjectileHitUpdate = {
  alive: boolean;
  hitEnemyId?: string | undefined;
};

export function updateProjectile(
  projectile: PlayerProjectile,
  deltaMs: number,
  enemies: Array<{
    id: string;
    x: number;
    y: number;
    radius: number;
    damageable: Damageable;
    sprite: Phaser.Physics.Arcade.Sprite;
    enemy: EnemyKnockbackCarrier;
  }>,
  knockback: number,
): ProjectileHitUpdate {
  if (!projectile.sprite.active) return { alive: false };

  const x0 = projectile.prevX;
  const y0 = projectile.prevY;
  const x1 = projectile.sprite.x;
  const y1 = projectile.sprite.y;

  projectile.travelAngleRad = aimProjectileSprite(
    projectile.sprite,
    projectile.sprite.texture.key,
  );

  const seg = { x0, y0, x1, y1 };
  const hit = findFirstHit(
    enemies,
    seg,
    projectile.damagedEnemyIds,
    projectile,
  );
  if (hit) {
    const hitEnemyId = hitProjectileTarget(projectile, hit, seg, knockback);
    const behavior = projectile.spellBehavior ?? "default";
    if (behavior === "pierce") {
      return pierceProjectile(projectile, hitEnemyId, x1, y1);
    }
    if (behavior === "aoe_on_hit") detonateProjectile(projectile);
    despawnProjectileSprite(projectile.sprite);
    return { alive: false, hitEnemyId };
  }

  const body = projectile.sprite.body as Phaser.Physics.Arcade.Body;
  const dist = Math.hypot(body.velocity.x, body.velocity.y) * (deltaMs / 1000);
  projectile.traveled += dist;
  projectile.prevX = x1;
  projectile.prevY = y1;

  if (projectile.traveled >= projectile.maxTravel) {
    if (projectile.spellBehavior === "aoe_on_hit") {
      detonateProjectile(projectile);
    }
    despawnProjectileSprite(projectile.sprite);
    return { alive: false };
  }

  return { alive: true };
}

type ProjectileTarget = {
  id: string;
  x: number;
  y: number;
  radius: number;
  damageable: Damageable;
  sprite: Phaser.Physics.Arcade.Sprite;
  enemy: EnemyKnockbackCarrier;
};

type ProjectileSegment = { x0: number; y0: number; x1: number; y1: number };

/** First enemy the step's segment touches, with its normalised hit time. */
function findFirstHit(
  enemies: ProjectileTarget[],
  seg: ProjectileSegment,
  skipIds: Set<string> | undefined,
  projectile: PlayerProjectile,
): { target: ProjectileTarget; t: number } | null {
  const slack = tuning("gameplay").combat.playerProjectileHitSlackPx;
  const tracking = projectile.spellBehavior === "tracking";
  let best: { target: ProjectileTarget; t: number } | null = null;
  for (const e of enemies) {
    if (!e.damageable.alive || skipIds?.has(e.id)) continue;
    const hitR = e.radius + slack;
    const t = segmentFirstCircleHitT(
      seg.x0,
      seg.y0,
      seg.x1,
      seg.y1,
      e.x,
      e.y,
      hitR,
    );
    const insideEnd = Math.hypot(seg.x1 - e.x, seg.y1 - e.y) <= hitR;
    // Tracking only: homing can orbit inside the hurtbox without crossing the rim.
    const resolved = t ?? (tracking && insideEnd ? 1 : null);
    if (resolved === null) continue;
    if (!best || resolved < best.t) best = { target: e, t: resolved };
  }
  return best;
}

/** Damage the hit enemy once per projectile; returns the id it hit. */
function hitProjectileTarget(
  projectile: PlayerProjectile,
  hit: { target: ProjectileTarget; t: number },
  seg: ProjectileSegment,
  knockback: number,
): string | undefined {
  const behavior = projectile.spellBehavior ?? "default";
  const damaged = projectile.damagedEnemyIds ?? new Set<string>();
  let hitEnemyId: string | undefined;
  if (!damaged.has(hit.target.id)) {
    damaged.add(hit.target.id);
    hitEnemyId = hit.target.id;
    applyDamage(
      hit.target.damageable,
      projectile.sourceStructureId
        ? structureHit(projectile.damage, projectile.damageType, "projectile", {
            sourceId: projectile.sourceStructureId,
          })
        : projectile.talentHitSourceId
          ? playerTalentHit(
              projectile.damage,
              projectile.damageType,
              "projectile",
              { sourceId: projectile.talentHitSourceId },
            )
          : projectile.spellId
            ? playerSpellHit(
                projectile.damage,
                projectile.damageType,
                "projectile",
                { sourceId: projectile.spellId },
              )
            : playerWeaponHit(
                projectile.damage,
                projectile.damageType,
                "projectile",
              ),
    );
    if (behavior !== "aoe_on_hit") {
      // Push away from where the projectile struck, not from where it ended
      // the step (a fast shot can overshoot the target within one frame).
      applyEnemyKnockbackFrom(
        hit.target.enemy,
        seg.x0 + (seg.x1 - seg.x0) * hit.t,
        seg.y0 + (seg.y1 - seg.y0) * hit.t,
        knockback,
      );
    }
  }
  projectile.damagedEnemyIds = damaged;
  return hitEnemyId;
}

/** Pierce flies on with one fewer target (or lands when its pierces run out). */
function pierceProjectile(
  projectile: PlayerProjectile,
  hitEnemyId: string | undefined,
  x1: number,
  y1: number,
): ProjectileHitUpdate {
  if (projectile.pierceRemaining !== undefined) {
    if (projectile.pierceRemaining <= 0) {
      despawnProjectileSprite(projectile.sprite);
      return { alive: false, hitEnemyId };
    }
    projectile.pierceRemaining -= 1;
  }
  projectile.prevX = x1;
  projectile.prevY = y1;
  return { alive: true, hitEnemyId };
}

/** A body an enemy shot can physically reach: the player or a risen ally. */
export type EnemyProjectileBody = {
  x: number;
  y: number;
  radius: number;
  damageable: Damageable;
  sprite: Phaser.Physics.Arcade.Sprite;
};

/** Queue the ground blast a lob / arc bomb leaves where it stops. */
function detonateProjectile(projectile: PlayerProjectile): void {
  if (!projectile.blastRadiusWu) return;
  projectile.pendingDetonation = {
    x: projectile.sprite.x,
    y: projectile.sprite.y,
    radiusWu: projectile.blastRadiusWu,
    damage: projectile.damage,
    damageType: projectile.damageType,
  };
}

export type SpellProjectileUpdateContext = {
  deltaMs: number;
  enemies: Array<{
    id: string;
    x: number;
    y: number;
    radius: number;
    damageable: Damageable;
    sprite: Phaser.Physics.Arcade.Sprite;
    enemy: EnemyKnockbackCarrier;
  }>;
  knockbackFor: (projectile: PlayerProjectile) => number;
  findEnemy: (id: string) =>
    | {
        id: string;
        x: number;
        y: number;
        damageable: Damageable;
        sprite: Phaser.Physics.Arcade.Sprite;
        enemy: EnemyKnockbackCarrier;
      }
    | undefined;
};

/** Tracking steer + default hit logic; returns optional ground detonation. */
export function updateSpellProjectile(
  projectile: PlayerProjectile,
  ctx: SpellProjectileUpdateContext,
): {
  alive: boolean;
  detonation?: ProjectileDetonation | undefined;
  hitEnemyId?: string | undefined;
} {
  if (projectile.spellBehavior === "tracking" && projectile.trackEnemyId) {
    const target = ctx.findEnemy(projectile.trackEnemyId);
    if (target?.damageable.alive) {
      const body = projectile.sprite.body as Phaser.Physics.Arcade.Body;
      const speed = Math.hypot(body.velocity.x, body.velocity.y) || 420;
      steerProjectileToward(projectile, target.x, target.y, speed);
    }
  }

  const hit = updateProjectile(
    projectile,
    ctx.deltaMs,
    ctx.enemies,
    ctx.knockbackFor(projectile),
  );
  const detonation = !hit.alive ? projectile.pendingDetonation : undefined;
  return { alive: hit.alive, detonation, hitEnemyId: hit.hitEnemyId };
}

export type EnemyProjectile = PlayerProjectile;

export function spawnEnemyProjectile(
  scene: Phaser.Scene,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  speed: number,
  damage: number,
  maxTravel: number,
  id: string,
  damageType: DamageType = "impact",
  textureKey: string = COMBAT_FX_TEXTURE.stoneThrow,
): EnemyProjectile {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  return spawnPlayerProjectile(
    scene,
    fromX,
    fromY,
    angle,
    speed,
    damage,
    maxTravel,
    id,
    textureKey,
    damageType,
  );
}

/** Arcing lob that detonates on impact / max travel (ground AoE, not hitscan). */
export function spawnEnemyLobProjectile(
  scene: Phaser.Scene,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  speed: number,
  damage: number,
  blastRadiusWu: number,
  id: string,
  textureKey: string = COMBAT_FX_TEXTURE.stoneThrow,
): EnemyProjectile {
  const dist = Math.hypot(toX - fromX, toY - fromY);
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const lob = tuning("gameplay").combat;
  const proj = spawnPlayerProjectile(
    scene,
    fromX,
    fromY,
    angle,
    speed,
    damage,
    Math.max(dist + lob.lobOvershootPx, lob.lobMinTravelPx),
    id,
    textureKey,
    "impact",
  );
  proj.spellBehavior = "aoe_on_hit";
  proj.blastRadiusWu = blastRadiusWu;
  proj.lobAimX = toX;
  proj.lobAimY = toY;
  return proj;
}

/** Arcade circle radius for stone/bolt projectiles (matches `setCircle` in spawn). */
export function projectileArcadeRadiusPx(
  registry: Phaser.Data.DataManager,
): number {
  return worldDisplayPx(4, registry) / 2;
}

/** Segment-vs-player hit test uses player body radius + this slack. */
/** Extra px on the player hurt radius for enemy projectiles (`gameplay.json` combat). */
function enemyProjectilePlayerHitSlackPx(): number {
  return tuning("gameplay").combat.enemyProjectileHitSlackPx;
}

/** The blast an enemy shot leaves where it lands; its kit's crit rides along. */
function enemyBlastDetonation(
  projectile: EnemyProjectile,
  radiusWu: number,
): ProjectileDetonation {
  return {
    x: projectile.sprite.x,
    y: projectile.sprite.y,
    radiusWu,
    damage: projectile.damage,
    damageType: projectile.damageType,
    ...(projectile.attackerCrit
      ? { attackerCrit: projectile.attackerCrit }
      : {}),
  };
}

/**
 * The nearest body a shot's step reaches, or null when it flies clear. A shot
 * is aimed at the player or a targetable zombie, but it hits whatever body its
 * step reaches first: a wraith standing in the way intercepts it.
 */
function firstBodyHit(
  bodies: readonly EnemyProjectileBody[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  invulnerable: boolean,
): { body: EnemyProjectileBody; t: number } | null {
  let hit: { body: EnemyProjectileBody; t: number } | null = null;
  const slack = enemyProjectilePlayerHitSlackPx();
  for (const body of bodies) {
    if (!body.damageable.alive) continue;
    if (body.damageable.team === "player" && invulnerable) continue;
    const t = segmentFirstCircleHitT(
      x0,
      y0,
      x1,
      y1,
      body.x,
      body.y,
      body.radius + slack,
    );
    if (t === null) continue;
    if (!hit || t < hit.t) hit = { body, t };
  }
  return hit;
}

export type EnemyProjectilePlayerHitHooks = {
  onPlayerDirectHit?: (
    debuffs: readonly EnemyOnHitPlayerDebuff[] | undefined,
  ) => void;
};

export function updateEnemyProjectile(
  projectile: EnemyProjectile,
  deltaMs: number,
  bodies: readonly EnemyProjectileBody[],
  knockback: number,
  incomingDamageMult = 1,
  /** The player cannot be hurt (win-screen hold): shots fly straight past. */
  invulnerable = false,
  hooks?: EnemyProjectilePlayerHitHooks,
): boolean {
  if (!projectile.sprite.active) return false;

  const x0 = projectile.prevX;
  const y0 = projectile.prevY;
  const x1 = projectile.sprite.x;
  const y1 = projectile.sprite.y;

  projectile.travelAngleRad = aimProjectileSprite(
    projectile.sprite,
    projectile.sprite.texture.key,
  );

  const hit = firstBodyHit(bodies, x0, y0, x1, y1, invulnerable);
  if (hit) {
    const hitBody = hit.body;
    const hitT = hit.t;
    const isPlayer = hitBody.damageable.team === "player";
    if (projectile.spellBehavior === "aoe_on_hit" && projectile.blastRadiusWu) {
      projectile.pendingDetonation = enemyBlastDetonation(
        projectile,
        projectile.blastRadiusWu,
      );
    } else {
      applyDamage(
        hitBody.damageable,
        enemyHit(
          projectile.damage * (isPlayer ? incomingDamageMult : 1),
          projectile.damageType,
          "weapon",
          "projectile",
          {
            attackerCrit: projectile.attackerCrit,
            ...(projectile.sourceEnemyId !== undefined
              ? { sourceEnemyId: projectile.sourceEnemyId }
              : {}),
          },
        ),
      );
      // Push away from the impact point on this step's path (see enemy hits).
      // A risen body is moved by its controller, so only the player is pushed.
      if (isPlayer) {
        applyKnockbackFrom(
          hitBody.sprite,
          x0 + (x1 - x0) * hitT,
          y0 + (y1 - y0) * hitT,
          knockback,
        );
        hooks?.onPlayerDirectHit?.(projectile.onHitPlayerDebuffs);
      }
    }
    despawnProjectileSprite(projectile.sprite);
    return false;
  }

  const body = projectile.sprite.body as Phaser.Physics.Arcade.Body;
  const dist = Math.hypot(body.velocity.x, body.velocity.y) * (deltaMs / 1000);
  projectile.traveled += dist;
  projectile.prevX = x1;
  projectile.prevY = y1;

  if (projectile.traveled >= projectile.maxTravel) {
    if (projectile.spellBehavior === "aoe_on_hit" && projectile.blastRadiusWu) {
      projectile.pendingDetonation = enemyBlastDetonation(
        projectile,
        projectile.blastRadiusWu,
      );
    }
    despawnProjectileSprite(projectile.sprite);
    return false;
  }

  return true;
}
