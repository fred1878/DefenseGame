# One-covariate replay

Baseline: 54 fights (nights 18–20), 70% won, slope +2.8 ± 7.7 win points a night.
The baseline replay won/lost 54 of the source run's 54 saves the same way.

Every variant is the same save with one input changed. Paired compares it with the baseline save by save (same night, tier and seed); z is the paired slope over its own standard error.

| Variant | Wall HP | EHP | Control | Offence DPS | Fights | Real | Slope (points/night) | Paired Δ slope | Won / lost pairs | z |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 474 | 1209 | 29% | 657 | 54 | 70% | +2.8 ± 7.7 | – | – | – |
| armour×0.8 | 474 | 1130 | 29% | 657 | 54 | 70% | -2.8 ± 7.7 | -5.6 ± 3.2 | 1 / 1 | -1.7 |
| armour×1.25 | 474 | 1275 | 29% | 657 | 54 | 70% | +2.8 ± 7.7 | +0.0 ± 0.0 | 0 / 0 | – |
| control-swap | 474 | 1209 | 25% | 663 | 54 | 80% | +0.0 ± 6.8 | -2.8 ± 9.9 | 12 / 7 | -0.3 |
| wall×0.8 | 379 | 1209 | 29% | 657 | 54 | 70% | +2.8 ± 7.7 | +0.0 ± 0.0 | 0 / 0 | – |
| wall×1.25 | 593 | 1209 | 29% | 657 | 54 | 70% | +2.8 ± 7.7 | +0.0 ± 0.0 | 0 / 0 | – |

| Night | baseline | armour×0.8 | armour×1.25 | control-swap | wall×0.8 | wall×1.25 |
|---|---|---|---|---|---|---|
| 18 | 61% | 67% | 61% | 89% | 61% | 61% |
| 19 | 83% | 83% | 83% | 61% | 83% | 83% |
| 20 | 67% | 61% | 67% | 89% | 67% | 67% |

Content: waves@f2255236 enemies@96855d46 player@8c6c0688 spells@98f9f382 items@0279c286 model@shipped

