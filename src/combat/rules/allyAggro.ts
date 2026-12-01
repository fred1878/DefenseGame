/**
 * The player damaged an enemy: the wraith's targeting rule ("hold the target
 * you damaged") hangs off this. `DamageSystem` reports it for every hit that is
 * not an ally's own, so a DoT tick counts as much as a swing.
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
