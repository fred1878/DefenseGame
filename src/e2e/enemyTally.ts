import type { EnemyTally, EnemyTallyRow } from "../sim/economy/fights";

export type { EnemyTally, EnemyTallyRow } from "../sim/economy/fights";

/**
 * E2E-only per-enemy telemetry for the real-fight harness
 * (`npm run sim:fights`): what each enemy id did over a night, so the
 * challenge price (`hp × dps`, docs/ENEMY_CHALLENGE.md) can be compared with
 * what the fights show.
 *
 * `spawned` counts wave bodies as they enter play (a split child is not one),
 * `aliveSec` is summed from the enemy tick's game-time delta (so it stays right
 * in fixed-step runs), the
 * player channels are attributed from the saved instance id, and the wall
 * channel from the body that swung at it. A blocked (aegis) hit deals no HP
 * and is not counted, the same rule `castTally.taken` uses.
 */
let rows = new Map<string, EnemyTallyRow>();
/** Spawned instance id → enemy id, so a hit can name the body that dealt it. */
let owners = new Map<string, string>();

function rowFor(defId: string): EnemyTallyRow {
  const found = rows.get(defId);
  if (found) return found;
  const row: EnemyTallyRow = {
    spawned: 0,
    hits: 0,
    playerDamage: 0,
    wallDamage: 0,
    aliveSec: 0,
  };
  rows.set(defId, row);
  return row;
}

export function resetEnemyTally(): void {
  rows = new Map();
  owners = new Map();
}

/** A wave body entered play. `instanceId` is its per-spawn id (`e12`). */
export function recordEnemySpawned(defId: string, instanceId: string): void {
  rowFor(defId).spawned += 1;
  owners.set(instanceId, defId);
}

/**
 * A splitter's child entered play. It fights under its parent's id, so its
 * hits still land on that row, but it is not a body the wave paid for, and the
 * per-body columns stay the wave's own count.
 */
export function recordEnemyChildSpawned(
  defId: string,
  instanceId: string,
): void {
  owners.set(instanceId, defId);
}

/** Game milliseconds a live body spent on the map (the enemy tick's delta). */
export function recordEnemyAlive(defId: string, ms: number): void {
  if (!(ms > 0)) return;
  rowFor(defId).aliveSec += ms / 1000;
}

/** One enemy hit removed `amount` HP from the player. */
export function recordEnemyPlayerHit(instanceId: string, amount: number): void {
  if (!(amount > 0)) return;
  const defId = owners.get(instanceId);
  if (!defId) return;
  const row = rowFor(defId);
  row.hits += 1;
  row.playerDamage += amount;
}

/** One enemy hit removed `amount` HP from the night wall. */
export function recordEnemyWallHit(defId: string, amount: number): void {
  if (!(amount > 0)) return;
  rowFor(defId).wallDamage += amount;
}

/** Copy of the tally since the last reset. */
export function enemyTally(): EnemyTally {
  const out: EnemyTally = {};
  for (const [defId, row] of rows) out[defId] = { ...row };
  return out;
}
