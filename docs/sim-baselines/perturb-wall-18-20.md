# One-covariate replay

Baseline: 54 fights (nights 18–20), 69% won, slope +11.1 ± 7.7 win points a night.
The baseline replay won/lost 31 of the source run's 54 saves the same way, so the pairs are not read as one fight replayed twice.
Campaign-wave spawn positions are random per page unless the spawn roll is seeded, so a campaign-wave save can replay as a different fight.

Every variant is the same save with one input changed. Paired slopes are withheld until the baseline replay is the same fight again on every save; the per-variant win rates and slopes still stand.

| Variant | Wall HP | EHP | Control | Offence DPS | Fights | Real | Slope (points/night) | Paired Δ slope | Won / lost pairs | z |
|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 474 | 1209 | 29% | 657 | 54 | 69% | +11.1 ± 7.7 | – | – | – |
| armour×0.8 | 474 | 1130 | 29% | 657 | 54 | 70% | +8.3 ± 7.7 | – | – | – |
| armour×1.25 | 474 | 1275 | 29% | 657 | 54 | 70% | +13.9 ± 7.5 | – | – | – |
| control-swap | 474 | 1209 | 25% | 663 | 54 | 76% | -5.6 ± 7.2 | – | – | – |
| wall×1.2 | 569 | 1209 | 29% | 657 | 54 | 70% | +8.3 ± 7.7 | – | – | – |
| wall×1.4 | 664 | 1209 | 29% | 657 | 54 | 72% | +5.6 ± 7.6 | – | – | – |
| wall×1.6 | 759 | 1209 | 29% | 657 | 54 | 76% | +5.6 ± 7.2 | – | – | – |

| Night | baseline | armour×0.8 | armour×1.25 | control-swap | wall×1.2 | wall×1.4 | wall×1.6 |
|---|---|---|---|---|---|---|---|
| 18 | 50% | 56% | 50% | 89% | 56% | 61% | 67% |
| 19 | 83% | 83% | 83% | 61% | 83% | 83% | 83% |
| 20 | 72% | 72% | 78% | 78% | 72% | 72% | 78% |

