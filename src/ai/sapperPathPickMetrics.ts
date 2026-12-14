/** Dev/perf counters for `sapperTurretGoalIfShorterPath` (opt-in via `resetSapperPathPickMetrics`). */
export type SapperPathPickMetrics = {
  /** Times `sapperTurretGoalIfShorterPath` ran a full comparison. */
  picks: number;
  /** Living turrets considered (one pathfind each, plus one for the wall). */
  turretEvals: number;
  /** Picks that chose a turret over the wall standing goal. */
  choseTurret: number;
};

let metrics: SapperPathPickMetrics = {
  picks: 0,
  turretEvals: 0,
  choseTurret: 0,
};

export function resetSapperPathPickMetrics(): void {
  metrics = { picks: 0, turretEvals: 0, choseTurret: 0 };
}

export function getSapperPathPickMetrics(): Readonly<SapperPathPickMetrics> {
  return metrics;
}

export function recordSapperPathPick(
  turretsConsidered: number,
  choseTurret: boolean,
): void {
  metrics.picks += 1;
  metrics.turretEvals += turretsConsidered;
  if (choseTurret) metrics.choseTurret += 1;
}
