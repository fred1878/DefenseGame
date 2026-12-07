# One-covariate replay

Baseline: 54 fights (nights 18–20), 93% won, slope +0.0 ± 4.4 win points a night.
The baseline replay won/lost 54 of the source run's 54 saves the same way.

Every variant is the same save with one input changed. Paired compares it with the baseline save by save (same night, tier and seed); z is the paired slope over its own standard error.

| Variant | Wall HP | EHP | Control | Offence DPS | Fights | Real | Slope (points/night) | Paired Δ slope | Won / lost pairs | z |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 474 | 1209 | 29% | 657 | 54 | 93% | +0.0 ± 4.4 | – | – | – |
| armour×0.8 | 474 | 1130 | 29% | 657 | 54 | 89% | +5.6 ± 5.3 | +5.6 ± 3.1 | 0 / 2 | 1.8 |
| armour×1.25 | 474 | 1275 | 29% | 657 | 54 | 93% | +0.0 ± 4.4 | +0.0 ± 0.0 | 0 / 0 | – |
| control-swap | 474 | 1209 | 25% | 663 | 54 | 96% | +2.8 ± 3.2 | +2.8 ± 3.2 | 2 / 0 | 0.9 |
| wall×1.2 | 569 | 1209 | 29% | 657 | 54 | 93% | +0.0 ± 4.4 | +0.0 ± 0.0 | 0 / 0 | – |
| wall×1.4 | 664 | 1209 | 29% | 657 | 54 | 93% | +0.0 ± 4.4 | +0.0 ± 0.0 | 0 / 0 | – |
| wall×1.6 | 759 | 1209 | 29% | 657 | 54 | 93% | +0.0 ± 4.4 | +0.0 ± 0.0 | 0 / 0 | – |

| Night | baseline | armour×0.8 | armour×1.25 | control-swap | wall×1.2 | wall×1.4 | wall×1.6 |
|---|---|---|---|---|---|---|---|
| 18 | 94% | 83% | 94% | 94% | 94% | 94% | 94% |
| 19 | 89% | 89% | 89% | 94% | 89% | 89% | 89% |
| 20 | 94% | 94% | 94% | 100% | 94% | 94% | 94% |

