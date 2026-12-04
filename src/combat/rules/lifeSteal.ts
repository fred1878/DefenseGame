/**
 * Lifesteal on physical proc damage: the player heals for a share of the
 * damage a gear proc deals. Weapon hits pay lifesteal in `gear/gearProcs`;
 * proc damage that is physical lands through `DamageSystem`, which feeds this
 * sink instead of reaching gear.
 *
 * The heal (rate, low-health scale and fractional carry all live in gear) is
 * installed by the defense scene, because the combat rules reach neither gear
 * stats nor the player directly.
 */

type LifeStealSink = {
  /** Heal the player for `damage` at the current lifesteal rate. */
  healHit: (damage: number) => void;
};

let sink: LifeStealSink | null = null;
/** Night report: HP actually restored by a lifesteal heal. */
let healSink: ((healed: number) => void) | null = null;

export function setLifeStealSink(next: LifeStealSink): void {
  sink = next;
}

export function clearLifeStealSink(): void {
  sink = null;
}

export function setLifeStealHealSink(
  next: ((healed: number) => void) | null,
): void {
  healSink = next;
}

/** Report HP a lifesteal heal actually restored (overheal is not healing). */
export function noteLifeStealHeal(healed: number): void {
  if (healed > 0) healSink?.(healed);
}

/** Called from `DamageSystem` for every physical proc hit the player lands. */
export function applyLifeStealFromHit(damage: number): void {
  if (!sink || damage <= 0) return;
  sink.healHit(damage);
}
