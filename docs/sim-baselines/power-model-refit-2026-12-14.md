# Power model refit (14 Dec 2026, agent corpus)

Supplemental refit so the economy sim prices **defence** and **wall HP** on the
same axis as real fights. The 11 Dec 980-fight refit left `defenceWeight` on
0; on a smaller mixed corpus that made **no-spend** look too strong and
**survivor** too weak in Monte Carlo relative to Chromium replays.

## Sample

- **273 fights** from two local harness runs (60 campaigns per strategy, seed 1,
  power stratification at p10/p50/p90):
  - `sim-output/fights/2026-12-14-focus`: balanced, ranged, spell-caster,
    no-spend, survivor (nights 7–20).
  - `sim-output/fights/2026-12-14-diverse`: the eight-build `diverse` sample on
    the same nights.
- **Split**: train nights ≥ 13 (156 fights), held out nights 7–12 (117 fights).
- **Pin**: `--fix crowdControl=0` (harness default; shipped `crowdControl`
  remains 0.3 in `DEFAULT_POWER_MODEL`).

## Fit (nights ≥ 13)

| Split | Start | Fitted |
|---|---|---|
| Train | 0.275 | 0.227 |
| Held out | 0.626 | 0.581 |

## Pooled calibration (all 273 fights)

| Model | Log loss | Brier |
|---|---|---|
| Prior shipped (`offenceWeight` 1, `defenceWeight` 0, `wallWeight` 0.2) | 0.425 | 0.128 |
| This refit | **0.379** | **0.120** |

Strategy residuals (predicted minus real win %), same 273 fights:

| Strategy | Prior | This refit |
|---|---|---|
| no-spend | +19 pts | **0 pts** |
| survivor | −18 pts | **−2 pts** |
| ranged | +24 pts | **+6 pts** |

JSON: [power-model-refit-2026-12-14.json](./power-model-refit-2026-12-14.json).

**Shipped tweak:** the grid fit pinned `graceSec` at 0; that made the economy sim
stall (no campaign finish). `DEFAULT_POWER_MODEL` keeps **`graceSec: 5`** with the
fitted weights.

**Note:** This corpus is much smaller than the Dec 11 sweep; treat remaining edge
knobs (`crowdAreaWu2` 640000, `threatScale` 1) as bounds. A full `sim.yml` replay
+ refit on GitHub runners should supersede this when merged.