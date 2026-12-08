# rangedThreat isolation sweep

Every other knob pinned at docs/sim-baselines/power-model-refit-2026-12-04-rejected.json. Training: nights >= 18 (90 fights); held out: earlier nights (90 fights). Change is against the first value.

## Train (nights >= 18)

| rangedThreat | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0 | 1.333 | 1.216–1.455 | +0.000 | 29% | 91% | 90 |
| 0.5 | 1.359 | 1.244–1.480 | +0.025 | 27% | 91% | 90 |
| 1 | 1.381 | 1.266–1.503 | +0.048 | 26% | 91% | 90 |
| 1.5 | 1.401 | 1.286–1.523 | +0.068 | 26% | 91% | 90 |
| 2 | 1.419 | 1.302–1.542 | +0.086 | 25% | 91% | 90 |
| 2.5 | 1.436 | 1.317–1.558 | +0.102 | 24% | 91% | 90 |
| 3 | 1.451 | 1.332–1.575 | +0.118 | 24% | 91% | 90 |

## Held out (earlier nights)

| rangedThreat | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0 | 1.099 | 1.000–1.205 | +0.000 | 37% | 96% | 90 |
| 0.5 | 1.128 | 1.030–1.230 | +0.029 | 36% | 96% | 90 |
| 1 | 1.152 | 1.055–1.252 | +0.053 | 34% | 96% | 90 |
| 1.5 | 1.173 | 1.078–1.272 | +0.074 | 33% | 96% | 90 |
| 2 | 1.192 | 1.096–1.290 | +0.093 | 33% | 96% | 90 |
| 2.5 | 1.208 | 1.113–1.307 | +0.110 | 32% | 96% | 90 |
| 3 | 1.224 | 1.128–1.322 | +0.125 | 32% | 96% | 90 |

Content: waves@f2255236 enemies@96855d46 player@8c6c0688 spells@98f9f382 items@0279c286 model@a73a2f8a

