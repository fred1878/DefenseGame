import { playerTuning } from "../../config/player";
import Phaser from "phaser";
import type { Damageable } from "../../combat/rules/DamageSystem";
import {
  applyDamage,
  applyKitDamage,
  structureHit,
} from "../../combat/rules/DamageSystem";
import { applySpellBlastAt } from "../../combat/rules/SpellEffects";
import { applySpellOnHitEffects } from "../../combat/rules/spellOnHitEffects";
import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { playerIncomingDamageMult } from "../../combat/rules/shadowformRuntime";
import { gearNoteWeaponMiss } from "../../gear/gearRuntime";
import { spellById } from "../../content/spells";
import { spellProjectileDirectKnockback } from "../../combat/rules/spellKnockback";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { playerBodyRadiusPx } from "../../entities/entityPhysics";
import {
  enemyBlastDetonation,
  releaseProjectileSprite,
  updateEnemyProjectile,
  updateSpellProjectile,
  type EnemyProjectile,
  type EnemyProjectileBody,
  type PlayerProjectile,
} from "../../entities/Projectile";
import type { EnemyInstance } from "../../entities/Enemy";
import { clearLobberAirborneTelegraph } from "../../entities/enemyRanged/lobberCombat";
import { spawnLobberGroundImpactSmokeFx } from "../../combat/fx/LobberImpactSmokeFx";
import { stampBattlefieldDecal } from "../../combat/fx/BattlefieldDecals";
import { ICE_BOLT_SPELL_ID } from "../../content/iceFxSpells";
import {
  destroyIceBoltProjectileFx,
  finishIceBoltProjectileHit,
  syncIceBoltProjectileFx,
} from "../../combat/fx/SpellIceBoltProjectileFx";
import { showArcBombDetonationFx } from "../../combat/fx/ArcBombDetonationFx";
import {
  destroyPvfxProjectileFx,
  syncPvfxProjectileFx,
} from "../../combat/fx/SpellPvfxProjectileFx";
import { pvfxPackLoaded } from "../../content/combatPvfxAssets";
import {
  finishFireBoltProjectileHit,
  FIRE_BOLT_SPELL_ID,
} from "../../combat/fx/SpellFireBoltImpactFx";
import {
  finishLightningBoltProjectileHit,
  LIGHTNING_BOLT_SPELL_ID,
} from "../../combat/fx/SpellLightningBoltImpactFx";
import {
  finishShadowBoltProjectileHit,
  SHADOW_BOLT_SPELL_ID,
} from "../../combat/fx/SpellShadowBoltImpactFx";
import type { Player } from "../../entities/Player";
import type { NavGrid } from "../../pathfinding/grid";
import type { SolidHit } from "../../pathfinding/los";
import {
  firstSolidHitOnSegment,
  playerHasSight,
  solidBlocks,
} from "./DefenseEnemyTargets";

export type DefenseProjectileEnemyTarget = {
  id: string;
  x: number;
  y: number;
  radius: number;
  damageable: Damageable;
  sprite: Phaser.Physics.Arcade.Sprite;
  enemy: import("../../entities/Enemy").EnemyInstance;
};

/** Where an enemy shot stopped on a solid structure: cell and sample point. */
export type EnemyShotStructureHit = {
  col: number;
  row: number;
  x: number;
  y: number;
};

export type DefenseProjectileTickHost = {
  scene: Phaser.Scene;
  registry: Phaser.Data.DataManager;
  player: Player;
  playerInvulnMs: number;
  /** The night-end beat is holding a win: hits on the player are ignored. */
  playerInvulnerable?: boolean;
  projectiles: PlayerProjectile[];
  enemyProjectiles: EnemyProjectile[];
  enemyTargets: () => DefenseProjectileEnemyTarget[];
  /** Nav grid (rocks + standing solids) that stops shots; absent in tests. */
  sightGrid?: (() => NavGrid) | undefined;
  /** An enemy shot stopped on a solid structure: hurt the structure it hit. */
  onEnemyShotStructureHit?:
    | ((hit: EnemyShotStructureHit, shot: EnemyProjectile) => void)
    | undefined;
  spellDamageMult: (
    def?: import("../../content/spells").SpellDefinition,
  ) => number;
  /** Player auto-attack shot hit an enemy (lifesteal / on-hit procs). */
  onWeaponHit?: (enemyId: string, damage: number) => void;
  /** An enemy projectile hit the player (riposte window). */
  onPlayerHit?: () => void;
  wu: (atDefault2x: number) => number;
  findEnemy: (id: string) => DefenseProjectileEnemyTarget | undefined;
  enemySpellStatus: EnemySpellStatusMap;
  flashNova: (
    x: number,
    y: number,
    radius: number,
    def?: { blastTextureKey?: string },
  ) => void;
  endlessInfiniteHp?: boolean;
  findEnemyInstance?: (id: string) => EnemyInstance | undefined;
  allyBodies?: () => EnemyProjectileBody[];
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void;
  onPlayerProjectileDebuffs?: (
    debuffs: readonly import("../../combat/rules/playerDebuffs").EnemyOnHitPlayerDebuff[],
  ) => void;
};

export type DefenseProjectileTickResult = {
  projectiles: PlayerProjectile[];
  enemyProjectiles: EnemyProjectile[];
  playerInvulnMs: number;
};

/** Knockback (world px) a player-side projectile deals on hit. */
export function projectileKnockback(
  p: PlayerProjectile,
  wu: (n: number) => number,
): number {
  // Turret bolts are structures: no knockback, whatever the hero's build.
  if (p.sourceStructureId) return 0;
  // Player ranged auto-attack (no spellId) uses public/data/player.json only.
  if (!p.spellId) return wu(playerTuning().rangedKnockbackWu);
  const def = spellById(p.spellId);
  return wu(spellProjectileDirectKnockback(p.spellId, def));
}

type SpellProjectileCtx = Parameters<typeof updateSpellProjectile>[1];
type SpellProjectileDetonation = NonNullable<
  ReturnType<typeof updateSpellProjectile>["detonation"]
>;
type EnemyProjectileDetonation = NonNullable<
  EnemyProjectile["pendingDetonation"]
>;

/** Enemy-projectile loop state shared by every projectile in a frame. */
type EnemyProjectileCtx = {
  px: number;
  py: number;
  now: number;
  delta: number;
  hurtboxRadius: number;
  playerInvulnerable: boolean;
  playerInvulnMs: number;
};

/** Player spell projectiles + enemy projectiles filter loops. */
export function tickDefenseProjectiles(
  host: DefenseProjectileTickHost,
  delta: number,
): DefenseProjectileTickResult {
  const projectiles = tickPlayerProjectiles(host, delta);
  const enemy = tickEnemyProjectiles(host, delta);
  return {
    projectiles,
    enemyProjectiles: enemy.enemyProjectiles,
    playerInvulnMs: enemy.playerInvulnMs,
  };
}

function tickPlayerProjectiles(
  host: DefenseProjectileTickHost,
  delta: number,
): PlayerProjectile[] {
  const ctx: SpellProjectileCtx = {
    deltaMs: delta,
    enemies: host.enemyTargets(),
    knockbackFor: (p: PlayerProjectile) => projectileKnockback(p, host.wu),
    findEnemy: host.findEnemy,
  };
  return host.projectiles.filter((p) => stepPlayerProjectile(host, p, ctx));
}

function finishProjectileVisualsWhenShotEnds(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
  shotEnded: boolean,
): void {
  if (!shotEnded) return;
  if (
    p.spellId === FIRE_BOLT_SPELL_ID &&
    (p.pvfxFlightFx || pvfxPackLoaded(host.scene))
  ) {
    finishFireBoltProjectileHit(host.scene, p, host.registerWorldDraw);
    return;
  }
  if (p.spellId === LIGHTNING_BOLT_SPELL_ID && p.pvfxFlightFx) {
    finishLightningBoltProjectileHit(host.scene, p, host.registerWorldDraw);
    return;
  }
  if (
    p.spellId === SHADOW_BOLT_SPELL_ID &&
    (p.pvfxFlightFx || pvfxPackLoaded(host.scene))
  ) {
    finishShadowBoltProjectileHit(host.scene, p, host.registerWorldDraw);
    return;
  }
  if (p.pvfxFlightFx) destroyPvfxProjectileFx(p);
}

/** Shortest distance from a point to a segment (a fast shot's travel path). */
function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Player hits (`Projectile.ts` `findFirstHit`) use collision-body radius plus
 * `playerProjectileHitSlackPx` and, for tracking shots only, an endpoint-inside
 * fallback when a step never crosses the rim. Shield screens are separate:
 * `shieldBlocker` runs first and tests distance from the travel segment to the
 * bearer using `shield.blockRadiusWu`, not body radius — so a graze inside body
 * slack while the shield is on cooldown does not become a body hit, and a block
 * destroys the shot before `updateSpellProjectile` runs.
 *
 * A living shield bearer whose screen stops this shot, or undefined. The test
 * covers the shot's whole travel this frame: a fast bolt can step past a small
 * screen between two frames, or land a hit before the next screen check.
 * The cooldown is read here and started in `blockPlayerProjectile`, so a crowd
 * of bearers cannot lock the defence out of every shot.
 */
function shieldBlocker(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
): EnemyInstance | undefined {
  // Before the first move `prevX/prevY` are not a real position yet.
  const hasTravel = p.traveled > 0;
  const fromX = hasTravel ? p.prevX : p.sprite.x;
  const fromY = hasTravel ? p.prevY : p.sprite.y;
  for (const target of host.enemyTargets()) {
    const enemy = target.enemy;
    if (enemy.behavior !== "shieldBearer" || !enemy.damageable.alive) continue;
    const shield = enemy.combatTuning.shield;
    if (!shield) continue;
    if (enemy.behaviorExtra.shieldBlockCooldownMs > 0) continue;
    const radius = host.wu(shield.blockRadiusWu);
    if (
      distanceToSegment(
        enemy.sprite.x,
        enemy.sprite.y,
        fromX,
        fromY,
        p.sprite.x,
        p.sprite.y,
      ) <= radius
    ) {
      return enemy;
    }
  }
  return undefined;
}

/** Stop a shot on a shield screen: start its cooldown, spark, drop the shot. */
function blockPlayerProjectile(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
  blocker: EnemyInstance,
): void {
  const shield = blocker.combatTuning.shield!;
  blocker.behaviorExtra.shieldBlockCooldownMs = shield.blockCooldownMs;
  const x = p.sprite.x;
  const y = p.sprite.y;
  if (p.iceBoltFx) destroyIceBoltProjectileFx(p);
  if (p.pvfxFlightFx) destroyPvfxProjectileFx(p);
  p.sprite.destroy();
  host.flashNova(x, y, host.wu(Math.max(6, shield.blockRadiusWu)), {
    blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
  });
}

/** First solid rock or structure on the shot's path this frame, or null. */
function shotHitsSolid(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
): { hit: SolidHit | null; fromX: number; fromY: number } {
  // prevX/prevY is the spawn point before the first move, so frame one counts too.
  const fromX = p.prevX;
  const fromY = p.prevY;
  // Turret bolts are structure shots; the player cannot aim them anyway.
  if (p.sourceStructureId) return { hit: null, fromX, fromY };
  const hit = firstSolidHitOnSegment(
    host.sightGrid?.(),
    fromX,
    fromY,
    p.sprite.x,
    p.sprite.y,
  );
  return { hit, fromX, fromY };
}

/** Blast a shot leaves on the near side of the solid that stops it. */
function wallDetonation(
  p: PlayerProjectile,
  hit: SolidHit,
): SpellProjectileDetonation | undefined {
  if (p.blastRadiusWu === undefined) return undefined;
  return {
    x: hit.entryX,
    y: hit.entryY,
    radiusWu: p.blastRadiusWu,
    damage: p.damage,
    damageType: p.damageType,
  };
}

/** Keep a player shot's flight FX in sync with its sprite. */
function syncPlayerShotFlightFx(p: PlayerProjectile): void {
  if (p.spellId === ICE_BOLT_SPELL_ID && p.iceBoltFx) {
    syncIceBoltProjectileFx(p);
  } else if (p.pvfxFlightFx) {
    syncPvfxProjectileFx(p);
  }
}

/** End FX for a player shot that stops this frame. */
function finishPlayerShotFx(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
  ended: boolean,
  hitEnemyId: string | undefined,
): void {
  finishProjectileVisualsWhenShotEnds(host, p, ended);
  if (!ended || p.spellId !== ICE_BOLT_SPELL_ID || !p.iceBoltFx) return;
  if (hitEnemyId) {
    finishIceBoltProjectileHit(host.scene, p, host.registerWorldDraw);
  } else {
    destroyIceBoltProjectileFx(p);
  }
}

/** Detonate a player shot: structure bolts blast as structures. */
function detonatePlayerShot(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
  detonation: SpellProjectileDetonation,
  hitEnemyId: string | undefined,
): void {
  if (p.sourceStructureId) {
    detonateStructureShot(host, p, detonation, hitEnemyId);
  } else {
    detonatePlayerProjectile(host, p, detonation);
  }
}

/** One player-side projectile: flight FX, movement and what its hit does. */
function stepPlayerProjectile(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
  ctx: SpellProjectileCtx,
): boolean {
  const blocker = shieldBlocker(host, p);
  if (blocker) {
    blockPlayerProjectile(host, p, blocker);
    return false;
  }
  syncPlayerShotFlightFx(p);
  // A solid structure on this frame's path stops the shot there. Bodies it
  // hides from the shot's start point cannot be hit on the way.
  const wall = shotHitsSolid(host, p);
  let shotCtx = ctx;
  if (wall.hit) {
    const grid = host.sightGrid?.();
    shotCtx = {
      ...ctx,
      enemies: ctx.enemies.filter((e) =>
        playerHasSight(grid, wall.fromX, wall.fromY, e.x, e.y),
      ),
    };
  }
  const result = updateSpellProjectile(p, shotCtx);
  const wallHit = wall.hit && !result.hitEnemyId ? wall.hit : null;
  const wallStopped = wallHit !== null;
  if (wallStopped && result.alive)
    releaseProjectileSprite(host.scene, p.sprite);
  const ended = !result.alive || wallStopped;
  finishPlayerShotFx(host, p, ended, result.hitEnemyId);
  if (result.hitEnemyId) applyProjectileHit(host, p, result.hitEnemyId);
  const detonation =
    result.detonation ?? (wallHit ? wallDetonation(p, wallHit) : undefined);
  if (detonation) detonatePlayerShot(host, p, detonation, result.hitEnemyId);
  // A weapon shot that reaches max travel or a solid structure without
  // touching anything breaks the consecutive-hit chain; turret bolts and spell
  // projectiles are not weapons.
  if (ended && !result.hitEnemyId && !p.spellId && !p.sourceStructureId) {
    gearNoteWeaponMiss(host.scene.time.now);
  }
  return result.alive && !wallStopped;
}

/** Weapon auto-attack proc or spell on-hit effects for a landed shot. */
function applyProjectileHit(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
  enemyId: string,
): void {
  if (!p.spellId) {
    if (!p.sourceStructureId) host.onWeaponHit?.(enemyId, p.damage);
    return;
  }
  if (p.talentHitSourceId) return;
  const def = spellById(p.spellId);
  if (!def?.onHit) return;
  applySpellOnHitEffects(
    host.enemySpellStatus,
    enemyId,
    def.onHit,
    def.damageType ?? "fire",
    def.id,
    host.spellDamageMult(def),
  );
}

/**
 * A catapult bolt's blast: structure-sourced damage (no crit, no gear mods) to
 * every enemy in the radius except the one the bolt itself struck.
 */
function detonateStructureShot(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
  detonation: SpellProjectileDetonation,
  struckEnemyId?: string,
): void {
  const radiusPx = host.wu(detonation.radiusWu);
  const grid = host.sightGrid?.();
  for (const t of host.enemyTargets()) {
    if (t.id === struckEnemyId) continue;
    if (
      Math.hypot(t.x - detonation.x, t.y - detonation.y) - t.radius >
      radiusPx
    ) {
      continue;
    }
    // The detonation is the blast center: a wall blocks its blast.
    if (solidBlocks(grid, detonation.x, detonation.y, t.x, t.y)) continue;
    applyDamage(
      t.damageable,
      structureHit(p.damage, p.damageType, "blast", {
        sourceId: p.sourceStructureId!,
      }),
    );
  }
  // Structure shots store the blast radius in world units, unlike spell shots.
  host.flashNova(detonation.x, detonation.y, radiusPx, {
    blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
  });
}

/** Blast damage + nova flash when a player projectile detonates. */
function detonatePlayerProjectile(
  host: DefenseProjectileTickHost,
  p: PlayerProjectile,
  detonation: SpellProjectileDetonation,
): void {
  const def = spellById(p.spellId ?? "arc_bomb");
  if (!def) return;
  applySpellBlastAt(
    host.scene,
    detonation.x,
    detonation.y,
    def,
    host.enemyTargets(),
    host.spellDamageMult(def),
    host.enemySpellStatus,
    undefined,
    // The detonation is the blast center: a wall blocks its blast.
    (x0, y0, x1, y1) => solidBlocks(host.sightGrid?.(), x0, y0, x1, y1),
  );
  if (def.id === "arc_bomb") {
    // Spell projectiles store their blast radius already converted to pixels.
    showArcBombDetonationFx(
      host.scene,
      detonation.x,
      detonation.y,
      detonation.radiusWu,
      host.registerWorldDraw,
    );
  }
  host.flashNova(detonation.x, detonation.y, detonation.radiusWu, {
    blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
  });
}

function tickEnemyProjectiles(
  host: DefenseProjectileTickHost,
  delta: number,
): { enemyProjectiles: EnemyProjectile[]; playerInvulnMs: number } {
  const ctx: EnemyProjectileCtx = {
    px: host.player.sprite.x,
    py: host.player.sprite.y,
    now: host.scene.time.now,
    delta,
    hurtboxRadius: host.wu(playerBodyRadiusPx()),
    // The last-kill beat: enemy shots still in flight fly through the player.
    playerInvulnerable: host.playerInvulnerable === true,
    playerInvulnMs: host.playerInvulnMs,
  };
  const enemyProjectiles = host.enemyProjectiles.filter((p) => {
    const step = stepEnemyProjectile(host, p, ctx);
    // Hits land in list order: a later blast sees this frame's invulnerability.
    ctx.playerInvulnMs = step.playerInvulnMs;
    return step.alive;
  });
  return { enemyProjectiles, playerInvulnMs: ctx.playerInvulnMs };
}

/** First solid cell an enemy shot enters this frame, with the shot start point. */
function enemyShotWallHit(
  host: DefenseProjectileTickHost,
  p: EnemyProjectile,
): { hit: SolidHit | null; fromX: number; fromY: number } {
  // prevX/prevY is the spawn point before the first move, so frame one counts too.
  const fromX = p.prevX;
  const fromY = p.prevY;
  const hit = firstSolidHitOnSegment(
    host.sightGrid?.(),
    fromX,
    fromY,
    p.sprite.x,
    p.sprite.y,
  );
  return { hit, fromX, fromY };
}

/** Stop an enemy shot on a solid: release it, maybe detonate, report the hit. */
function applyEnemyWallStop(
  host: DefenseProjectileTickHost,
  p: EnemyProjectile,
  wallHit: SolidHit,
  alive: boolean,
): void {
  if (alive) releaseProjectileSprite(host.scene, p.sprite);
  if (p.spellBehavior === "aoe_on_hit" && p.blastRadiusWu) {
    // The shot stopped on a solid: put the blast center on the near side
    // of that solid, not at the shot's (possibly past-the-wall) end point.
    p.pendingDetonation = enemyBlastDetonation(
      p,
      p.blastRadiusWu,
      wallHit.entryX,
      wallHit.entryY,
    );
  }
  host.onEnemyShotStructureHit?.(wallHit, p);
}

/** True while Stopped Clock holds the shot; otherwise resume its flight. */
function holdFrozenEnemyShot(
  p: EnemyProjectile,
  ctx: EnemyProjectileCtx,
): boolean {
  if (p.frozenUntilMs === undefined) return false;
  if (p.frozenUntilMs > ctx.now) return true;
  (p.sprite.body as Phaser.Physics.Arcade.Body).setVelocity(
    p.frozenVx ?? 0,
    p.frozenVy ?? 0,
  );
  delete p.frozenUntilMs;
  return false;
}

/** One enemy-side projectile: frozen-shot resume, movement and detonation. */
function stepEnemyProjectile(
  host: DefenseProjectileTickHost,
  p: EnemyProjectile,
  ctx: EnemyProjectileCtx,
): { alive: boolean; playerInvulnMs: number } {
  // Stopped Clock: a frozen shot holds its place, then resumes its flight.
  if (holdFrozenEnemyShot(p, ctx)) {
    return { alive: true, playerInvulnMs: ctx.playerInvulnMs };
  }
  if (p.pvfxFlightFx) {
    syncPvfxProjectileFx(p);
  }
  // The player's hurtbox plus any risen ally: a shot can catch either.
  const rawBodies: readonly EnemyProjectileBody[] = [
    {
      x: ctx.px,
      y: ctx.py,
      radius: ctx.hurtboxRadius,
      damageable: host.player.damageable,
      sprite: host.player.sprite,
    },
    ...(host.allyBodies?.() ?? []),
  ];
  // A solid rock or structure on this frame's path stops the shot there. It
  // also hides the bodies behind it, so the shot cannot reach them.
  const wall = enemyShotWallHit(host, p);
  let shotBodies = rawBodies;
  if (wall.hit) {
    const grid = host.sightGrid?.();
    shotBodies = rawBodies.filter((b) =>
      playerHasSight(grid, wall.fromX, wall.fromY, b.x, b.y),
    );
  }
  let bodyHit = false;
  const alive = updateEnemyProjectile(
    p,
    ctx.delta,
    shotBodies,
    playerIncomingDamageMult(),
    ctx.playerInvulnerable,
    {
      onPlayerDirectHit: (debuffs) => {
        host.onPlayerHit?.();
        if (debuffs?.length) host.onPlayerProjectileDebuffs?.(debuffs);
      },
      onBodyHit: () => {
        bodyHit = true;
      },
    },
  );
  const wallHit = wall.hit && !bodyHit ? wall.hit : null;
  const wallStopped = wallHit !== null;
  if (wallHit) applyEnemyWallStop(host, p, wallHit, alive);
  const ended = !alive || wallStopped;
  if (ended && p.sourceEnemyId && p.blastRadiusWu !== undefined) {
    const owner = host.findEnemyInstance?.(p.sourceEnemyId);
    if (owner) clearLobberAirborneTelegraph(owner);
  }
  if (ended && p.pvfxFlightFx) {
    destroyPvfxProjectileFx(p);
  }
  const det = p.pendingDetonation;
  const playerInvulnMs =
    ended && det
      ? resolveEnemyDetonation(host, p, det, ctx)
      : ctx.playerInvulnMs;
  return { alive: alive && !wallStopped, playerInvulnMs };
}

/** Ground blast of a spent enemy shot: player damage, then the impact FX. */
function resolveEnemyDetonation(
  host: DefenseProjectileTickHost,
  p: EnemyProjectile,
  det: EnemyProjectileDetonation,
  ctx: EnemyProjectileCtx,
): number {
  const blastR = host.wu(det.radiusWu);
  const inBlast =
    Phaser.Math.Distance.Between(ctx.px, ctx.py, det.x, det.y) <=
    blastR + ctx.hurtboxRadius;
  // The blast is occluded from its own center: a solid rock or structure
  // between the detonation and the player gives cover.
  const behindCover = solidBlocks(
    host.sightGrid?.(),
    det.x,
    det.y,
    ctx.px,
    ctx.py,
  );
  let playerInvulnMs = ctx.playerInvulnMs;
  if (inBlast && !behindCover && playerDamageApplies(host, ctx)) {
    const scale =
      (p as EnemyProjectile & { lobDamageScale?: number }).lobDamageScale ?? 1;
    applyKitDamage(
      host.player.damageable,
      det.damage * scale * playerIncomingDamageMult(),
      det.damageType,
      det.attackerCrit,
      p.sourceEnemyId,
    );
    host.onPlayerHit?.();
    playerInvulnMs = playerTuning().playerHitInvulnMs;
  }
  spawnDetonationFx(host, p, det, blastR);
  return playerInvulnMs;
}

/** The player can take this blast at all (invuln, god mode, endless HP). */
function playerDamageApplies(
  host: DefenseProjectileTickHost,
  ctx: EnemyProjectileCtx,
): boolean {
  return (
    !ctx.playerInvulnerable &&
    ctx.playerInvulnMs <= 0 &&
    !host.endlessInfiniteHp &&
    !host.registry.get("e2eGodMode") &&
    host.player.damageable.alive
  );
}

function spawnDetonationFx(
  host: DefenseProjectileTickHost,
  p: EnemyProjectile,
  det: EnemyProjectileDetonation,
  blastR: number,
): void {
  const source = p.sourceEnemyId
    ? host.findEnemyInstance?.(p.sourceEnemyId)
    : undefined;
  if (source?.behavior === "lobber") {
    const lobTune = source.combatTuning.lobber;
    if (!lobTune) {
      throw new Error(
        `Lobber detonation missing combatTuning.lobber for ${source.defId}`,
      );
    }
    spawnLobberGroundImpactSmokeFx(
      host.scene,
      det.x,
      det.y,
      lobTune.blastRadiusWu,
      lobTune.impactVfxBlastMul,
      host.registerWorldDraw,
    );
  }
  // A spent area shot always scars the ground, hit or miss.
  stampBattlefieldDecal(host.scene, det.x, det.y, blastR);
  host.flashNova(det.x, det.y, blastR, {
    blastTextureKey: COMBAT_FX_TEXTURE.spellShockwave,
  });
}
