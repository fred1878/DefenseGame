# One-covariate replay

Baseline: 14 fights (nights 7–20), 93% won, slope +0.7 ± 1.8 win points a night.
The baseline replay won/lost 13 of the source run's 14 saves the same way, so the pairs are not read as one fight replayed twice.

Every variant is the same save with one input changed. Paired slopes are withheld until the baseline replay is the same fight again on every save; the per-variant win rates and slopes still stand.

| Variant | Wall HP | EHP | Control | Offence DPS | Fights | Real | Slope (points/night) | Paired Δ slope | Won / lost pairs | z |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 414 | 442 | 43% | 507 | 14 | 93% | +0.7 ± 1.8 | – | – | – |
| armour×0.8 | 414 | 412 | 43% | 507 | 14 | 93% | -1.1 ± 1.8 | – | – | – |
| armour×1.25 | 414 | 469 | 43% | 507 | 14 | 86% | +0.0 ± 2.5 | – | – | – |
| control-swap | 414 | 442 | 39% | 512 | 14 | 100% | +0.0 ± 0.0 | – | – | – |
| wall×0.8 | 331 | 442 | 43% | 507 | 14 | 79% | -0.2 ± 2.9 | – | – | – |
| wall×1.25 | 518 | 442 | 43% | 507 | 14 | 100% | +0.0 ± 0.0 | – | – | – |

| Night | baseline | armour×0.8 | armour×1.25 | control-swap | wall×0.8 | wall×1.25 |
|---|---|---|---|---|---|---|
| 7 | 100% | 100% | 100% | 100% | 100% | 100% |
| 8 | 100% | 100% | 100% | 100% | 100% | 100% |
| 9 | 100% | 100% | 100% | 100% | 100% | 100% |
| 10 | 100% | 100% | 100% | 100% | 100% | 100% |
| 11 | 100% | 100% | 0% | 100% | 100% | 100% |
| 12 | 0% | 100% | 100% | 100% | 0% | 100% |
| 13 | 100% | 100% | 100% | 100% | 0% | 100% |
| 14 | 100% | 100% | 100% | 100% | 100% | 100% |
| 15 | 100% | 100% | 100% | 100% | 100% | 100% |
| 16 | 100% | 0% | 0% | 100% | 0% | 100% |
| 17 | 100% | 100% | 100% | 100% | 100% | 100% |
| 18 | 100% | 100% | 100% | 100% | 100% | 100% |
| 19 | 100% | 100% | 100% | 100% | 100% | 100% |
| 20 | 100% | 100% | 100% | 100% | 100% | 100% |

