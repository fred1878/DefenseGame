# threatScale isolation sweep

Every other knob pinned at docs/sim-baselines/power-model-refit-2026-12-04-rejected.json. Training: nights >= 18 (90 fights); held out: earlier nights (90 fights). Change is against the first value.

## Train (nights >= 18)

| threatScale | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0.6 | 1.017 | 0.927–1.118 | +0.000 | 39% | 91% | 90 |
| 0.8 | 1.234 | 1.127–1.348 | +0.217 | 32% | 91% | 90 |
| 1 | 1.419 | 1.302–1.544 | +0.402 | 25% | 91% | 90 |
| 1.2 | 1.575 | 1.451–1.707 | +0.558 | 21% | 91% | 90 |
| 1.4 | 1.709 | 1.579–1.851 | +0.692 | 18% | 91% | 90 |

## Held out (earlier nights)

| threatScale | Log loss | 95% CI | Change | Predicted | Real | Fights |
|---|---|---|---|---|---|---|
| 0.6 | 0.830 | 0.748–0.917 | +0.000 | 47% | 96% | 90 |
| 0.8 | 1.019 | 0.926–1.117 | +0.189 | 40% | 96% | 90 |
| 1 | 1.192 | 1.096–1.288 | +0.361 | 33% | 96% | 90 |
| 1.2 | 1.338 | 1.237–1.441 | +0.507 | 28% | 96% | 90 |
| 1.4 | 1.466 | 1.361–1.573 | +0.636 | 25% | 96% | 90 |

Content: waves@f2255236 enemies@96855d46 player@8c6c0688 spells@98f9f382 items@0279c286 model@a73a2f8a

