/**
 * Spell vamp: the player heals for a share of the spell damage they deal.
 *
 * The rate and the heal sink are installed by the defense scene, because the
 * combat rules reach neither gear stats nor the player directly. Everything
 * that damages an enemy through `DamageSystem` with a spell source feeds this,
 * plus gear procs whose damage is not physical, so the bar, bombs, DoTs, a
 * fire proc and Necrotic Bloom's shadow rider all heal.
 */

type SpellVampSink = {
  /** Current rate in percent (gear stats plus Requiem's per-ally window). */
  ratePct: () => number;
  /** Heal the player by whole HP. */
  heal: (amount: number) => void;
};

let sink: SpellVampSink | null = null;
/** Fractional HP carried between hits, so small ticks still add up. */
let carry = 0;

export function setSpellVampSink(next: SpellVampSink): void {
  sink = next;
  carry = 0;
}

export function clearSpellVampSink(): void {
  sink = null;
  carry = 0;
}

/** Called from `DamageSystem` for every spell hit the player lands. */
export function applySpellVampFromHit(damage: number): void {
  if (!sink || damage <= 0) return;
  const pct = sink.ratePct();
  if (pct <= 0) return;
  carry += (damage * pct) / 100;
  const whole = Math.floor(carry);
  if (whole <= 0) return;
  carry -= whole;
  sink.heal(whole);
}
