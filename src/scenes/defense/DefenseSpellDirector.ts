import {
  gearNoteSkillUsed,
  gearSpellDamageMult,
  gearSpellEchoRoll,
} from "../../gear/gearRuntime";
import type Phaser from "phaser";
import { recordSpellCast } from "../../e2e/combatTally";
import { noteTalentSpellCast } from "../../talents/talentCombat";
import { isE2EEnabled } from "../../e2e/e2eMode";
import { toggleAutoCastSpellId } from "../../content/spellBarAutoCast";
import { spellGroundTapAutoCasts } from "../../content/spellGroundTapCast";
import {
  spellById,
  type SpellDefinition,
  type SpellMechanicType,
} from "../../content/spells";
import type { SaveGame } from "../../core/save/saveTypes";
import { saveProgress } from "../../core/save/autoSave";
import { pickAutoCastSpell } from "../../combat/rules/spellAutoCast";
import { spellBlastRadiusWu } from "../../combat/rules/spellRadius";
import {
  isStickMoving,
  type SpellInputQueue,
} from "../../combat/rules/spellInputQueue";
import type {
  SpellCastController,
  SpellCastInputMode,
} from "../../combat/rules/SpellCastController";
import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { SpellBlizzardChannelFx } from "../../combat/fx/SpellBlizzardChannelFx";
import type { ConeOfFireIncinerateChannelFx } from "../../combat/fx/ConeOfFireIncinerateChannelFx";
import type { SpellHealChannelFx } from "../../combat/fx/SpellHealChannelFx";
import type { SpellCastWindupFx } from "../../combat/fx/SpellCastWindupFx";
import type { FrostArmorShellFx } from "../../combat/fx/FrostArmorShellFx";
import type { EnemyBurnFxController } from "../../combat/fx/EnemyBurnFx";
import type { EnemyCurseFxController } from "../../combat/fx/EnemyCurseFx";
import type { EnemyIceRootFxController } from "../../combat/fx/EnemyIceRootFx";
import type { EnemyIceStunFxController } from "../../combat/fx/EnemyIceStunFx";
import {
  spellNeedsGroundAoeTelegraph,
  type SpellGroundAoeTelegraph,
} from "../../combat/fx/SpellGroundAoeTelegraph";
import type { SpellGroundZone } from "../../combat/rules/spellGroundZone";
import {
  spellAutoCastRequiresCombatTarget,
  spellCastUsesEnemyAim,
  spellRequiresManualTarget,
  spellTargetMode,
  spellUsesManualGroundAim,
} from "../../content/spellTargeting";
import type { DefenseObstacleRect } from "../../config/defense";
import type { EnemyInstance } from "../../entities/Enemy";
import type { PlayerProjectile } from "../../entities/Projectile";
import type { Player } from "../../entities/Player";
import type { NightTelemetry } from "../../combat/nightTelemetry";
import type { SpellBar } from "../../ui/hud/SpellBar";
import type { CastBar } from "../../ui/hud/CastBar";
import { GroundTargetReticle } from "../../ui/hud/GroundTargetReticle";
import type { DefenseTargeting } from "./DefenseTargeting";
import {
  defenseAutoCastAoEEnemyInReach,
  defenseAutoCastCombatTarget,
  defenseAutoCastGroundTarget,
} from "./DefenseSpellAutoCastTargets";
import {
  DefenseSpellChannelTicks,
  resumeDefenseMovementFromStick,
  showDefenseCastStartFx,
  spawnDefensePostChannelLinger,
  startDefenseChanneledGroundZone,
  updateDefenseSpellChanneling,
} from "./DefenseSpellChannel";
import {
  clearDefenseGroundCastTelegraphs,
  clearDefenseLingerAoeTelegraph,
  pulseDefenseImpactAoeTelegraph,
  syncDefenseGroundCastTelegraphs,
} from "./DefenseSpellTelegraphs";
import {
  blinkAimRad,
  blinkObstacleAABBs,
  castDefenseBlink,
  type DefenseTotem,
  resolveDefenseSpellEffect,
  spawnDefenseIceWall,
  tickDefenseIceWalls,
} from "./DefenseSpellResolve";

/** Spell shapes a gear echo may repeat (no blinks, walls, buffs or channels). */
const ECHOABLE_MECHANICS: ReadonlySet<SpellMechanicType> =
  new Set<SpellMechanicType>([
    "projectile",
    "projectile_aoe",
    "tracking_projectile",
    "swing",
    "tracking_swing",
    "cone",
    "blast",
    "instant_targeted",
    "heal",
  ]);

/** Gap between an echoed cast and the cast it repeats, so a chain reads as beats. */
const SPELL_ECHO_DELAY_MS = 120;

export type DefenseSpellDirectorHost = {
  scene: Phaser.Scene;
  save: SaveGame;
  player: Player;
  enemies: EnemyInstance[];
  projectiles: PlayerProjectile[];
  targeting: DefenseTargeting;
  spellCaster: SpellCastController;
  spellInputQueue: SpellInputQueue;
  /** Night report counters; absent in tests that build the host by hand. */
  telemetry?: NightTelemetry;
  enemySpellStatus: EnemySpellStatusMap;
  spellBar: SpellBar;
  castBar: CastBar;
  groundReticle: GroundTargetReticle;
  obstacleGroup: Phaser.Physics.Arcade.StaticGroup;
  obstacleBlockers: DefenseObstacleRect[];
  spellChannelArea: { x: number; y: number } | null;
  spellGroundZones: SpellGroundZone[];
  pendingGroundCast: string | null;
  groundAim: { x: number; y: number } | null;
  groundAoeTelegraph: SpellGroundAoeTelegraph | null;
  lingerAoeTelegraph: SpellGroundAoeTelegraph | null;
  blizzardChannelFx: SpellBlizzardChannelFx | null;
  healChannelFx: SpellHealChannelFx | null;
  coneOfFireIncinerateFx: ConeOfFireIncinerateChannelFx | null;
  castWindupFx: SpellCastWindupFx | null;
  enemyIceRootFx: EnemyIceRootFxController;
  enemyIceStunFx: EnemyIceStunFxController;
  enemyBurnFx: EnemyBurnFxController;
  enemyCurseFx: EnemyCurseFxController;
  channelAreaStarted: boolean;
  shadowformEndsAt: number;
  shadowformStartedAt: number;
  lightningShieldEndsAt: number;
  lightningShieldCharges: number;
  lightningShieldArmour: number;
  lightningShieldStunMs: number;
  lightningShieldShockDamage: number;
  frostArmorEndsAt: number;
  frostArmorStartedAt: number;
  frostArmorChargesLeft: number;
  frostArmorAbsorbPerCharge: number;
  frostArmorShellFx: FrostArmorShellFx | null;
  iceWallExpires: Array<{
    sprite: Phaser.Physics.Arcade.Image;
    expiresAt: number;
  }>;
  totems: DefenseTotem[];
  wu: (n: number) => number;
  enemyTargets: () => import("../../combat/rules/SpellEffects").SpellEnemyTarget[];
  resolveStrikeMode: (auto: boolean) => "melee" | "ranged";
  flashNova: (
    x: number,
    y: number,
    radius: number,
    def?: {
      blastTextureKey?: string | undefined;
      durationMs?: number;
      startAlpha?: number;
      scaleEnd?: number;
    },
  ) => void;
  nextProjectileId: () => string;
  filterDeadEnemies: () => void;
  /** A frost spell resolved: Cold Hands' melee window opens. */
  noteAllyFrostCast?: (() => void) | undefined;
  timeNow: () => number;
  delayedCall: (ms: number, fn: () => void) => void;
  maskWorldObject?: (go: Phaser.GameObjects.GameObject) => void;
};

export class DefenseSpellDirector {
  readonly channelTicks: DefenseSpellChannelTicks;

  constructor(private readonly host: DefenseSpellDirectorHost) {
    this.channelTicks = new DefenseSpellChannelTicks(host, (def) =>
      this.spellDamageMult(def),
    );
  }

  updateChanneling(
    delta: number,
    dir: { x: number; y: number },
    shouldLockMeleeAimFacing: () => boolean,
  ): void {
    updateDefenseSpellChanneling(
      this.host,
      this,
      delta,
      dir,
      shouldLockMeleeAimFacing,
    );
  }

  /** @internal Re-apply stick movement after a cast ends (tests call this directly). */
  resumeMovementFromStick(
    dir: { x: number; y: number },
    shouldLockMeleeAimFacing: () => boolean,
  ): void {
    resumeDefenseMovementFromStick(this.host, dir, shouldLockMeleeAimFacing);
  }

  onSpellAutoCastToggle(slotIndex: number): void {
    const id = this.host.save.spellBar.slots[slotIndex] ?? "";
    if (!id) return;
    this.host.save.spellBar.autoCastSpellIds = toggleAutoCastSpellId(
      this.host.save.spellBar.autoCastSpellIds,
      id,
    );
    this.host.spellBar.refreshAutoCastBorders(
      this.host.save.spellBar.slots,
      this.host.save.spellBar.autoCastSpellIds,
    );
    saveProgress(this.host.save);
  }

  tryAutoCastSpells(stickX: number, stickY: number): void {
    if (this.host.spellInputQueue.peek()) return;
    const moving = isStickMoving(stickX, stickY);
    const { slots } = this.host.save.spellBar;
    let startSlot = 0;
    while (startSlot < slots.length) {
      const pick = pickAutoCastSpell(
        slots,
        this.host.save.spellBar.autoCastSpellIds,
        moving,
        (id) => this.host.spellCaster.getCooldownRemaining(id),
        this.host.spellCaster.isChanneling(),
        startSlot,
      );
      if (!pick) return;
      const def = spellById(pick.spellId);
      if (!def || !this.prepareAutoCastSpell(def)) {
        startSlot = pick.slotIndex + 1;
        continue;
      }
      this.beginSpellCast(pick.spellId, "auto", stickX, stickY);
      return;
    }
  }

  /** Aim / target setup for auto-cast; false when this slot should not fire yet. */
  private prepareAutoCastSpell(def: SpellDefinition): boolean {
    if (!defenseAutoCastAoEEnemyInReach(this.host, def)) return false;
    if (spellTargetMode(def) === "ground") {
      this.host.groundAim = defenseAutoCastGroundTarget(this.host, def);
      return true;
    }
    if (spellAutoCastRequiresCombatTarget(def)) {
      const target = defenseAutoCastCombatTarget(this.host, def);
      if (!target) return false;
      this.host.targeting.setFocusEnemy(target.id);
      this.host.player.faceToward(target.x, target.y);
    }
    return true;
  }

  /**
   * Arm a ground-aimed spell for press-drag placement without casting.
   * Short taps still go through {@link onSpellCastRequest} to auto-aim.
   */
  armGroundCast(spellId: string): void {
    const def = spellById(spellId);
    if (!def || !spellUsesManualGroundAim(def)) return;
    this.host.pendingGroundCast = spellId;
    const aim = defenseAutoCastGroundTarget(this.host, def);
    this.host.groundAim = aim;
    this.host.groundReticle.showAt(
      aim.x,
      aim.y,
      GroundTargetReticle.radiusForSpell(
        this.host.scene,
        spellBlastRadiusWu(def),
      ),
      GroundTargetReticle.styleForSpellId(spellId),
    );
  }

  onSpellCastRequest(spellId: string, stickX = 0, stickY = 0): void {
    const def = spellById(spellId);
    if (!def) return;
    if (!this.prepareManualCastTargeting(def)) return;
    if (!this.host.player.canAttack() || this.host.spellCaster.isChanneling()) {
      this.host.spellInputQueue.enqueue(spellId);
      return;
    }
    if (
      spellRequiresManualTarget(def) &&
      spellTargetMode(def) === "ground" &&
      !this.host.pendingGroundCast &&
      !spellGroundTapAutoCasts(def.id)
    ) {
      this.host.pendingGroundCast = spellId;
      const aim = defenseAutoCastGroundTarget(this.host, def);
      this.host.groundAim = aim;
      this.host.groundReticle.showAt(
        aim.x,
        aim.y,
        GroundTargetReticle.radiusForSpell(
          this.host.scene,
          spellBlastRadiusWu(def),
        ),
        GroundTargetReticle.styleForSpellId(spellId),
      );
      return;
    }
    this.beginSpellCast(spellId, "manual", stickX, stickY);
  }

  tryFlushQueuedSpellCast(stickX: number, stickY: number): void {
    if (!this.host.player.canAttack()) return;
    if (this.host.spellCaster.isChanneling()) return;
    const peek = this.host.spellInputQueue.peek();
    if (!peek) return;
    if (peek.kind === "manual_attack") {
      const queued = this.host.spellInputQueue.consumeIfReady(
        stickX,
        stickY,
        spellById,
      );
      if (queued?.kind === "manual_attack") this.flushQueuedManualAttack();
      return;
    }
    const def = spellById(peek.spellId);
    if (!def) {
      this.host.spellInputQueue.clear();
      return;
    }
    if (!this.prepareManualCastTargeting(def)) return;
    const queued = this.host.spellInputQueue.consumeIfReady(
      stickX,
      stickY,
      spellById,
    );
    if (queued?.kind !== "spell") return;
    const spellId = queued.spellId;
    if (spellTargetMode(def) === "ground") {
      this.host.groundAim = defenseAutoCastGroundTarget(this.host, def);
    }
    this.beginSpellCast(spellId, "manual", stickX, stickY);
  }

  /**
   * Auto-acquire nearest valid target when the player has not picked one manually.
   * Returns false when no valid target exists for spells that need one.
   */
  prepareManualCastTargeting(def: SpellDefinition): boolean {
    this.host.targeting.syncFocusTarget?.();
    const mode = spellTargetMode(def);
    const target = defenseAutoCastCombatTarget(this.host, def);

    if (def.requireEnemyTarget === true && mode === "enemy") {
      if (!this.host.targeting.focusEnemyId && !target) return false;
      if (!this.host.targeting.focusEnemyId && target) {
        this.host.targeting.setFocusEnemy(target.id);
        this.host.player.faceToward(target.x, target.y);
      }
      if (
        this.host.targeting.focusEnemyId &&
        typeof this.host.targeting.getEnemyById === "function"
      ) {
        const focused = this.host.targeting.getEnemyById(
          this.host.targeting.focusEnemyId,
        );
        if (!focused?.damageable.alive) return false;
      }
      return true;
    }

    if (spellGroundTapAutoCasts(def.id) && mode === "ground") {
      // Ground AoE needs no target: enemy aim when one is picked, else the
      // facing direction. A press-drag placement is kept by `beginSpellCast`.
      this.host.groundAim = defenseAutoCastGroundTarget(this.host, def);
      return true;
    }

    if (target && mode === "enemy" && !this.host.targeting.focusEnemyId) {
      this.host.targeting.setFocusEnemy(target.id);
      this.host.player.faceToward(target.x, target.y);
    }
    if (target && mode === "ground" && !this.host.groundAim) {
      this.host.groundAim = defenseAutoCastGroundTarget(this.host, def);
    }
    return true;
  }

  private flushQueuedManualAttack(): void {
    const player = this.host.player;
    const strike =
      player.mode === "auto"
        ? this.host.resolveStrikeMode(true)
        : player.mode === "ranged"
          ? "ranged"
          : "melee";
    const target = this.host.targeting.facingTarget(strike, true);
    if (target) player.faceToward(target.x, target.y);
    player.tryStartAttack(player.mode === "auto" ? strike : undefined);
  }

  beginSpellCast(
    spellId: string,
    inputMode: SpellCastInputMode = "manual",
    stickX = 0,
    stickY = 0,
  ): void {
    const def = spellById(spellId);
    if (!def || this.host.spellCaster.isChanneling()) return;
    if (spellTargetMode(def) === "ground") {
      this.host.spellChannelArea =
        this.host.groundAim ?? defenseAutoCastGroundTarget(this.host, def);
    } else if (def.mechanicType === "channeled_area") {
      const target = this.host.targeting.facingTarget("ranged", true);
      this.host.spellChannelArea = target
        ? { x: target.x, y: target.y }
        : { x: this.host.player.sprite.x, y: this.host.player.sprite.y };
    }
    const begun = this.host.spellCaster.tryBeginCast(
      spellId,
      inputMode,
      stickX,
      stickY,
    );
    if (begun === false) {
      this.host.spellChannelArea = null;
      this.host.pendingGroundCast = null;
      this.host.groundAim = null;
      this.host.groundReticle.hide();
      return;
    }
    this.host.telemetry?.recordCast(def, inputMode);
    const now = this.host.scene.time?.now;
    if (now !== undefined) gearNoteSkillUsed(now);
    if (isE2EEnabled()) recordSpellCast(spellId);
    this.host.channelAreaStarted = false;
    this.channelTicks.reset();
    if (begun === "windup" || begun === "channel") {
      this.host.player.sprite.setVelocity(0, 0);
      const target = this.host.targeting.facingTarget("ranged", true);
      if (target) this.host.player.faceToward(target.x, target.y);
      // The cast FX and the cast pose start here, not on the first frame that
      // reports the phase: a slow frame can swallow the whole windup.
      const phase = begun === "windup" ? "windup" : "channeling";
      this.host.player.showSpellCast(
        phase,
        this.host.spellCaster.getCastPhaseMs(),
      );
      showDefenseCastStartFx(this.host, this, def, phase);
      return;
    }
    if (typeof begun === "object") {
      this.aimDirectedSpellCast(def);
      this.resolveSpellEffect(begun);
    }
    this.host.pendingGroundCast = null;
    if (!spellNeedsGroundAoeTelegraph(def)) {
      this.host.groundAim = null;
      this.host.groundReticle.hide();
    }
  }

  /** Aim instant directional spells (e.g. lightning bolt) before resolving — windup spells already face in windup. */
  private aimDirectedSpellCast(def: SpellDefinition): void {
    if (!spellCastUsesEnemyAim(def)) return;
    const target = defenseAutoCastCombatTarget(this.host, def);
    if (target) {
      this.host.targeting.setFocusEnemy(target.id);
      this.host.player.faceToward(target.x, target.y);
      return;
    }
    const facing = this.host.targeting.facingTarget("ranged", true);
    if (facing) this.host.player.faceToward(facing.x, facing.y);
  }

  clearSpellChannelState(): void {
    this.host.spellChannelArea = null;
    this.host.channelAreaStarted = false;
    this.channelTicks.reset();
    this.host.groundAim = null;
    this.host.pendingGroundCast = null;
    this.host.groundReticle.hide();
  }

  clearGroundCastTelegraphs(): void {
    clearDefenseGroundCastTelegraphs(this.host);
  }

  clearLingerAoeTelegraph(): void {
    clearDefenseLingerAoeTelegraph(this.host);
  }

  syncGroundCastTelegraphs(
    def: SpellDefinition,
    phase: "windup" | "channeling",
    progress: number,
    deltaMs: number,
  ): void {
    syncDefenseGroundCastTelegraphs(
      this.host,
      def,
      phase,
      progress,
      deltaMs,
      (d) => defenseAutoCastGroundTarget(this.host, d),
    );
  }

  pulseImpactAoeTelegraph(def: SpellDefinition, x: number, y: number): void {
    pulseDefenseImpactAoeTelegraph(this.host, def, x, y);
  }

  startChanneledGroundZone(def: SpellDefinition): void {
    startDefenseChanneledGroundZone(this.host, def, this.spellDamageMult(def));
  }

  spawnPostChannelLinger(def: SpellDefinition): void {
    spawnDefensePostChannelLinger(
      this.host,
      def,
      this.spellDamageMult(def),
      () => this.clearLingerAoeTelegraph(),
    );
  }

  /**
   * Spell power (or the physical class bonus for physical spells), named-spell
   * and blast bonus, plus the talent ramp. Element and general-physical bonuses
   * ride the hit (see `gearDamageTypeMult`).
   */
  spellDamageMult(def?: SpellDefinition): number {
    return gearSpellDamageMult(def);
  }

  resolveSpellEffect(def: SpellDefinition): void {
    const mult = this.spellDamageMult(def);
    // A cast at a full Static Charge is the moment its bonus lands.
    noteTalentSpellCast();
    resolveDefenseSpellEffect(this.host, def, mult);
    this.scheduleSpellEcho(def, mult);
  }

  /**
   * Spell echo: gear and talent chances and powers are added into one roll.
   * Each repeat lands on its own short timer and a chaining echo (Cascade)
   * schedules the next one from there, so a long chain never lands in one frame.
   */
  private scheduleSpellEcho(def: SpellDefinition, mult: number): void {
    if (!ECHOABLE_MECHANICS.has(def.mechanicType)) return;
    const echo = gearSpellEchoRoll();
    if (!echo) return;
    this.host.delayedCall(SPELL_ECHO_DELAY_MS, () => {
      resolveDefenseSpellEffect(this.host, def, (mult * echo.powerPct) / 100);
      if (!echo.chain) return;
      this.scheduleSpellEcho(def, mult);
    });
  }

  /** Motion velocity when moving; otherwise caster facing (blink aim). */
  blinkAimRad(def: SpellDefinition): number {
    return blinkAimRad(this.host, def);
  }

  blinkObstacleAABBs(): ReturnType<typeof blinkObstacleAABBs> {
    return blinkObstacleAABBs(this.host);
  }

  castBlink(facingRad: number, def: SpellDefinition): void {
    castDefenseBlink(this.host, facingRad, def);
  }

  spawnIceWall(facingRad: number, def: SpellDefinition): void {
    spawnDefenseIceWall(this.host, facingRad, def);
  }

  tickIceWalls(): void {
    tickDefenseIceWalls(this.host);
  }
}
