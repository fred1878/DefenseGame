import { playerTuning } from "../../config/player";
import type { SpellDefinition } from "../../content/spells";
import { isStickMoving } from "../../combat/rules/spellInputQueue";
import {
  applyHealAmount,
  applySpellCone,
  strikeSpellCone,
} from "../../combat/rules/SpellEffects";
import {
  advanceChanneledConeTicks,
  channeledConeMaxTicks,
  createChanneledConeTickState,
  type ChanneledConeTickState,
} from "../../combat/rules/channeledConeChannel";
import {
  advanceChanneledHealTicks,
  channeledHealMaxTicks,
  channeledHealTickHealAmount,
  createChanneledHealTickState,
  isChanneledHealSpell,
  type ChanneledHealTickState,
} from "../../combat/rules/channeledHealChannel";
import { spellChannelTickMs } from "../../content/spellTargeting";
import { spellById } from "../../content/spells";
import { spellBlastRadiusWu } from "../../combat/rules/spellRadius";
import {
  registerSpellGroundAoeTelegraphWorld,
  spellGroundAoePalette,
  spellNeedsGroundAoeTelegraph,
  spawnSpellGroundAoeTelegraph,
  updateSpellGroundAoeTelegraph,
} from "../../combat/fx/SpellGroundAoeTelegraph";
import { spawnGroundZone } from "../../combat/rules/spellGroundZone";
import { dotDamageMult } from "../../combat/rules/dotDamage";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { spawnFlamestrikeGroundFlamesLinger } from "../../combat/fx/FlamestrikePvfx";
import {
  playFireWhooshSfx,
  spellPlaysFireWhooshOnChanneledAreaStart,
  spellPlaysFireWhooshOnChanneledConeTick,
  spellPlaysFireWhooshOnChannelLinger,
} from "../../audio/fireWhooshSfx";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { targetsInSight } from "./DefenseEnemyTargets";
import {
  endDefenseConeOfFireIncinerateFx,
  syncDefenseConeOfFireIncinerateFx,
  syncDefenseHealChannelFx,
  syncDefenseCastWindupFx,
} from "./DefenseSpellTelegraphs";

/** Per-cast tick state for channeled cone (damage) and channeled heal spells. */
export class DefenseSpellChannelTicks {
  cone: ChanneledConeTickState = createChanneledConeTickState();
  heal: ChanneledHealTickState = createChanneledHealTickState();

  constructor(
    private readonly host: DefenseSpellDirectorHost,
    private readonly spellDamageMult: (def?: SpellDefinition) => number,
  ) {}

  reset(): void {
    this.cone = createChanneledConeTickState();
    this.heal = createChanneledHealTickState();
  }

  /** Fire every tick the channel still owes; returns how many landed. */
  flushCone(def: SpellDefinition): number {
    let fired = 0;
    while (this.cone.ticksDone < channeledConeMaxTicks(def)) {
      const ticksFired = advanceChanneledConeTicks(
        this.cone,
        def,
        spellChannelTickMs(def),
      );
      this.fireCone(def, ticksFired);
      fired += ticksFired;
    }
    return fired;
  }

  /** Advance the cone clock; returns how many strikes landed this frame. */
  tickConeDuringChannel(def: SpellDefinition, deltaMs: number): number {
    const ticksFired = advanceChanneledConeTicks(this.cone, def, deltaMs);
    if (ticksFired <= 0) return 0;
    this.fireCone(def, ticksFired);
    return ticksFired;
  }

  flushHeal(def: SpellDefinition): void {
    while (this.heal.ticksDone < channeledHealMaxTicks(def)) {
      const fired = advanceChanneledHealTicks(
        this.heal,
        def,
        spellChannelTickMs(def),
      );
      this.fireHeal(def, fired);
    }
  }

  tickHealDuringChannel(def: SpellDefinition, deltaMs: number): void {
    const ticksFired = advanceChanneledHealTicks(this.heal, def, deltaMs);
    if (ticksFired <= 0) return;
    this.fireHeal(def, ticksFired);
  }

  private fireHeal(def: SpellDefinition, ticksFired: number): void {
    const amount = channeledHealTickHealAmount(def, ticksFired);
    applyHealAmount(this.host.player.damageable, amount);
    this.heal.healApplied += amount;
  }

  private fireCone(def: SpellDefinition, ticksFired: number): void {
    const host = this.host;
    const mult = this.spellDamageMult(def) * dotDamageMult();
    const onHitMult = this.spellDamageMult(def);
    const px = host.player.sprite.x;
    const py = host.player.sprite.y;
    const angle = host.player.getFacingAngle();
    // The cone starts at the player: a solid structure covers bodies behind it.
    const targets = targetsInSight(
      host.sightGrid?.(),
      px,
      py,
      host.enemyTargets(),
    );
    const firstTickIndex = this.cone.ticksDone - ticksFired;
    let dealtThisCast = 0;
    for (let i = 0; i < ticksFired; i++) {
      const tickIndex = firstTickIndex + i;
      const isFirstTick = tickIndex === 0;
      if (isFirstTick) {
        dealtThisCast += applySpellCone(
          host.scene,
          px,
          py,
          angle,
          def,
          targets,
          mult,
          host.enemySpellStatus,
          {
            showFx: true,
            registerWorldDraw: host.maskWorldObject,
            onHitMult,
          },
        );
        if (spellPlaysFireWhooshOnChanneledConeTick(def, true)) {
          playFireWhooshSfx(host.scene);
        }
      } else {
        dealtThisCast += strikeSpellCone(
          host.scene,
          px,
          py,
          angle,
          def,
          targets,
          mult,
          host.enemySpellStatus,
          onHitMult,
        );
      }
    }
    // Drain: the caster heals a share of the damage this tick actually dealt,
    // so a cast that hits nothing heals nothing.
    const healPct = def.drainHealPct ?? 0;
    if (healPct > 0 && dealtThisCast > 0) {
      applyHealAmount(host.player.damageable, dealtThisCast * (healPct / 100));
    }
    host.filterDeadEnemies();
  }
}

/** Director surface the channel loop drives (kept on `DefenseSpellDirector` for its public API). */
export type DefenseSpellChannelDirector = {
  readonly channelTicks: DefenseSpellChannelTicks;
  syncGroundCastTelegraphs(
    def: SpellDefinition,
    phase: "windup" | "channeling",
    progress: number,
    deltaMs: number,
  ): void;
  startChanneledGroundZone(def: SpellDefinition): void;
  clearGroundCastTelegraphs(): void;
  clearSpellChannelState(): void;
  resolveSpellEffect(def: SpellDefinition): void;
  spawnPostChannelLinger(def: SpellDefinition): void;
  pulseImpactAoeTelegraph(def: SpellDefinition, x: number, y: number): void;
  resumeMovementFromStick(
    dir: { x: number; y: number },
    shouldLockMeleeAimFacing: () => boolean,
  ): void;
};

/** Re-apply stick movement after a cast ends (cast lock released). */
export function resumeDefenseMovementFromStick(
  host: DefenseSpellDirectorHost,
  dir: { x: number; y: number },
  shouldLockMeleeAimFacing: () => boolean,
): void {
  const lockMeleeAim = shouldLockMeleeAimFacing();
  host.player.setVelocityFromStick(
    dir.x,
    dir.y,
    host.wu(playerTuning().moveSpeedWu),
    { lockMeleeAim },
  );
  if (lockMeleeAim) {
    const target = host.targeting.facingTarget("melee", false);
    if (target) host.player.faceToward(target.x, target.y);
  }
}

type ChannelUpdate = ReturnType<
  DefenseSpellDirectorHost["spellCaster"]["updateChannel"]
>;
type ActiveChannel = Extract<ChannelUpdate, { type: "windup" | "channeling" }>;
type CompletedChannel = Extract<ChannelUpdate, { type: "completed" }>;

/** One frame of an active windup / channel: ticks, cast bar, telegraphs, completion. */
export function updateDefenseSpellChanneling(
  host: DefenseSpellDirectorHost,
  director: DefenseSpellChannelDirector,
  delta: number,
  dir: { x: number; y: number },
  shouldLockMeleeAimFacing: () => boolean,
): void {
  if (!host.spellCaster.isChanneling()) return;
  // A moving cast keeps walking; a rooted windup / channel holds the hero still.
  if (!host.spellCaster.castAllowsMovement()) {
    host.player.sprite.setVelocity(0, 0);
  }
  tickChanneledDamage(host, director, delta);
  const channel = host.spellCaster.updateChannel(delta, dir.x, dir.y);
  if (channel.type === "windup" || channel.type === "channeling") {
    showChannelProgress(host, director, channel, delta);
  } else if (channel.type === "interrupted") {
    endChannel(host, director, dir, shouldLockMeleeAimFacing);
  } else if (channel.type === "completed") {
    completeChannel(host, director, channel, dir, shouldLockMeleeAimFacing);
  }
}

/** Cone / heal ticks that land while the cast is in its channeling phase. */
function tickChanneledDamage(
  host: DefenseSpellDirectorHost,
  director: DefenseSpellChannelDirector,
  delta: number,
): void {
  const activeSpellId = host.spellCaster.getActiveSpellId();
  const activeDef = activeSpellId ? spellById(activeSpellId) : undefined;
  if (!activeDef || host.spellCaster.getCastPhase() !== "channeling") return;
  if (activeDef.mechanicType === "channeled_cone") {
    // The FX must be up before the first tick, or that tick's fan is lost.
    syncDefenseConeOfFireIncinerateFx(
      host,
      activeDef,
      "channeling",
      host.player.sprite.x,
      host.player.sprite.y,
    );
    // One clock for the spell: the fan FX throws exactly the fans these ticks fire.
    const ticksFired = director.channelTicks.tickConeDuringChannel(
      activeDef,
      delta,
    );
    host.coneOfFireIncinerateFx?.onWaves(ticksFired);
  }
  if (isChanneledHealSpell(activeDef)) {
    director.channelTicks.tickHealDuringChannel(activeDef, delta);
  }
}

/** Cast bar, ground telegraphs and the channel-area zone while the cast runs. */
function showChannelProgress(
  host: DefenseSpellDirectorHost,
  director: DefenseSpellChannelDirector,
  channel: ActiveChannel,
  delta: number,
): void {
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  host.castBar.setVisible(true);
  host.castBar.setPhase(channel.type);
  host.castBar.setWorldPosition(px, py);
  host.castBar.setProgress(channel.progress);
  const def = spellById(channel.spellId);
  if (!def) return;
  director.syncGroundCastTelegraphs(def, channel.type, channel.progress, delta);
  syncDefenseHealChannelFx(host, def, channel.type, px, py);
  syncDefenseCastWindupFx(host, def, channel.type, px, py);
  syncDefenseConeOfFireIncinerateFx(host, def, channel.type, px, py);
  if (
    channel.type === "channeling" &&
    !host.channelAreaStarted &&
    def.mechanicType !== "channeled_cone"
  ) {
    director.startChanneledGroundZone(def);
  }
}

/**
 * Cast-start FX: the ground ring, the reticle, the caster flare and the channel
 * FX begin with the cast itself. A slow frame can run the whole windup inside
 * one `updateChannel` call, so the frame loop (`showChannelProgress`) never sees
 * `windup` and would start nothing.
 */
export function showDefenseCastStartFx(
  host: DefenseSpellDirectorHost,
  director: DefenseSpellChannelDirector,
  def: SpellDefinition,
  phase: "windup" | "channeling",
): void {
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  director.syncGroundCastTelegraphs(def, phase, 0, 0);
  syncDefenseHealChannelFx(host, def, phase, px, py);
  syncDefenseCastWindupFx(host, def, phase, px, py);
  syncDefenseConeOfFireIncinerateFx(host, def, phase, px, py);
  if (
    phase === "channeling" &&
    !host.channelAreaStarted &&
    def.mechanicType !== "channeled_cone"
  ) {
    director.startChanneledGroundZone(def);
  }
}

/** Cast interrupted (stick move / damage): drop telegraphs and free the input. */
function endChannel(
  host: DefenseSpellDirectorHost,
  director: DefenseSpellChannelDirector,
  dir: { x: number; y: number },
  shouldLockMeleeAimFacing: () => boolean,
): void {
  host.castBar.setVisible(false);
  host.telemetry?.recordSpellInterrupt();
  endDefenseConeOfFireIncinerateFx(host);
  director.clearGroundCastTelegraphs();
  director.clearSpellChannelState();
  director.resumeMovementFromStick(dir, shouldLockMeleeAimFacing);
}

/** Cast completed: flush the remaining ticks, resolve the spell, spawn linger. */
function completeChannel(
  host: DefenseSpellDirectorHost,
  director: DefenseSpellChannelDirector,
  channel: CompletedChannel,
  dir: { x: number; y: number },
  shouldLockMeleeAimFacing: () => boolean,
): void {
  host.castBar.setVisible(false);
  if (channel.def.mechanicType === "channeled_cone") {
    // Ticks the frame missed land now, with the fans that go with them.
    host.coneOfFireIncinerateFx?.onWaves(
      director.channelTicks.flushCone(channel.def),
    );
  }
  endDefenseConeOfFireIncinerateFx(host);
  if (isChanneledHealSpell(channel.def)) {
    director.channelTicks.flushHeal(channel.def);
  }
  const impactCenter = host.spellChannelArea;
  director.resolveSpellEffect(channel.def);
  director.spawnPostChannelLinger(channel.def);
  if (impactCenter && spellNeedsGroundAoeTelegraph(channel.def)) {
    director.pulseImpactAoeTelegraph(
      channel.def,
      impactCenter.x,
      impactCenter.y,
    );
  }
  director.clearGroundCastTelegraphs();
  director.clearSpellChannelState();
  if (channel.inputMode === "manual" && isStickMoving(dir.x, dir.y)) {
    director.resumeMovementFromStick(dir, shouldLockMeleeAimFacing);
  }
}

/** Spawn the damage zone for channeled / channeled-area spells once the channel starts. */
export function startDefenseChanneledGroundZone(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  mult: number,
): void {
  if (host.channelAreaStarted) return;
  const px = host.player.sprite.x;
  const py = host.player.sprite.y;
  const center = host.spellChannelArea ?? { x: px, y: py };
  if (
    def.mechanicType === "channeled_area" ||
    def.mechanicType === "channeled"
  ) {
    host.spellGroundZones.push(
      spawnGroundZone(
        host.scene,
        def,
        center.x,
        center.y,
        mult,
        host.timeNow(),
        {
          durationMs: def.channelMs,
          includeBurst: Boolean(def.burstDamage),
        },
      ),
    );
    host.channelAreaStarted = true;
    if (def.mechanicType === "channeled_area") {
      host.flashNova(center.x, center.y, host.wu(spellBlastRadiusWu(def)), {
        blastTextureKey: COMBAT_FX_TEXTURE.spellFireNova,
      });
      if (spellPlaysFireWhooshOnChanneledAreaStart(def)) {
        playFireWhooshSfx(host.scene);
      }
    }
  }
}

/** Linger damage-over-time zone + telegraph left behind after a channel completes. */
export function spawnDefensePostChannelLinger(
  host: DefenseSpellDirectorHost,
  def: SpellDefinition,
  mult: number,
  clearLingerAoeTelegraph: () => void,
): void {
  if (!def.lingerMs || def.lingerMs <= 0) return;
  const center = host.spellChannelArea ?? {
    x: host.player.sprite.x,
    y: host.player.sprite.y,
  };
  const radiusPx = host.wu(spellBlastRadiusWu(def));
  const zone = spawnGroundZone(
    host.scene,
    def,
    center.x,
    center.y,
    mult,
    host.timeNow(),
    {
      durationMs: def.lingerMs,
      lingerDot: true,
    },
  );
  if (def.id === "flamestrike") {
    const lingerFx = spawnFlamestrikeGroundFlamesLinger(
      host.scene,
      center.x,
      center.y,
      radiusPx,
      host.maskWorldObject,
    );
    zone.destroyLingerFx = lingerFx.destroy;
    clearLingerAoeTelegraph();
  } else {
    clearLingerAoeTelegraph();
    host.lingerAoeTelegraph = spawnSpellGroundAoeTelegraph(
      host.scene,
      center.x,
      center.y,
      radiusPx,
      spellGroundAoePalette(def),
      1,
      "channel",
    );
    registerSpellGroundAoeTelegraphWorld(
      host.lingerAoeTelegraph,
      host.maskWorldObject,
    );
    updateSpellGroundAoeTelegraph(host.lingerAoeTelegraph, 0, "channel", 1);
    host.flashNova(center.x, center.y, radiusPx, {
      blastTextureKey: COMBAT_FX_TEXTURE.spellFireNova,
    });
  }
  host.spellGroundZones.push(zone);
  if (spellPlaysFireWhooshOnChannelLinger(def)) {
    playFireWhooshSfx(host.scene);
  }
}
