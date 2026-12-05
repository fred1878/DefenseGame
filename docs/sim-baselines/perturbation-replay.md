# One-covariate replay

Baseline: 14 fights (nights 7–20), 79% won, slope -4.6 ± 2.6 win points a night.
The baseline replay won/lost 10 of the source run's 14 saves the same way: a replayed save is not always the same fight again, so the paired slopes compare two fights.

Every variant is the same save with one input changed. Paired compares it with the baseline save by save (same night, tier and seed); z is the paired slope over its own standard error.

| Variant | Wall HP | EHP | Control | Offence DPS | Fights | Real | Slope (points/night) | Paired Δ slope | Won / lost pairs | z |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 414 | 519 | 42% | 552 | 14 | 79% | -4.6 ± 2.6 | – | – | – |
| armour×0.8 | 414 | 501 | 42% | 552 | 14 | 86% | -3.1 ± 2.3 | +1.5 ± 1.8 | 1 / 0 | 0.9 |
| armour×1.25 | 414 | 535 | 42% | 552 | 14 | 86% | +0.9 ± 2.5 | +5.5 ± 3.9 | 3 / 2 | 1.4 |
| control-swap | 414 | 519 | 39% | 556 | 14 | 93% | +0.7 ± 1.8 | +5.3 ± 3.4 | 3 / 1 | 1.6 |
| wall×0.8 | 331 | 519 | 42% | 552 | 14 | 79% | +0.7 ± 2.9 | +5.3 ± 4.4 | 3 / 3 | 1.2 |
| wall×1.25 | 518 | 519 | 42% | 552 | 14 | 86% | -4.0 ± 2.2 | +0.7 ± 3.3 | 2 / 1 | 0.2 |

| Night | baseline | armour×0.8 | armour×1.25 | control-swap | wall×0.8 | wall×1.25 |
|---|---|---|---|---|---|---|
| 7 | 100% | 100% | 100% | 100% | 100% | 100% |
| 8 | 100% | 100% | 100% | 100% | 100% | 100% |
| 9 | 100% | 100% | 100% | 100% | 100% | 100% |
| 10 | 100% | 100% | 100% | 100% | 100% | 100% |
| 11 | 100% | 100% | 100% | 100% | 100% | 100% |
| 12 | 100% | 100% | 0% | 0% | 0% | 100% |
| 13 | 100% | 100% | 0% | 100% | 0% | 100% |
| 14 | 100% | 100% | 100% | 100% | 0% | 100% |
| 15 | 100% | 100% | 100% | 100% | 100% | 100% |
| 16 | 0% | 0% | 100% | 100% | 100% | 0% |
| 17 | 0% | 100% | 100% | 100% | 100% | 100% |
| 18 | 0% | 0% | 100% | 100% | 100% | 100% |
| 19 | 100% | 100% | 100% | 100% | 100% | 100% |
| 20 | 100% | 100% | 100% | 100% | 100% | 0% |

