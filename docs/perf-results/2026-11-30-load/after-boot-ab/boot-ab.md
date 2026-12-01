# Boot A/B — 46380432376-boot-ab

Runs per variant: baseline=10, packed=10

| variant | _processTexture ms | handoff ms | long tasks ms | boot-assets ms |
|---|---:|---:|---:|---:|
| baseline | 1113.1 (1107–1118.5) | 3606.4 (3586.9–3624) | 2030.5 (2023–2060) | 1583.3 (1577.1–1588.7) |
| packed | 974.5 (966.5–976.8) | 3486 (3457.7–3529.3) | 1913.5 (1871–1988) | 1499.8 (1494.9–1503) |

Median (p25–p75). Paired differences are variant − baseline, same repetition:

| metric | baseline | packed | median Δ | Δ % | better / worse | p (sign test) |
|---|---:|---:|---:|---:|---:|---:|
| _processTexture ms | 1113.1 | 974.5 | -143.7 | -12.4% | 10/0 | 0.002 |
| handoff ms | 3606.4 | 3486 | -100 | -3.3% | 9/1 | 0.0215 |
| long tasks ms | 2030.5 | 1913.5 | -140 | -5.8% | 8/2 | 0.1094 |
| boot-assets ms | 1583.3 | 1499.8 | -86.1 | -5.3% | 10/0 | 0.002 |

