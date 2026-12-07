# graceSec isolation sweep

Every other knob pinned at the refit. Training: nights >= 18 (90 fights); held out: earlier nights (90 fights). Change is against the first value.

## Train (nights >= 18)

| graceSec | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 5 | 0.666 | 0.518–0.831 | +0.000 | 69% | 73% | 90 |
| 10 | 0.663 | 0.512–0.832 | -0.003 | 70% | 73% | 90 |
| 20 | 0.660 | 0.501–0.837 | -0.006 | 72% | 73% | 90 |
| 45 | 0.663 | 0.486–0.862 | -0.003 | 77% | 73% | 90 |

## Held out (earlier nights)

| graceSec | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 5 | 0.543 | 0.444–0.665 | +0.000 | 68% | 83% | 90 |
| 10 | 0.532 | 0.429–0.657 | -0.012 | 70% | 83% | 90 |
| 20 | 0.513 | 0.406–0.645 | -0.030 | 72% | 83% | 90 |
| 45 | 0.488 | 0.362–0.637 | -0.055 | 77% | 83% | 90 |

