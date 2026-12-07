# defenceWeight isolation sweep

Every other knob pinned at the refit. Training: nights >= 18 (90 fights); held out: earlier nights (90 fights). Change is against the first value.

## Train (nights >= 18)

| defenceWeight | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0.1 | 0.623 | 0.461–0.811 | +0.000 | 78% | 76% | 90 |
| 0.3 | 0.662 | 0.490–0.851 | +0.039 | 80% | 76% | 90 |
| 0.5 | 0.721 | 0.525–0.928 | +0.097 | 81% | 76% | 90 |

## Held out (earlier nights)

| defenceWeight | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0.1 | 0.472 | 0.353–0.618 | +0.000 | 79% | 82% | 90 |
| 0.3 | 0.469 | 0.341–0.615 | -0.003 | 81% | 82% | 90 |
| 0.5 | 0.485 | 0.342–0.648 | +0.012 | 82% | 82% | 90 |

