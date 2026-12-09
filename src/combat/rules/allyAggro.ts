/**
 * The player damaged an enemy: the wraith's targeting rule ("hold the target
 * you damaged") hangs off this. `DamageSystem` reports direct hits only, so a
 * burn's ticks and a channel's ticks do not each send another wraith.
 */
type PlayerDamagedEnemySink = (enemyId: string) => void;

let sink: PlayerDamagedEnemySink | null = null;

export function setPlayerDamagedEnemySink(
  next: PlayerDamagedEnemySink | null,
): void {
  sink = next;
}

export function notePlayerDamagedEnemy(enemyId: string): void {
  sink?.(enemyId);
}
