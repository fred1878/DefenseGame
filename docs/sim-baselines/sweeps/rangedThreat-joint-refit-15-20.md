# rangedThreat isolation sweep

Every other knob pinned at docs/sim-baselines/power-model-joint-refit-15-20.json. Training: nights >= 18 (90 fights); held out: earlier nights (90 fights). Change is against the first value.

## Train (nights >= 18)

| rangedThreat | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| -2 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| -1.5 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| -1 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| -0.75 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| -0.5 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| -0.25 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| 0 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| 0.25 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| 0.5 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| 1 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| 1.5 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |
| 2 | 0.154 | 0.047–0.331 | +0.000 | 93% | 92% | 90 |

## Held out (earlier nights)

| rangedThreat | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| -2 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| -1.5 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| -1 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| -0.75 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| -0.5 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| -0.25 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| 0 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| 0.25 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| 0.5 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| 1 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| 1.5 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |
| 2 | 0.266 | 0.102–0.459 | +0.000 | 94% | 93% | 90 |

**Flat curve:** no value moved the predicted win chance by more than 0.7 points, and this model pins defenceWeight at 0, so the defence ratio is out of the power ratio: a knob that only enters through it (rangedThreat, crowdControl, exposure, the survivor terms) cannot be identified here. Sweep it on a model with defenceWeight > 0.

Content: waves@b542d5aa enemies@96855d46 player@8c6c0688 spells@40aa420b items@0279c286 model@de95cf62

