# One-covariate replay

Baseline: 1 fights (nights 12–12), 0% won, slope +0.0 win points a night.
The baseline replay won/lost 0 of the source run's 1 saves the same way, so the pairs are not read as one fight replayed twice. Campaign-wave spawn positions are random per page unless the spawn roll is seeded (they come from Phaser's global `RND`, not the replay's seeds), so this replay met a different enemy layout.

Every variant is the same save with one input changed. Paired slopes are withheld until the baseline replay is the same fight again on every save; the per-variant win rates and slopes still stand.

| Variant | Wall HP | EHP | Control | Offence DPS | Fights | Real | Slope (points/night) | Paired Δ slope | Won / lost pairs | z |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 350 | 185 | 32% | 363 | 1 | 0% | +0.0 | – | – | – |
| control-swap | 350 | 185 | 28% | 367 | 1 | 100% | +0.0 | – | – | – |

| Night | baseline | control-swap |
|---|---|---|
| 12 | 0% | 100% |

