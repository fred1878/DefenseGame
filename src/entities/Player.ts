import { playerTuning } from "../config/player";
import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH, type AttackMode } from "../config";
import type { PlayerDirection } from "../content/assets";
import { worldDisplayPx, worldUnit } from "../config/worldScale";
import { arcHitboxHitsTarget } from "../combat/rules/Hitbox";
import type { Damageable } from "../combat/rules/DamageSystem";
import { applyDamage, playerWeaponHit } from "../combat/rules/DamageSystem";
import { gearNoteWeaponMiss, gearWeaponDamageType } from "../gear/gearRuntime";
import { applyEnemyKnockbackFrom } from "../combat/rules/enemyKnockback";
import type { EnemyInstance } from "./Enemy";
import { directionFromAngle, directionFromDelta } from "./playerFacing";
import {
  playPlayerAnim,
  playerClipTexture,
  playerAnimDurationMs,
  playerAttackPlaybackTimeScale,
  playerAttackWindupStartFrame,
  playerClipPlacement,
  playerClipPlacementAtFrame,
  type PlayerAnimClip,
  type PlayerMeleeClip,
} from "../content/playerSpriteSheets";
import {
  applyArcadeCircleCollider,
  enemyCollisionBodyRadius,
  playerBodyRadiusPx,
  tuneArcadeDynamicBody,
} from "./entityPhysics";

export type AttackPhase = "idle" | "windup" | "active" | "recovery";

export class Player {
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  readonly damageable: Damageable;
  private facing = 0;
  /** Arc direction fixed when a melee swing begins (windup). */
  private meleeSwingFacingRad = 0;
  /** Melee swings started this run: melee FX starts on a change of this. */
  private meleeSwingsStarted = 0;
  private facingDirection: PlayerDirection = "s";
  private attackPhase: AttackPhase = "idle";
  private phaseElapsed = 0;
  private hitEnemyIds = new Set<string>();
  private attackMode: AttackMode = "melee";
  /** When auto-combat picks melee vs ranged for the current swing. */
  private strikeModeOverride: "melee" | "ranged" | null = null;
  private rangedShotPending = false;
  /** Clip currently on the sprite, and the row it was started for. */
  private animClip: PlayerAnimClip = "idle";
  private animDirection: PlayerDirection = "s";
  /** Melee swing clip picked at swing start: runAttack while moving, else attack. */
  private meleeSwingClip: PlayerMeleeClip = "attack";
  /** Time left on the one-shot instant-cast pose, in ms. */
  private instantCastRemainingMs = 0;
  /** Spell windup / channel in progress: the hero is rooted and shows `cast`. */
  private spellCastPhase: "windup" | "channeling" | null = null;
  /** Length of that phase, so a windup pose spans the whole cast bar. */
  private spellCastMs = 0;
  /** The windup lets the hero move: moving plays `walk` instead of `cast`. */
  private spellCastMoving = false;
  /** Dash spell glide in progress: remaining ms, total ms and endpoints. */
  private dashRemainingMs = 0;
  private dashDurationMs = 0;
  private dashFromX = 0;
  private dashFromY = 0;
  private dashToX = 0;
  private dashToY = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, hpMax: number) {
    this.sprite = scene.physics.add.sprite(x, y, playerClipTexture("idle"));
    const reg = scene.registry;
    // Play the idle hero frame first so the body circle is sized against the
    // idle cell of the animated sheet.
    playPlayerAnim(this.sprite, "idle", "s", false);
    // The hero sheets have their own per-clip cells and drawn sizes, so the
    // display size and vertical origin come from the art metrics: every clip
    // keeps the same body height and foot line.
    const placement = playerClipPlacement("idle", "s");
    const side = worldDisplayPx(placement.displayPx, reg);
    this.sprite.setDisplaySize(side, side);
    this.sprite.setOrigin(0.5, placement.originY);
    tuneArcadeDynamicBody(this.sprite, worldUnit(playerBodyRadiusPx(), reg), {
      pushable: false,
      worldBounds: true,
    });
    this.sprite.setDepth(DEFENSE_RENDER_DEPTH.player);
    this.bindFrameFootOrigin();
    this.applyFrameFootOrigin(0);

    this.damageable = {
      id: "player",
      hp: hpMax,
      maxHp: hpMax,
      alive: true,
      team: "player",
    };
  }

  get attackPhaseNow(): AttackPhase {
    return this.attackPhase;
  }

  /** Clip currently on the hero sprite. */
  get animClipNow(): PlayerAnimClip {
    return this.animClip;
  }

  /** Facing row currently on the hero sprite. */
  get animDirectionNow(): PlayerDirection {
    return this.animDirection;
  }

  /**
   * How many melee swings this player has started. It changes at swing start,
   * so a slow frame that runs windup, active and recovery in one step still
   * reports the swing (the phase alone reads `idle` again).
   */
  get meleeSwings(): number {
    return this.meleeSwingsStarted;
  }

  /** Bearing locked when the last melee swing began; still valid after it ends. */
  get meleeSwingBearingRad(): number {
    return this.meleeSwingFacingRad;
  }

  get mode(): AttackMode {
    return this.attackMode;
  }

  /** Active attack style (melee/ranged only) for the current or next strike. */
  strikeMode(): "melee" | "ranged" {
    if (this.strikeModeOverride) return this.strikeModeOverride;
    if (this.attackMode === "auto") return "ranged";
    return this.attackMode;
  }

  getFacingAngle(): number {
    return this.facing;
  }

  /** Melee hitbox / swipe FX bearing; locked for the whole swing. */
  meleeHitboxFacingRad(): number {
    if (this.strikeMode() === "melee" && this.attackPhase !== "idle") {
      return this.meleeSwingFacingRad;
    }
    return this.facing;
  }

  canAttack(): boolean {
    return this.attackPhase === "idle";
  }

  setAttackMode(mode: AttackMode): void {
    this.attackMode = mode;
  }

  cycleAttackMode(): AttackMode {
    if (this.attackMode === "melee") this.attackMode = "ranged";
    else if (this.attackMode === "ranged") this.attackMode = "auto";
    else this.attackMode = "melee";
    return this.attackMode;
  }

  faceToward(x: number, y: number): void {
    const dx = x - this.sprite.x;
    const dy = y - this.sprite.y;
    this.facing = Math.atan2(dy, dx);
    const dir =
      directionFromDelta(dx, dy, this.facingDirection) ??
      directionFromAngle(this.facing, this.facingDirection);
    this.setFacingDirection(dir);
  }

  setVelocityFromStick(
    dx: number,
    dy: number,
    speed: number,
    opts?: { lockMeleeAim?: boolean },
  ): void {
    const rooted =
      this.attackMode === "ranged" &&
      (this.attackPhase === "windup" || this.attackPhase === "recovery");
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    if (rooted) {
      this.sprite.setVelocity(0, 0);
      this.refreshAnim();
      return;
    }
    const lockMeleeAim =
      opts?.lockMeleeAim === true &&
      this.strikeMode() === "melee" &&
      this.attackPhase !== "idle";
    if (dx !== 0 || dy !== 0) {
      if (!lockMeleeAim) {
        this.facing = Math.atan2(dy, dx);
        this.setFacingDirection(
          directionFromDelta(dx, dy, this.facingDirection)!,
        );
      }
    }
    body.setVelocity(dx * speed, dy * speed);
    this.refreshAnim();
  }

  private setFacingDirection(dir: PlayerDirection): void {
    if (dir === this.facingDirection) return;
    this.facingDirection = dir;
    this.refreshAnim();
  }

  /** Body speed is the truth: rooting, channels and a lost run all zero it. */
  private isMoving(): boolean {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body | undefined;
    if (!body) return false;
    return body.velocity.x !== 0 || body.velocity.y !== 0;
  }

  /** The clip the FSM and movement currently call for. */
  private desiredClip(): PlayerAnimClip {
    // The dash glide outranks everything: it is the whole of the cast.
    if (this.dashRemainingMs > 0) return "dash";
    // A rooted spell outranks the strike FSM: it is the whole of what the
    // player sees, and the cast bar is up over it. A moving cast walks instead.
    if (this.spellCastPhase !== null) {
      return this.spellCastMoving && this.isMoving() ? "walk" : "cast";
    }
    if (this.attackPhase !== "idle") {
      return this.strikeMode() === "ranged" ? "cast" : this.meleeSwingClip;
    }
    if (this.instantCastRemainingMs > 0) return "castInstant";
    return this.isMoving() ? "run" : "idle";
  }

  /** Windup + active + recovery of a ranged strike. */
  private rangedStrikeTotalMs(): number {
    const t = playerTuning();
    return t.rangedWindupMs + t.rangedActiveMs + t.rangedRecoveryMs;
  }

  /** Melee swing playback speed for the swing clip and phase (contact-aligned). */
  private attackTimeScale(
    clip: PlayerMeleeClip,
    phase: "windup" | "strike",
  ): number {
    const t = playerTuning();
    return playerAttackPlaybackTimeScale(clip, this.animDirection, phase, {
      windupMs: t.meleeWindupMs,
      activeMs: t.meleeActiveMs,
      recoveryMs: t.meleeRecoveryMs,
    });
  }

  /**
   * Size and origin the hero for the clip and facing, then keep its circle body
   * on the sprite anchor. Feet stay on the shared foot line across clips.
   */
  private applyClipPlacement(clip: PlayerAnimClip, dir: PlayerDirection): void {
    const reg = this.sprite.scene?.registry;
    if (!reg) return;
    const placement = playerClipPlacement(clip, dir);
    const side = worldDisplayPx(placement.displayPx, reg);
    this.sprite.setDisplaySize(side, side);
    this.sprite.setOrigin(0.5, placement.originY);
    const body = this.sprite.body as
      | Phaser.Physics.Arcade.Body
      | null
      | undefined;
    if (!body) return;
    applyArcadeCircleCollider(
      this.sprite,
      worldUnit(playerBodyRadiusPx(), reg),
    );
    if (typeof body.updateFromGameObject === "function") {
      body.updateFromGameObject();
    }
  }

  /** Re-anchor the hero on each frame so its measured foot stays on the foot line. */
  private bindFrameFootOrigin(): void {
    const sync = (_anim: unknown, frame: { index?: number }) => {
      this.applyFrameFootOrigin(Math.max(0, (frame?.index ?? 1) - 1));
    };
    this.sprite.on(Phaser.Animations.Events.ANIMATION_START, sync);
    this.sprite.on(Phaser.Animations.Events.ANIMATION_UPDATE, sync);
    this.sprite.on(Phaser.Animations.Events.ANIMATION_REPEAT, sync);
  }

  private applyFrameFootOrigin(frameIndex: number): void {
    const reg = this.sprite.scene?.registry;
    if (!reg) return;
    const placement = playerClipPlacementAtFrame(
      this.animClip,
      this.animDirection,
      frameIndex,
    );
    if (this.sprite.originY === placement.originY) return;
    this.sprite.setOrigin(0.5, placement.originY);
    applyArcadeCircleCollider(
      this.sprite,
      worldUnit(playerBodyRadiusPx(), reg),
    );
    const body = this.sprite.body as
      | Phaser.Physics.Arcade.Body
      | null
      | undefined;
    if (body && typeof body.updateFromGameObject === "function") {
      body.updateFromGameObject();
    }
  }

  /**
   * Play the clip the FSM calls for. A swing or spell windup keeps the row it
   * started on. A melee swing retimes its windup so the contact frame opens the
   * active window; a cast spans its windup or strike window; loops run at 1x.
   */
  private refreshAnim(force = false): void {
    const clip = this.desiredClip();
    const swinging =
      this.attackPhase !== "idle" &&
      (this.animClip === "attack" ||
        this.animClip === "runAttack" ||
        this.animClip === "cast");
    if (!force && swinging) return;
    if (
      !force &&
      clip === this.animClip &&
      this.facingDirection === this.animDirection
    ) {
      return;
    }
    this.animClip = clip;
    this.animDirection = this.facingDirection;
    // A channel repeats the cast pose; a windup and a strike play it once.
    const looping = clip === "cast" && this.spellCastPhase === "channeling";
    const startFrame =
      clip === "attack" || clip === "runAttack"
        ? playerAttackWindupStartFrame(clip, this.facingDirection)
        : 0;
    if (
      !playPlayerAnim(this.sprite, clip, this.facingDirection, !looping, {
        loop: looping,
        startFrame,
      })
    ) {
      return;
    }
    this.applyClipPlacement(clip, this.facingDirection);
    this.applyFrameFootOrigin(
      Math.max(0, (this.sprite.anims?.currentFrame?.index ?? 1) - 1),
    );
    this.applyAnimTimeScale(clip, looping);
  }

  private applyAnimTimeScale(clip: PlayerAnimClip, looping: boolean): void {
    const anims = this.sprite.anims;
    if (!anims) return;
    anims.timeScale = 1;
    if (looping) return;
    if (clip === "attack" || clip === "runAttack") {
      anims.timeScale = this.attackTimeScale(clip, "windup");
    } else if (clip === "cast") {
      const total =
        this.spellCastPhase === "windup"
          ? this.spellCastMs
          : this.rangedStrikeTotalMs();
      const duration = playerAnimDurationMs("cast", this.animDirection);
      if (total > 0) anims.timeScale = duration / total;
    }
  }

  /** Re-read movement after a caller stops the body itself (run settled). */
  syncAnimation(): void {
    this.refreshAnim();
  }

  /**
   * The hero is rooted for a spell. A windup stretches `cast` over the cast time
   * so its release pose lands with the cast; a channel repeats the cast clip
   * while the cast bar is held. `null` — the spell finished, was
   * interrupted, or the hero stopped casting — returns to movement. When
   * `moving` is true the hero may keep walking during the windup: a moving body
   * plays `walk` at 1x instead of the rooted `cast` pose. Idempotent per phase
   * and movement flag, so the frame tick can call it every frame.
   */
  showSpellCast(
    phase: "windup" | "channeling" | null,
    phaseMs = 0,
    moving = false,
  ): void {
    const nextMoving = phase !== null && moving;
    if (this.spellCastPhase === phase && this.spellCastMoving === nextMoving) {
      return;
    }
    this.spellCastPhase = phase;
    this.spellCastMs = phase === null ? 0 : phaseMs;
    this.spellCastMoving = nextMoving;
    this.refreshAnim(true);
  }

  /**
   * Start the dash spell glide: the hero plays `dash` for the facing of travel
   * and moves straight from the start to the landing point over `durationMs`.
   * The landing was already resolved against the wall and solid obstacles.
   */
  startDash(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    durationMs: number,
    angleRad: number,
  ): void {
    this.facing = angleRad;
    const dir =
      directionFromDelta(toX - fromX, toY - fromY, this.facingDirection) ??
      directionFromAngle(angleRad, this.facingDirection);
    this.facingDirection = dir;
    this.instantCastRemainingMs = 0;
    this.dashDurationMs = Math.max(1, durationMs);
    this.dashRemainingMs = this.dashDurationMs;
    this.dashFromX = fromX;
    this.dashFromY = fromY;
    this.dashToX = toX;
    this.dashToY = toY;
    this.sprite.setVelocity(0, 0);
    this.refreshAnim(true);
  }

  /** True while the dash glide is still moving the hero. */
  isDashing(): boolean {
    return this.dashRemainingMs > 0;
  }

  /**
   * Advance the dash glide. Returns true while the dash still owns this frame's
   * movement; the last frame moves the hero onto the landing point, syncs the
   * body and returns false so stick movement resumes.
   */
  tickDash(deltaMs: number): boolean {
    if (this.dashRemainingMs <= 0) return false;
    this.dashRemainingMs = Math.max(0, this.dashRemainingMs - deltaMs);
    const t = 1 - this.dashRemainingMs / this.dashDurationMs;
    const x = this.dashFromX + (this.dashToX - this.dashFromX) * t;
    const y = this.dashFromY + (this.dashToY - this.dashFromY) * t;
    // Move the sprite, then keep the arcade body on the same spot with the
    // clip's circle offset and a matching previous frame, so the physics
    // post-update sees no delta to add to the sprite. (`body.reset` drops the
    // offset, so the idle clip's offset would shift the hero at the end.)
    this.sprite.setPosition(x, y);
    if (this.dashRemainingMs > 0) {
      this.syncBodyToSprite();
      return true;
    }
    this.syncAnimation();
    this.syncBodyToSprite();
    return false;
  }

  /** Align the arcade body with the sprite after a direct position change. */
  private syncBodyToSprite(): void {
    const body = this.sprite.body as unknown as {
      position: { x: number; y: number };
      prev: { copy: (p: { x: number; y: number }) => void };
      prevFrame: { copy: (p: { x: number; y: number }) => void };
      autoFrame: { copy: (p: { x: number; y: number }) => void };
      updateFromGameObject: () => void;
    } | null;
    if (!body) return;
    body.updateFromGameObject();
    const pos = body.position;
    body.prev.copy(pos);
    body.prevFrame.copy(pos);
    body.autoFrame.copy(pos);
  }

  /**
   * Play the one-shot instant-cast clip without rooting or locking the hero.
   * The pose holds for the clip length, then the FSM returns to movement.
   */
  showInstantCast(): void {
    this.instantCastRemainingMs = playerAnimDurationMs(
      "castInstant",
      this.facingDirection,
    );
    this.refreshAnim();
  }

  tryStartAttack(strikeMode?: "melee" | "ranged"): boolean {
    if (this.attackPhase !== "idle") return false;
    this.attackPhase = "windup";
    this.phaseElapsed = 0;
    this.hitEnemyIds.clear();
    this.rangedShotPending = false;
    this.strikeModeOverride = strikeMode ?? null;
    if (this.strikeMode() === "melee") {
      this.meleeSwingFacingRad = this.facing;
      this.meleeSwingsStarted += 1;
      this.meleeSwingClip = this.isMoving() ? "runAttack" : "attack";
    }
    this.refreshAnim(true);
    return true;
  }

  consumeRangedShot(): boolean {
    if (!this.rangedShotPending) return false;
    this.rangedShotPending = false;
    return true;
  }

  updateAttack(deltaMs: number): void {
    if (this.instantCastRemainingMs > 0) {
      this.instantCastRemainingMs = Math.max(
        0,
        this.instantCastRemainingMs - deltaMs,
      );
      if (this.instantCastRemainingMs === 0) this.refreshAnim();
    }
    if (this.attackPhase === "idle") return;
    this.phaseElapsed += deltaMs;

    const isRanged = this.strikeMode() === "ranged";
    const windup = isRanged
      ? playerTuning().rangedWindupMs
      : playerTuning().meleeWindupMs;
    const active = isRanged
      ? playerTuning().rangedActiveMs
      : playerTuning().meleeActiveMs;
    const recovery = isRanged
      ? playerTuning().rangedRecoveryMs
      : playerTuning().meleeRecoveryMs;

    if (this.attackPhase === "windup" && this.phaseElapsed >= windup) {
      this.attackPhase = "active";
      this.phaseElapsed = 0;
      if (isRanged) this.rangedShotPending = true;
      else {
        this.sprite.anims.timeScale = this.attackTimeScale(
          this.meleeSwingClip,
          "strike",
        );
      }
    } else if (this.attackPhase === "active" && this.phaseElapsed >= active) {
      // A melee swing that never touched an enemy breaks the consecutive-hit
      // chain. Ranged shots report their own miss when the projectile expires.
      if (this.strikeMode() === "melee" && this.hitEnemyIds.size === 0) {
        gearNoteWeaponMiss(this.sprite.scene.time.now);
      }
      this.attackPhase = "recovery";
      this.phaseElapsed = 0;
    } else if (
      this.attackPhase === "recovery" &&
      this.phaseElapsed >= recovery
    ) {
      this.attackPhase = "idle";
      this.phaseElapsed = 0;
      this.strikeModeOverride = null;
    }
    this.refreshAnim();
  }

  /** True while an active melee swing reaches a circle (structures the hero may hit). */
  meleeSwingHitsCircle(x: number, y: number, radius: number): boolean {
    if (this.strikeMode() !== "melee" || this.attackPhase !== "active") {
      return false;
    }
    return arcHitboxHitsTarget(
      this.sprite.x,
      this.sprite.y,
      this.meleeSwingFacingRad,
      worldUnit(playerTuning().meleeStrikeRangeWu, this.sprite.scene.registry),
      Phaser.Math.DegToRad(playerTuning().meleeArcDeg / 2),
      x,
      y,
      radius,
    );
  }

  damageEnemiesInArc(
    enemies: EnemyInstance[],
    damage: number,
    knockback: number,
    onHit?: (enemy: EnemyInstance, damage: number) => void,
    /** Per-hit multiplier (heavy blows, wide-arc stacks); 1 when omitted. */
    damageMul?: () => number,
    /** Per-hit knockback multiplier (Crushing Blow); 1 when omitted. */
    knockbackMul?: () => number,
    /** Per-enemy gate: true when a solid structure blocks the hero from it. */
    sightBlocked?: (enemy: EnemyInstance) => boolean,
  ): void {
    if (this.strikeMode() !== "melee" || this.attackPhase !== "active") return;
    const arcHalf = Phaser.Math.DegToRad(playerTuning().meleeArcDeg / 2);
    for (const e of enemies) {
      if (!e.damageable.alive || this.hitEnemyIds.has(e.id)) continue;
      if (sightBlocked?.(e)) continue;
      const hit = arcHitboxHitsTarget(
        this.sprite.x,
        this.sprite.y,
        this.meleeSwingFacingRad,
        worldUnit(
          playerTuning().meleeStrikeRangeWu,
          this.sprite.scene.registry,
        ),
        arcHalf,
        e.sprite.x,
        e.sprite.y,
        worldUnit(
          enemyCollisionBodyRadius(e.defId),
          this.sprite.scene.registry,
        ),
      );
      if (hit) {
        this.hitEnemyIds.add(e.id);
        const dealt = damage * (damageMul?.() ?? 1);
        applyDamage(
          e.damageable,
          playerWeaponHit(dealt, gearWeaponDamageType("melee"), "melee"),
        );
        applyEnemyKnockbackFrom(
          e,
          this.sprite.x,
          this.sprite.y,
          knockback * (knockbackMul?.() ?? 1),
        );
        onHit?.(e, dealt);
      }
    }
  }
}
