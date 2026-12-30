import { playerTuning } from "../../config/player";
import { tuning } from "../../tuning/gameTuning";
import type Phaser from "phaser";
import { runCombatTickOrder } from "../../combat/combatTickOrder";
import {
  shadowformActive,
  shadowformMoveSpeedMultiplier,
} from "../../combat/rules/shadowform";
import {
  playerStatusMoveSpeedMult,
  tickPlayerStatus,
} from "../../combat/rules/playerStatusRuntime";
import { applyPlayerDebuffsFromList } from "./defensePlayerDebuffs";
import { wallCombatPoint } from "../../ai/brainShared";
import {
  gearNotePlayerMotion,
  gearSetTalentArmourBonus,
  gearSetTalentAttackSpeedPct,
  gearSetWallProximity,
  gearTick,
  gearWallbondRangeWu,
  setGearSpellArmourBonus,
} from "../../gear/gearRuntime";
import {
  clampPlayerOffWall,
  playerBodyRadiusPx,
} from "../../entities/entityPhysics";
import { meleeKnockbackWuForFrame } from "../../e2e/meleeKnockbackOverride";
import { e2eWallHpOverride } from "../../e2e/wallHpOverride";
import type { EnemyInstance } from "../../entities/Enemy";
import type { NavGrid } from "../../pathfinding/grid";
import type { DefenseRunState } from "./DefenseRunState";
import type { DefensePlayerCombat } from "./DefensePlayerCombat";
import type { DefenseSpellDirector } from "./DefenseSpellDirector";
import { syncShadowformRuntime } from "./DefenseSceneLifecycle";
import { syncFrostArmorDefenseClock } from "./frostArmorDefense";
import { tickDefenseProjectiles } from "./DefenseProjectileTick";
import { tickDefenseEnemies } from "./DefenseEnemyTick";
import { playerHasSight } from "./DefenseEnemyTargets";
import { defenseHalfHeight } from "../../config/defense";
import { syncFootDepth } from "../../world/worldDepth";
import { ALLY_BODY_RADIUS_WU } from "../../entities/Ally";
import type { AllyInstance } from "../../entities/Ally";
import {
  applyDamage,
  playerSpellHit,
  type Damageable,
} from "../../combat/rules/DamageSystem";
import { tickDefenseSpellWorld } from "./DefenseSpellWorldTick";
import {
  lightningShieldAnswers,
  lightningShieldArmourBonus,
} from "../../combat/rules/lightningShield";
import { playLightningBoltImpactFx } from "../../combat/fx/SpellLightningBoltImpactFx";
import { tickCrushingBlows } from "./talentWeaponHits";
import { syncWallBandDamage } from "./WallBandArt";
import type { EnemyTarget } from "./DefenseEnemyTargets";
import { spawnWallImpactFx } from "../../combat/fx/ImpactDebrisFx";
import {
  critHastePct,
  critMoveSpeedPct,
  crushingBlowKnockbackMul,
  deathlessShadowformMoveSpeedPct,
  meleeHastePct,
  meleeHitMultiplier,
  movingSpeedMult,
  notePlayerHit,
  noteTalentCastPhase,
  noteTalentMovement,
  noteTalentShadowform,
  talentLiveArmour,
  talentNightTick,
} from "../../talents/talentCombat";
import { chorusAttackSpeedPct } from "../../talents/talentBoneChoir";
import { coinHeadsBuffPct } from "../../talents/talentCoin";

function boneWallBodies(run: DefenseRunState) {
  return (run.allies?.boneWalls.living() ?? []).map((wall) => ({
    id: wall.id,
    x: wall.x,
    y: wall.y,
    radius: wall.radius,
    damageable: wall.damageable,
    sprite: wall.sprite,
  }));
}

/** A risen body as the enemy tick sees it (id, position, hurt radius). */
function allyBody(
  ally: AllyInstance,
  radius: number,
): {
  id: string;
  x: number;
  y: number;
  radius: number;
  damageable: Damageable;
} {
  return {
    id: ally.id,
    x: ally.sprite.x,
    y: ally.sprite.y,
    radius,
    damageable: ally.damageable,
  };
}

/** Scene services the per-frame combat ticks read (bound once in `create`). */
export type DefenseFrameHost = {
  scene: Phaser.Scene;
  run: DefenseRunState;
  combat: DefensePlayerCombat;
  spellDirector: DefenseSpellDirector;
  navGrid: () => NavGrid;
  wu: (atDefault2x: number) => number;
  onWeaponHit: (
    enemyId: string,
    damage: number,
    source: "melee" | "ranged",
  ) => void;
  /** The frame's melee swing caught at least one body (once per swing). */
  onMeleeSwingLanded: () => void;
  enemyTarget: (e: EnemyInstance) => EnemyTarget;
  enemyTargets: () => EnemyTarget[];
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/** Move the body and face a locked melee target when the combat rules ask. */
function movePlayerFromStick(
  h: DefenseFrameHost,
  dir: { x: number; y: number },
  speed: number,
): void {
  const lockMeleeAim = h.combat.shouldLockMeleeAimFacing();
  h.run.player.setVelocityFromStick(dir.x, dir.y, speed, { lockMeleeAim });
  if (!lockMeleeAim) return;
  const target = h.run.targeting.facingTarget("melee", false);
  if (target) h.run.player.faceToward(target.x, target.y);
}

/**
 * Stick movement, cast pose and dash glide for one frame: a dash moves the
 * body itself (no stick, auto attack or new cast), a moving cast walks at
 * `castMoveSpeedPct`, and a rooted cast holds its pose under the cast bar.
 */
function stepPlayerMovement(
  h: DefenseFrameHost,
  delta: number,
  dir: { x: number; y: number },
  moveSpeed: number,
  dashing: boolean,
  casting: boolean,
): void {
  const { run } = h;
  if (dashing) {
    run.castBar.setVisible(false);
    run.player.showSpellCast(null);
    return;
  }
  const baseSpeed = h.wu(playerTuning().moveSpeedWu) * moveSpeed;
  if (!casting) {
    run.player.showSpellCast(null);
    movePlayerFromStick(h, dir, baseSpeed);
    run.castBar.setVisible(false);
    return;
  }
  const movingCast = run.spellCaster.castAllowsMovement();
  run.player.showSpellCast(
    run.spellCaster.getCastPhase(),
    run.spellCaster.getCastPhaseMs(),
    movingCast,
  );
  if (movingCast) {
    movePlayerFromStick(
      h,
      dir,
      baseSpeed * (run.spellCaster.castMoveSpeedPct() / 100),
    );
  }
  h.spellDirector.updateChanneling(delta, dir, () =>
    h.combat.shouldLockMeleeAimFacing(),
  );
}

/**
 * Player step of `DefenseScene.update`: cooldowns, shadowform, movement or
 * channeling, auto attack, queued / auto spells, melee arc and ranged shot.
 * Returns the player position at the start of the frame (enemy hurtbox).
 */
export function tickDefensePlayer(
  h: DefenseFrameHost,
  delta: number,
): { px: number; py: number } {
  const { run } = h;
  let busy = false;
  let px = 0;
  let py = 0;
  let dir = { x: 0, y: 0 };
  let moveSpeed = 0;
  const ran = runCombatTickOrder({
    status: () => {
      tickPlayerStatus(delta);
      // Enemy separation marks the body immovable (see the player/enemy collider
      // in DefenseWorldBootstrap); reset it before this frame's movement work, so
      // the flag never outlives the frame that set it.
      (run.player.sprite.body as Phaser.Physics.Arcade.Body).immovable = false;
      // The wall band sits inside the field: a walk into it stops at its face, not
      // at the field edge behind it.
      clampPlayerOffWall(run.player.sprite, h.scene.registry);
      run.spellCaster.tickCooldowns(delta);
      const nowMs = h.scene.time.now;
      syncFrostArmorDefenseClock(run, nowMs);
      syncShadowformRuntime(run.player, run.shadowformEndsAt, nowMs);
      // Lightning Shield adds flat armour while it holds; its charges answer
      // melee hits in the enemy tick below.
      setGearSpellArmourBonus(
        lightningShieldArmourBonus(
          run.lightningShieldEndsAt,
          run.lightningShieldArmour,
          nowMs,
        ),
      );
      noteTalentShadowform(shadowformActive(run.shadowformEndsAt, nowMs));
      px = run.player.sprite.x;
      py = run.player.sprite.y;
      // A settled end stops the player: on a loss the death reads instead of the
      // hero still running and swinging through it.
      if (!run.playerCanAct) {
        if (run.spellCaster.isChanneling()) {
          run.spellCaster.cancelChannel();
          h.spellDirector.clearSpellChannelState();
          h.spellDirector.clearGroundCastTelegraphs();
        }
        run.coneOfFireIncinerateFx?.onChannelEnd();
        if (!run.coneOfFireIncinerateFx?.isActive()) {
          run.coneOfFireIncinerateFx = null;
        }
        run.castBar.setVisible(false);
        run.player.sprite.setVelocity(0, 0);
        run.player.showSpellCast(null);
        run.player.syncAnimation();
        return false;
      }
      dir = run.stick.getDirection();
      // Defensive riders read the stick, not the body: a channel or a locked aim
      // can zero velocity while the wearer is still trying to move.
      gearNotePlayerMotion(h.scene.time.now, Math.hypot(dir.x, dir.y) > 0.01);
      // Flurry / momentum stacks decay with time inside the gear runtime, which
      // re-applies the player's attack speed when the total changes.
      gearTick(h.scene.time.now);
      // Static Charge ramps while the stick is still; any push resets it.
      noteTalentMovement(h.scene.time.now, Math.hypot(dir.x, dir.y) > 0.01);
      // Still Hour and Due Time read the cast phase: channel vs windup vs idle.
      noteTalentCastPhase(run.spellCaster.getCastPhase());
      // The House Always Wins: the coin's heads window hastes attack and movement.
      const coinHaste = coinHeadsBuffPct();
      // Second Cut: a melee hit hastes attack and movement for a moment.
      const meleeHaste = meleeHastePct();
      // Fate's Clock: a melee crit and a spell crit each open their own window.
      const critSpeed = critMoveSpeedPct();
      // Card Sharp: a crit hastes attacks and movement for a moment.
      const critHaste = critHastePct();
      gearSetTalentAttackSpeedPct(
        coinHaste.attackSpeedPct +
          meleeHaste.attackSpeedPct +
          critHaste.attackSpeedPct +
          chorusAttackSpeedPct(run.allies?.aliveCount() ?? 0),
      );
      // The Survivor armour talents (Adaptive Armor, Bulwark Stance), and the
      // wind heals, regeneration and Nine Lives arming that ride the same tick.
      gearSetTalentArmourBonus(talentLiveArmour());
      talentNightTick(h.scene.time.now);
      const wallbondWu = gearWallbondRangeWu();
      if (wallbondWu > 0) {
        const wall = wallCombatPoint(px, h.scene.registry);
        gearSetWallProximity(
          Math.hypot(px - wall.x, py - wall.y) <= h.wu(wallbondWu),
        );
      }
      const shadowformUp = shadowformActive(
        run.shadowformEndsAt,
        h.scene.time.now,
      );
      moveSpeed =
        shadowformMoveSpeedMultiplier(shadowformUp, tuning("shadowform")) *
        (1 + (shadowformUp ? deathlessShadowformMoveSpeedPct() : 0) / 100) *
        movingSpeedMult() *
        playerStatusMoveSpeedMult() *
        (1 + coinHaste.moveSpeedPct / 100) *
        (1 + meleeHaste.moveSpeedPct / 100) *
        (1 + critHaste.moveSpeedPct / 100) *
        (1 + critSpeed.meleePct / 100) *
        (1 + critSpeed.spellPct / 100);
    },
    move: () => {
      const dashing = run.player.tickDash(delta);
      const casting = run.spellCaster.isChanneling();
      stepPlayerMovement(h, delta, dir, moveSpeed, dashing, casting);
      // The movement step above can carry the hero into the wall, so clamp again
      // before the attacks read the body.
      clampPlayerOffWall(run.player.sprite, h.scene.registry);
      busy = run.spellCaster.isChanneling() || run.player.isDashing();
    },
    attack: () => {
      if (!busy) {
        h.combat.tryAutoAttack();
      }
      run.player.updateAttack(delta);
    },
    spell: () => {
      if (!busy) {
        h.spellDirector.tryFlushQueuedSpellCast(dir.x, dir.y);
        h.spellDirector.tryAutoCastSpells(dir.x, dir.y);
      }
    },
  });
  if (!ran) return { px, py };
  h.combat.syncMeleeSwipeFx();

  // Skips dead enemies itself; no per-frame filtered copy needed.
  const meleeKnockbackWu = meleeKnockbackWuForFrame(
    h.scene.registry,
    playerTuning().meleeKnockbackWu,
  );
  let meleeHits = 0;
  run.player.damageEnemiesInArc(
    run.enemies,
    playerTuning().meleeDamage,
    h.wu(meleeKnockbackWu),
    (enemy, damage) => {
      meleeHits += 1;
      h.onWeaponHit(enemy.id, damage, "melee");
    },
    () => meleeHitMultiplier(h.scene.time.now),
    () => crushingBlowKnockbackMul(),
    (enemy) =>
      !playerHasSight(
        h.navGrid(),
        run.player.sprite.x,
        run.player.sprite.y,
        enemy.sprite.x,
        enemy.sprite.y,
      ),
  );
  // Second Cut refunds once per landing swing, not once per body it caught.
  if (meleeHits > 0) h.onMeleeSwingLanded();

  if (run.player.consumeRangedShot()) {
    h.combat.fireProjectile(playerTuning().rangedDamage);
  }
  return { px, py };
}

/** Stop leftover physics motion so a settled street stays still under the banner. */
export function freezeSettledDefenseStreet(run: DefenseRunState): void {
  run.player.sprite.setVelocity(0, 0);
  for (const enemy of run.enemies) enemy.sprite.setVelocity(0, 0);
}

/**
 * World step of `DefenseScene.update`: projectiles, invulnerability, focus
 * lock, spell zones and enemies (AI, melee / ranged attacks on wall and player).
 */
export function tickDefenseWorld(
  h: DefenseFrameHost,
  delta: number,
  px: number,
  py: number,
): void {
  const { run } = h;
  // A settled raid or night freezes the street so the end banner stays readable.
  if (run.nightEnded) {
    freezeSettledDefenseStreet(run);
    return;
  }
  run.structures?.tickEffects(delta);
  run.wallDefenses?.tick(delta);
  // Risen allies swing before the enemies do, so a killing blow this frame is
  // already applied when the enemy loop reads the living list.
  run.allies?.tick(delta);
  run.contractAllies?.tick(delta);
  // One body row per living ally: an enemy swing catches every body in its arc,
  // a shot flies through whichever body it reaches first (a wraith can
  // intercept one by accident) and a blast damages whatever stands in its
  // radius. Enemies still only aim at the player or a targetable zombie.
  const allyBodies = [
    ...(run.allies?.livingAllies() ?? []).map((a) => ({
      ...allyBody(a, h.wu(ALLY_BODY_RADIUS_WU)),
      sprite: a.sprite,
    })),
    ...(run.contractAllies?.livingAllies() ?? []).map((a) => ({
      id: a.id,
      x: a.sprite.x,
      y: a.sprite.y,
      radius: h.wu(a.spec.bodyRadiusWu),
      damageable: a.damageable,
      sprite: a.sprite,
    })),
    ...boneWallBodies(run),
  ];
  const applyDebuffs = (
    debuffs: readonly import("../../combat/rules/playerDebuffs").EnemyOnHitPlayerDebuff[],
  ) => {
    applyPlayerDebuffsFromList(run.playerStatus, debuffs, run.spellCaster);
  };

  const projTick = tickDefenseProjectiles(
    {
      scene: h.scene,
      registry: h.scene.registry,
      player: run.player,
      playerInvulnMs: run.playerInvulnMs,
      playerInvulnerable: run.nightEndHold.outcome?.won === true,
      projectiles: run.projectiles,
      enemyProjectiles: run.enemyProjectiles,
      enemyTargets: () => h.enemyTargets(),
      sightGrid: h.navGrid,
      spellDamageMult: (def) => h.spellDirector.spellDamageMult(def),
      onWeaponHit: (enemyId, damage) =>
        h.onWeaponHit(enemyId, damage, "ranged"),
      onPlayerHit: () => notePlayerHit(h.scene.time.now),
      wu: (n) => h.wu(n),
      findEnemy: (id) => {
        const e = run.targeting.getEnemyById(id);
        return e ? h.enemyTarget(e) : undefined;
      },
      flashNova: (x, y, r, def) => h.combat.flashNova(x, y, r, def),
      endlessInfiniteHp: run.endlessInfiniteHp,
      enemySpellStatus: run.enemySpellStatus,
      findEnemyInstance: (id) => run.enemies.find((en) => en.id === id),
      registerWorldDraw: (go) => h.registerWorldDraw(go),
      allyBodies: () => allyBodies,
      onPlayerProjectileDebuffs: applyDebuffs,
      onEnemyShotStructureHit: (hit, shot) => {
        run.structures?.damageSolidInCell(
          h.navGrid(),
          hit.col,
          hit.row,
          hit.x,
          hit.y,
          shot.damage,
        );
      },
    },
    delta,
  );
  run.projectiles = projTick.projectiles;
  run.enemyProjectiles = projTick.enemyProjectiles;
  run.playerInvulnMs = projTick.playerInvulnMs;

  run.playerInvulnMs = Math.max(0, run.playerInvulnMs - delta);

  const playerHurtbox = {
    x: px,
    y: py,
    radius: h.wu(playerBodyRadiusPx()),
    damageable: run.player.damageable,
  };
  run.targeting.focusSelectLockMs = Math.max(
    0,
    run.targeting.focusSelectLockMs - delta,
  );
  tickDefenseSpellWorld(run, h.spellDirector, delta);

  const enemyTick = tickDefenseEnemies(
    {
      scene: h.scene,
      registry: h.scene.registry,
      navGrid: h.navGrid(),
      structures: run.structures,
      enemies: run.enemies,
      enemyProjectiles: run.enemyProjectiles,
      enemySpellStatus: run.enemySpellStatus,
      onPlayerMeleeHit: (enemyId) => {
        if (
          !lightningShieldAnswers(
            run.lightningShieldEndsAt,
            run.lightningShieldCharges,
            h.scene.time.now,
          )
        ) {
          return;
        }
        run.lightningShieldCharges -= 1;
        const struck = run.targeting.getEnemyById(enemyId);
        if (!struck) return;
        if (run.lightningShieldStunMs > 0) {
          run.enemySpellStatus.applyStun(enemyId, run.lightningShieldStunMs);
        }
        if (run.lightningShieldShockDamage > 0) {
          applyDamage(
            struck.damageable,
            playerSpellHit(
              run.lightningShieldShockDamage,
              "lightning",
              "instant",
              { sourceId: "lightning_shield" },
            ),
          );
        }
        playLightningBoltImpactFx(
          h.scene,
          struck.sprite.x,
          struck.sprite.y,
          0,
          (go) => h.registerWorldDraw(go),
        );
      },
      enemyPathGoals: run.enemyPathGoals,
      wallHp: run.wallHp,
      playerInvulnMs: run.playerInvulnMs,
      playerHurtbox,
      nextProjectileId: (prefix) => `${prefix}${run.projectileSerial++}`,
      maskWorldObject: (go) => h.registerWorldDraw(go),
      endlessInfiniteHp: run.endlessInfiniteHp,
      onPlayerHit: () => notePlayerHit(h.scene.time.now),
      onPlayerDebuffs: applyDebuffs,
      obstacleBlockers: run.obstacleBlockers,
      allies: [
        ...boneWallBodies(run),
        ...(run.allies?.targetableAllies() ?? []).map((a) =>
          allyBody(a, h.wu(ALLY_BODY_RADIUS_WU)),
        ),
        ...(run.contractAllies?.targetableAllies() ?? []).map((a) => ({
          id: a.id,
          x: a.sprite.x,
          y: a.sprite.y,
          radius: h.wu(a.spec.bodyRadiusWu),
          damageable: a.damageable,
        })),
      ],
      swingAllies: allyBodies,
      damageAlly: (id, amount, damageType, attackerId) => {
        const dealt =
          (run.allies?.hurtAllyById(id, amount, damageType) ?? 0) +
          (run.contractAllies?.hurtAllyById(id, amount, damageType) ?? 0) +
          (run.allies?.boneWalls.hurtById(id, amount, damageType, attackerId) ??
            0);
        run.telemetry.recordLanded("allies", dealt);
      },
      onWallImpact: (x, y, material) =>
        spawnWallImpactFx(h.scene, x, y, material, h.registerWorldDraw),
      onWallDamaged: (amount) => run.telemetry.recordLanded("wall", amount),
      onWallDefenseWallHit: (enemy, impactAt) =>
        run.wallDefenses?.onWallHit(enemy, impactAt),
      onBodyRescue: () => run.telemetry.recordBodyRescue(),
    },
    delta,
  );
  // E2E wall HP pin: keep the floor even as enemy hits land on the wall.
  const e2eWallHp = e2eWallHpOverride(h.scene.registry);
  run.wallHp =
    e2eWallHp === null
      ? enemyTick.wallHp
      : Math.max(enemyTick.wallHp, e2eWallHp);
  run.playerInvulnMs = enemyTick.playerInvulnMs;
  run.telemetry.recordWall(run.wallHp, run.wallHpStart, h.scene.time.now);
  syncWallBandDamage(
    run.wallBand,
    run.wallHpStart > 0 ? run.wallHp / run.wallHpStart : 1,
  );
  run.enemyProjectiles = enemyTick.enemyProjectiles;
  // Bodies thrown by a Crushing Blow hurt what they reach as they fly.
  tickCrushingBlows({
    enemies: run.enemies,
    wu: (n) => h.wu(n),
    nowMs: h.scene.time.now,
  });
  run.allies?.boneWalls.flushRetaliation();
  syncFieldFootDepths(h, run);
}

/** The elite ground aura sits a hair under the body that owns it. */
const AURA_DEPTH_GAP = 0.01;

/**
 * Foot-y draw order for every standing body, after this frame's movement: the
 * hero, the risen allies and the living enemies each take a depth from the
 * bottom of their art (see `worldDepth`). A body south of a rock covers it; a
 * body north of it goes behind. The elite ground aura rides with its body.
 */
function syncFieldFootDepths(h: DefenseFrameHost, run: DefenseRunState): void {
  const halfH = defenseHalfHeight(h.scene.registry);
  syncFootDepth(run.player.sprite, halfH);
  for (const ally of run.allies?.livingAllies() ?? []) {
    syncFootDepth(ally.sprite, halfH);
  }
  for (const ally of run.contractAllies?.livingAllies() ?? []) {
    syncFootDepth(ally.sprite, halfH);
  }
  for (const enemy of run.enemies) {
    if (!enemy.damageable.alive || !enemy.sprite.active) continue;
    const depth = syncFootDepth(enemy.sprite, halfH);
    enemy.eliteAura?.setDepth(depth - AURA_DEPTH_GAP);
  }
}
