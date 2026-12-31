import { gearSpellCooldownMul } from "../../gear/gearRuntime";
import {
  spellById,
  type SpellDefinition,
  type SpellId,
} from "../../content/spells";
import { spellCastMs } from "../../content/spellTargeting";
import { playerStatusIsSilenced } from "./playerStatusRuntime";
import { stickDeflectionInterruptsCast } from "./spellStickInterrupt";

export type ChannelUpdateResult =
  | { type: "idle" }
  | { type: "windup"; progress: number; spellId: SpellId }
  | { type: "channeling"; progress: number; spellId: SpellId }
  | { type: "interrupted"; spellId: SpellId }
  | {
      type: "completed";
      spellId: SpellId;
      def: SpellDefinition;
      inputMode: SpellCastInputMode;
    };

/** Movement during windup/channel cancels the cast (auto or manual). */
export type SpellCastInputMode = "manual" | "auto";

export type SpellCastControllerOptions = {
  /** When true, casts are never blocked by cooldown and none are armed. */
  zeroSpellCooldown?: () => boolean;
};

/** Spell cooldown after gear cooldown reduction for that spell. */
function gearCooldownMs(def: SpellDefinition): number {
  return def.cooldownMs * gearSpellCooldownMul(def.id);
}

export class SpellCastController {
  private readonly zeroSpellCooldown: () => boolean;
  private activeSpellId: SpellId | null = null;
  private windupElapsedMs = 0;
  private windupDurationMs = 0;
  private channelElapsedMs = 0;
  private channelDurationMs = 0;
  private inChannel = false;
  private castInputMode: SpellCastInputMode = "auto";
  /** Windup a stick/aim change cannot cancel (Swing). */
  private activeUninterruptible = false;
  /** Windup that keeps the hero moving (walks during the cast). */
  private activeCastWhileMoving = false;
  private activeCastMoveSpeedPct = 100;
  /** Stick deflection when windup/channel started; interrupt only on aim angle change. */
  private moveInterruptBaselineX = 0;
  private moveInterruptBaselineY = 0;
  private readonly cooldownRemainingMs = new Map<SpellId, number>();

  constructor(options: SpellCastControllerOptions = {}) {
    this.zeroSpellCooldown = options.zeroSpellCooldown ?? (() => false);
  }

  getCastInputMode(): SpellCastInputMode {
    return this.castInputMode;
  }

  /** True while a windup lets the hero keep moving (a moving cast). */
  castAllowsMovement(): boolean {
    return (
      this.activeSpellId !== null &&
      this.activeCastWhileMoving &&
      !this.inChannel
    );
  }

  /** Move speed percent during a moving cast (100 when the cast is rooted). */
  castMoveSpeedPct(): number {
    return this.activeCastMoveSpeedPct;
  }

  isChanneling(): boolean {
    return this.activeSpellId !== null;
  }

  getActiveSpellId(): SpellId | null {
    return this.activeSpellId;
  }

  getChannelProgress(): number {
    if (!this.activeSpellId) return 0;
    if (!this.inChannel) {
      if (this.windupDurationMs <= 0) return 0;
      return Math.min(1, this.windupElapsedMs / this.windupDurationMs);
    }
    if (this.channelDurationMs <= 0) return 1;
    return Math.min(1, this.channelElapsedMs / this.channelDurationMs);
  }

  /** Length of the current windup or channel phase, in ms (0 when idle). */
  getCastPhaseMs(): number {
    if (!this.activeSpellId) return 0;
    return this.inChannel ? this.channelDurationMs : this.windupDurationMs;
  }

  /** Windup vs effect channel for HUD and cast bar styling. */
  getCastPhase(): "windup" | "channeling" | null {
    if (!this.activeSpellId) return null;
    if (this.inChannel) return "channeling";
    if (this.windupDurationMs > 0) return "windup";
    if (this.channelDurationMs > 0) return "channeling";
    return null;
  }

  getCooldownRemaining(spellId: SpellId): number {
    if (this.zeroSpellCooldown()) return 0;
    return this.cooldownRemainingMs.get(spellId) ?? 0;
  }

  /** Stutter: every spell is ready again. */
  resetCooldowns(): void {
    this.cooldownRemainingMs.clear();
  }

  /** Second Cut: take `ms` off every cooldown that is still running. */
  reduceCooldowns(ms: number): void {
    if (ms > 0) this.shiftCooldowns(ms);
  }

  tickCooldowns(deltaMs: number): void {
    this.shiftCooldowns(deltaMs);
  }

  /** Move every running cooldown `ms` closer to zero, dropping finished ones. */
  private shiftCooldowns(ms: number): void {
    for (const [id, remain] of this.cooldownRemainingMs) {
      const next = Math.max(0, remain - ms);
      if (next <= 0) this.cooldownRemainingMs.delete(id);
      else this.cooldownRemainingMs.set(id, next);
    }
  }

  /** Begin windup, channel, or instant cast. Returns false if blocked. */
  tryBeginCast(
    spellId: SpellId,
    inputMode: SpellCastInputMode = "auto",
    stickX = 0,
    stickY = 0,
  ): SpellDefinition | "channel" | "windup" | false {
    if (playerStatusIsSilenced()) return false;
    if (this.isChanneling()) return false;
    const def = spellById(spellId);
    if (!def) return false;
    if (this.spellOnCooldown(spellId)) return false;

    const castMs = spellCastMs(def);
    const hasChannel = def.channelMs > 0;

    if (castMs <= 0 && !hasChannel) {
      this.armSpellCooldown(spellId, def);
      return def;
    }

    this.castInputMode = inputMode;
    this.activeUninterruptible = def.castUninterruptible === true;
    this.activeCastWhileMoving = def.castWhileMoving === true;
    this.activeCastMoveSpeedPct = def.castMoveSpeedPct ?? 100;
    this.moveInterruptBaselineX = stickX;
    this.moveInterruptBaselineY = stickY;
    this.activeSpellId = spellId;
    this.windupElapsedMs = 0;
    this.windupDurationMs = castMs;
    this.channelElapsedMs = 0;
    this.channelDurationMs = hasChannel ? def.channelMs : 0;
    this.inChannel = castMs <= 0 && hasChannel;
    if (this.inChannel) this.armChannelStartCooldown(spellId, def);
    if (castMs > 0) return "windup";
    return "channel";
  }

  updateChannel(
    deltaMs: number,
    stickX: number,
    stickY: number,
  ): ChannelUpdateResult {
    if (!this.activeSpellId) return { type: "idle" };

    if (this.stickAimChangeCancelsCast(stickX, stickY)) {
      const id = this.activeSpellId;
      this.clearCast();
      return { type: "interrupted", spellId: id };
    }

    const spellId = this.activeSpellId;

    if (!this.inChannel && this.windupDurationMs > 0) {
      this.windupElapsedMs += deltaMs;
      if (this.windupElapsedMs < this.windupDurationMs) {
        return {
          type: "windup",
          progress: this.getChannelProgress(),
          spellId,
        };
      }
      if (this.channelDurationMs > 0) {
        this.inChannel = true;
        const def = spellById(spellId);
        if (def) this.armChannelStartCooldown(spellId, def);
      } else {
        const def = spellById(spellId);
        const inputMode = this.castInputMode;
        this.clearCast();
        if (!def) return { type: "idle" };
        this.armSpellCooldown(spellId, def);
        return { type: "completed", spellId, def, inputMode };
      }
    }

    // A cast with a positive channel duration always arms `inChannel` above,
    // so the channel clock runs on every frame that reaches here.
    this.inChannel = true;
    this.channelElapsedMs += deltaMs;
    if (this.channelElapsedMs < this.channelDurationMs) {
      return {
        type: "channeling",
        progress: this.getChannelProgress(),
        spellId,
      };
    }

    const def = spellById(spellId);
    const inputMode = this.castInputMode;
    this.clearCast();
    if (!def) return { type: "idle" };
    if (!this.cooldownArmedDuringChannel(spellId, def)) {
      this.armSpellCooldown(spellId, def);
    }
    return { type: "completed", spellId, def, inputMode };
  }

  cancelChannel(): void {
    this.clearCast();
  }

  /**
   * A stick aim change cancels a running windup or channel. An uninterruptible
   * windup ignores the stick; a channel that follows one (no shipped row
   * combines the two) would still be interruptible.
   */
  private stickAimChangeCancelsCast(stickX: number, stickY: number): boolean {
    if (this.activeCastWhileMoving && !this.inChannel) return false;
    if (this.activeUninterruptible && !this.inChannel) return false;
    return stickDeflectionInterruptsCast(
      stickX,
      stickY,
      this.moveInterruptBaselineX,
      this.moveInterruptBaselineY,
    );
  }

  /** Channeled spells arm CD when channeling begins, not when the channel ends. */
  private armChannelStartCooldown(
    spellId: SpellId,
    def: SpellDefinition,
  ): void {
    if (def.channelMs > 0) this.armSpellCooldown(spellId, def);
  }

  private spellOnCooldown(spellId: SpellId): boolean {
    if (this.zeroSpellCooldown()) return false;
    return (this.cooldownRemainingMs.get(spellId) ?? 0) > 0;
  }

  private armSpellCooldown(spellId: SpellId, def: SpellDefinition): void {
    if (this.zeroSpellCooldown()) return;
    const ms = gearCooldownMs(def);
    if (ms <= 0) this.cooldownRemainingMs.delete(spellId);
    else this.cooldownRemainingMs.set(spellId, ms);
  }

  private cooldownArmedDuringChannel(
    _spellId: SpellId,
    def: SpellDefinition,
  ): boolean {
    return def.channelMs > 0;
  }

  /** Drops windup or channel when silence lands mid-cast. */
  cancelForSilence(): void {
    if (!this.activeSpellId) return;
    this.clearCast();
  }

  private clearCast(): void {
    this.activeSpellId = null;
    this.activeUninterruptible = false;
    this.activeCastWhileMoving = false;
    this.activeCastMoveSpeedPct = 100;
    this.windupElapsedMs = 0;
    this.windupDurationMs = 0;
    this.channelElapsedMs = 0;
    this.channelDurationMs = 0;
    this.inChannel = false;
    this.castInputMode = "auto";
    this.moveInterruptBaselineX = 0;
    this.moveInterruptBaselineY = 0;
  }
}
