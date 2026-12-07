# offenceWeight isolation sweep

Every other knob pinned at the refit. Training: nights >= 18 (90 fights); held out: earlier nights (90 fights). Change is against the first value.

## Train (nights >= 18)

| offenceWeight | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0 | 0.879 | 0.822–0.936 | +0.000 | 36% | 76% | 90 |
| 0.5 | 0.651 | 0.594–0.712 | -0.227 | 56% | 76% | 90 |
| 1 | 0.595 | 0.474–0.738 | -0.284 | 70% | 76% | 90 |
| 1.3 | 0.615 | 0.451–0.810 | -0.264 | 77% | 76% | 90 |

## Held out (earlier nights)

| offenceWeight | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0 | 0.814 | 0.775–0.852 | +0.000 | 41% | 82% | 90 |
| 0.5 | 0.580 | 0.534–0.630 | -0.234 | 58% | 82% | 90 |
| 1 | 0.492 | 0.399–0.603 | -0.322 | 72% | 82% | 90 |
| 1.3 | 0.484 | 0.356–0.636 | -0.330 | 77% | 82% | 90 |

