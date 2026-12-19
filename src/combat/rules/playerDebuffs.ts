/** One debuff applied when an enemy kit damages the player. */
export type EnemyOnHitPlayerDebuff =
  | { kind: "grievous"; ms: number; healReceivedPct: number }
  | { kind: "chilled"; ms: number; slowPct: number }
  | { kind: "dazed"; ms: number; slowPct: number }
  | { kind: "weakened"; ms: number; damageDealtPct: number }
  | { kind: "silence"; ms: number };

export class PlayerStatusMap {
  private grievousPct = 0;
  private grievousRemainingMs = 0;
  private chilledPct = 0;
  private chilledRemainingMs = 0;
  private dazedPct = 0;
  private dazedRemainingMs = 0;
  private weakenedPct = 0;
  private weakenedRemainingMs = 0;
  private silenceRemainingMs = 0;

  applyDebuffs(debuffs: readonly EnemyOnHitPlayerDebuff[]): void {
    for (const d of debuffs) this.applyOne(d);
  }

  private applyOne(d: EnemyOnHitPlayerDebuff): void {
    switch (d.kind) {
      case "grievous":
        this.grievousPct = Math.max(
          d.healReceivedPct,
          this.grievousRemainingMs > 0 ? this.grievousPct : 0,
        );
        this.grievousRemainingMs = Math.max(d.ms, this.grievousRemainingMs);
        break;
      case "chilled":
        this.chilledPct = Math.max(
          d.slowPct,
          this.chilledRemainingMs > 0 ? this.chilledPct : 0,
        );
        this.chilledRemainingMs = Math.max(d.ms, this.chilledRemainingMs);
        break;
      case "dazed":
        this.dazedPct = Math.max(
          d.slowPct,
          this.dazedRemainingMs > 0 ? this.dazedPct : 0,
        );
        this.dazedRemainingMs = Math.max(d.ms, this.dazedRemainingMs);
        break;
      case "weakened":
        this.weakenedPct = Math.max(
          d.damageDealtPct,
          this.weakenedRemainingMs > 0 ? this.weakenedPct : 0,
        );
        this.weakenedRemainingMs = Math.max(d.ms, this.weakenedRemainingMs);
        break;
      case "silence":
        this.silenceRemainingMs = Math.max(d.ms, this.silenceRemainingMs);
        break;
      default:
        break;
    }
  }

  tick(deltaMs: number): void {
    this.grievousRemainingMs = Math.max(0, this.grievousRemainingMs - deltaMs);
    if (this.grievousRemainingMs <= 0) this.grievousPct = 0;
    this.chilledRemainingMs = Math.max(0, this.chilledRemainingMs - deltaMs);
    if (this.chilledRemainingMs <= 0) this.chilledPct = 0;
    this.dazedRemainingMs = Math.max(0, this.dazedRemainingMs - deltaMs);
    if (this.dazedRemainingMs <= 0) this.dazedPct = 0;
    this.weakenedRemainingMs = Math.max(0, this.weakenedRemainingMs - deltaMs);
    if (this.weakenedRemainingMs <= 0) this.weakenedPct = 0;
    this.silenceRemainingMs = Math.max(0, this.silenceRemainingMs - deltaMs);
  }

  /** Healing received multiplier (1 = full heals). */
  healingMult(): number {
    if (this.grievousRemainingMs <= 0 || this.grievousPct <= 0) return 1;
    return Math.max(0, 1 - this.grievousPct / 100);
  }

  /** Move speed multiplier from chilled and dazed (strongest slow wins). */
  moveSpeedMult(): number {
    const slowPct = Math.max(
      this.chilledRemainingMs > 0 ? this.chilledPct : 0,
      this.dazedRemainingMs > 0 ? this.dazedPct : 0,
    );
    if (slowPct <= 0) return 1;
    return Math.max(0.2, 1 - slowPct / 100);
  }

  /** Weapon damage dealt multiplier (1 = full damage). */
  weaponDamageMult(): number {
    if (this.weakenedRemainingMs <= 0 || this.weakenedPct <= 0) return 1;
    return Math.max(0, 1 - this.weakenedPct / 100);
  }

  isSilenced(): boolean {
    return this.silenceRemainingMs > 0;
  }

  grievousActive(): boolean {
    return this.grievousRemainingMs > 0 && this.grievousPct > 0;
  }

  chilledActive(): boolean {
    return this.chilledRemainingMs > 0 && this.chilledPct > 0;
  }

  dazedActive(): boolean {
    return this.dazedRemainingMs > 0 && this.dazedPct > 0;
  }

  weakenedActive(): boolean {
    return this.weakenedRemainingMs > 0 && this.weakenedPct > 0;
  }

  /** Active grievous strength for UI copy (0 when inactive). */
  grievousHealReceivedPct(): number {
    return this.grievousActive() ? this.grievousPct : 0;
  }

  chilledSlowPct(): number {
    return this.chilledActive() ? this.chilledPct : 0;
  }

  dazedSlowPct(): number {
    return this.dazedActive() ? this.dazedPct : 0;
  }

  weakenedDamageDealtPct(): number {
    return this.weakenedActive() ? this.weakenedPct : 0;
  }

  grievousRemaining(): number {
    return this.grievousRemainingMs;
  }

  chilledRemaining(): number {
    return this.chilledRemainingMs;
  }

  dazedRemaining(): number {
    return this.dazedRemainingMs;
  }

  weakenedRemaining(): number {
    return this.weakenedRemainingMs;
  }

  silenceRemaining(): number {
    return this.silenceRemainingMs;
  }
}
