# Enemy AI: path distance vs straight-line distance

Reference for **when movement and targeting use breach-aware A* path cost** versus **Euclidean / geometric distance**. Path cost is the A* `gScore` at the goal (`PathFindResult.pathCost`), including structure `extraCost` from the same rules as `replanEnemyPath`.

## Playbook

| Use path cost | Use straight-line (or LOS) |
| --- | --- |
| Choosing **where to walk** through obstacles and breachable solids | **Combat range** rings (melee standoff, ranged min/max band, javelineer kite) |
| Fast-sapper **turret vs wall** standing goal (`sapperTurretGoalIfShorterPath`) | **Player aggro** entry (`hasLivePlayerAggro`: radius, then optional LOS) |
| Enemy **path replans** (`findPath` / `enemyGoalPathFind`) | **Turret target priority** among in-range enemies (`pickTurretTarget`: advance toward wall, tie-break by distance to turret) |
| Retreat goal blending uses path waypoints; threat distance for retreat *direction* is Euclidean | **Ward** slot offset, **blink** landing bearing, **charger** wind-up distance |
| Nearest point on a structure **footprint** as the path *goal* (not the comparison metric) | Stuck / waypoint "close enough" checks along an existing path |

**Rule of thumb:** if the decision is "which tile or approach point should I path toward through the field?", use path cost. If the decision is "am I in range to shoot / swing / trigger aggro?", use geometry.

**Sapper turret margin:** `structures.json` → `breach.sapperTurretPathMarginCells` (default 4). A turret must beat the wall path by at least that many nav cells to take the goal; a sapper already committed to a turret keeps it unless the wall path is better by that margin.

**Profiling:** `npm run perf:sapper-path` prints how many turret pathfinds run per sapper pick (see `src/ai/sapperPathPick.perf.test.ts`). If medians stay low (≈ living turret count) no cap is needed; if layouts routinely place dozens of turrets, consider pre-filtering candidates by rect distance before path cost.

## Audit (Dec 2025)

| Location | Metric | Path-aware? | Notes |
| --- | --- | --- | --- |
| `brainShared.resolveEnemyTarget` | Player aggro radius | No (Euclidean + LOS) | Correct: aggro is sensory, not routing |
| `brainShared.replanEnemyPath` / `enemyGoalPathFind` | Goal | Yes | Canonical movement |
| `brainShared.sapperTurretGoalIfShorterPath` | Turret vs wall | Yes | Was rect distance pre-#880 |
| `sapperWallSiegeGoal` | Committed turret approach | Partial | Between replans keeps rect nearest point; re-pick uses path cost |
| `movement.shouldHoldAtWallMelee` | Distance to wall hit point | No | Melee standoff on wall column |
| `structureCombat.pickTurretTarget` | Advance + range rings | No | Design: shoot the most advanced in-range enemy |
| `behaviors/rangedKite`, `charger`, `ward`, etc. | Kit tuning distances | No | Combat spacing, not global routing |
| `pathfinding/los.hasLineOfSight` | Aggro / ranged line tests | No | LOS ≠ walkable path |

No other enemy behaviors were found that **choose between alternative walk goals** using only straight-line distance after the sapper fix. Future work: only if a behavior picks among multiple structures or lanes without calling `findPath` for each candidate.