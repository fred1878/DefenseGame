# threatScale isolation sweep

Every other knob pinned at the refit. Training: nights >= 18 (90 fights); held out: earlier nights (90 fights). Change is against the first value.

## Train (nights >= 18)

| threatScale | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0.8 | 0.615 | 0.451–0.802 | +0.000 | 78% | 76% | 90 |
| 1 | 0.615 | 0.458–0.795 | -0.000 | 77% | 76% | 90 |
| 1.2 | 0.615 | 0.461–0.790 | -0.000 | 76% | 76% | 90 |

## Held out (earlier nights)

| threatScale | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0.8 | 0.484 | 0.353–0.638 | +0.000 | 78% | 83% | 90 |
| 1 | 0.488 | 0.362–0.634 | +0.004 | 77% | 83% | 90 |
| 1.2 | 0.491 | 0.370–0.631 | +0.007 | 76% | 83% | 90 |

