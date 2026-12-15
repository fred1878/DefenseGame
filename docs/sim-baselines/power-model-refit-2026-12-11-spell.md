# Power model refit on the current waves (11 Dec 2026)

Re-run of the 980-fight sweep after the spawn refresh and the rime caster /
player-debuff change (PR #759). The numbers measured on the earlier waves are
superseded: `public/data` moved after they were recorded.

Run: https://github.com/fred1878/DefenseGame/actions/runs/48810536826

- Sample: 10 `diverse` builds × 14 nights (6–25) × 7 power tiers = 980 fights.
  Saves come from 150 campaigns per build (seed 1), stratified by model power.
  Each fight is a fixed-step replay of the real game.
- Split: train nights 13–25 (630 fights), held out nights 6–12 (350 fights).
- The run pins `crowdControl` at 0 (`--fix crowdControl=0`). Its 0 below is
  the harness's choice, not a fit result.

## Fit

| Split | Start | Fitted |
|---|---|---|
| Train | 0.321 | 0.240 |
| Held out | 0.436 | 0.402 |

"Shipped" is `DEFAULT_POWER_MODEL` at commit `6cd3fd83`; the fit starts there.

| Knob | Shipped | Fitted | At edge |
|---|---|---|---|
| castStillShare | 0.1 | 0.1 |  |
| castMovingShare | 0.25 | 0.25 |  |
| meleeUptime | 1 | 1 | yes |
| weaponCrowd | 0 | 1 | yes |
| graceSec | 10 | 5 |  |
| threatScale | 1 | 0.75 |  |
| steepness | 1 | 1 |  |
| offenceWeight | 1.5 | 1 |  |
| defenceWeight | 0.2 | 0 | yes |
| wallWeight | 0 | 0.2 |  |
| crowdAreaWu2 | 20000 | 640000 | yes |
| meleePackAreaWu2 | 80000 | 80000 |  |
| exposure | 1.5 | 0.5 |  |
| lifestealUptime | 0.5 | 1 | yes |
| crowdControl | 0.3 | 0 (pinned) |  |
| knockbackSpeedWu | 75 | 75 |  |
| moveSpeedAvoidance | 0.5 | 0.5 |  |
| nearWallShare | 0.5 | 0.5 |  |
| rangedThreat | 0.75 | −1 | yes |
| talentStackShare | 0.5 | 0.5 |  |
| lowHpShare | 0.2 | 0.2 |  |
| outOfCombatShare | 0.3 | 0.3 |  |
| holdLineUptime | 0.5 | 0.5 |  |
| enemyCritDamageShare | 0.1 | 0.1 |  |

`spellUptime` (0.028) and `rangedUptime` (0.88) are measured from the fight
records, not fitted, and are out of `FIT_GRID`.

## What moved off an edge

The earlier fit sat on four edges: `meleeUptime` = 1, `weaponCrowd` = 0,
`threatScale` = 1 and `wallWeight` = 0. On the current waves:

- `threatScale` leaves its edge: 1 → 0.75, so the fit now wants nights easier
  than the model's bare HP says.
- `wallWeight` leaves its edge: 0 → 0.2. On the earlier waves the wall ratio
  only copied the offence ratio; on these waves a small wall term pays.
- `meleeUptime` stays on its edge at 1, and `weaponCrowd` moves to the other
  edge at 1.
- Three knobs land on an edge for the first time: `defenceWeight` = 0,
  `crowdAreaWu2` = 640000 and `lifestealUptime` = 1.
- `rangedThreat` = −1 is on the edge of its signed grid. The fit now prices a
  night with more ranged damage as easier, which is the opposite sign to the
  earlier fit. Treat this knob as unidentified by this sample.

Read every "yes" row as a bound, not a measurement: the data wants to go past
it, and the grid decides where it stops.

This fit is now in `DEFAULT_POWER_MODEL` (`src/sim/economy/power.ts`). Every
fitted value above is copied there except `crowdControl`, which stays at 0.3
because the run pinned it at 0. The `Content:` stamp at the end names the
shipped constant; the report body was scored with the fit file (hash
`de3708e3`), which is not edited.

## Report

The rest of this file is the fitted model scored on the same 980 fights
(`node scripts/sim-fights.mjs report … --model <fit>`).

Fights: 980. Predicted 86%, real 90%. Log loss 0.298 (95% CI 0.266–0.332), Brier 0.085 (95% CI 0.074–0.097).

| Night | Fights | Predicted | Real | Residual |
|---|---|---|---|---|
| 6 | 70 | 66% | 86% | -20 pts |
| 7 | 70 | 71% | 96% | -25 pts |
| 8 | 70 | 81% | 90% | -9 pts |
| 10 | 70 | 75% | 84% | -9 pts |
| 12 | 70 | 86% | 86% | +0 pts |
| 14 | 70 | 85% | 91% | -6 pts |
| 16 | 70 | 85% | 86% | -1 pts |
| 18 | 70 | 88% | 87% | +1 pts |
| 20 | 70 | 92% | 87% | +5 pts |
| 21 | 70 | 92% | 90% | +2 pts |
| 22 | 70 | 94% | 94% | 0 pts |
| 23 | 70 | 95% | 97% | -3 pts |
| 24 | 70 | 95% | 93% | +2 pts |
| 25 | 70 | 95% | 93% | +2 pts |

| Night | Losses | Wall fell | Player died |
|---|---|---|---|
| 6 | 10 | 7 | 3 |
| 7 | 3 | 2 | 1 |
| 8 | 7 | 6 | 1 |
| 10 | 11 | 8 | 3 |
| 12 | 10 | 8 | 2 |
| 14 | 6 | 6 | 0 |
| 16 | 10 | 10 | 0 |
| 18 | 9 | 9 | 0 |
| 20 | 9 | 9 | 0 |
| 21 | 7 | 7 | 0 |
| 22 | 4 | 4 | 0 |
| 23 | 2 | 2 | 0 |
| 24 | 5 | 5 | 0 |
| 25 | 5 | 5 | 0 |

| Strategy | Fights | Predicted | Real | Residual |
|---|---|---|---|---|
| balanced | 98 | 91% | 96% | -5 pts |
| destruction | 98 | 93% | 90% | +3 pts |
| frost-caster | 98 | 84% | 99% | -15 pts |
| gear-first | 98 | 92% | 98% | -6 pts |
| kairos | 98 | 77% | 97% | -20 pts |
| no-spend | 98 | 85% | 86% | -1 pts |
| ranged | 98 | 77% | 55% | +22 pts |
| survivor | 98 | 76% | 86% | -10 pts |
| tank | 98 | 90% | 96% | -6 pts |
| walls-first | 98 | 92% | 98% | -6 pts |

| Night | Strategy | Fights | Predicted | Real | Residual |
|---|---|---|---|---|---|
| 6 | balanced | 7 | 75% | 100% | -25 pts |
| 6 | destruction | 7 | 63% | 71% | -9 pts |
| 6 | frost-caster | 7 | 59% | 100% | -41 pts |
| 6 | gear-first | 7 | 76% | 100% | -24 pts |
| 6 | kairos | 7 | 57% | 100% | -43 pts |
| 6 | no-spend | 7 | 66% | 71% | -5 pts |
| 6 | ranged | 7 | 55% | 29% | +27 pts |
| 6 | survivor | 7 | 59% | 100% | -41 pts |
| 6 | tank | 7 | 74% | 100% | -26 pts |
| 6 | walls-first | 7 | 76% | 86% | -9 pts |
| 7 | balanced | 7 | 79% | 100% | -21 pts |
| 7 | destruction | 7 | 67% | 86% | -18 pts |
| 7 | frost-caster | 7 | 66% | 100% | -34 pts |
| 7 | gear-first | 7 | 81% | 100% | -19 pts |
| 7 | kairos | 7 | 59% | 100% | -41 pts |
| 7 | no-spend | 7 | 71% | 100% | -29 pts |
| 7 | ranged | 7 | 58% | 71% | -13 pts |
| 7 | survivor | 7 | 65% | 100% | -35 pts |
| 7 | tank | 7 | 79% | 100% | -21 pts |
| 7 | walls-first | 7 | 80% | 100% | -20 pts |
| 8 | balanced | 7 | 86% | 100% | -14 pts |
| 8 | destruction | 7 | 96% | 100% | -4 pts |
| 8 | frost-caster | 7 | 74% | 100% | -26 pts |
| 8 | gear-first | 7 | 88% | 100% | -12 pts |
| 8 | kairos | 7 | 70% | 100% | -30 pts |
| 8 | no-spend | 7 | 77% | 57% | +20 pts |
| 8 | ranged | 7 | 69% | 43% | +26 pts |
| 8 | survivor | 7 | 73% | 100% | -27 pts |
| 8 | tank | 7 | 86% | 100% | -14 pts |
| 8 | walls-first | 7 | 87% | 100% | -13 pts |
| 10 | balanced | 7 | 84% | 86% | -1 pts |
| 10 | destruction | 7 | 95% | 71% | +23 pts |
| 10 | frost-caster | 7 | 68% | 100% | -32 pts |
| 10 | gear-first | 7 | 87% | 86% | +1 pts |
| 10 | kairos | 7 | 58% | 100% | -42 pts |
| 10 | no-spend | 7 | 78% | 86% | -7 pts |
| 10 | ranged | 7 | 57% | 14% | +42 pts |
| 10 | survivor | 7 | 59% | 100% | -41 pts |
| 10 | tank | 7 | 82% | 100% | -18 pts |
| 10 | walls-first | 7 | 85% | 100% | -15 pts |
| 12 | balanced | 7 | 93% | 100% | -7 pts |
| 12 | destruction | 7 | 97% | 86% | +11 pts |
| 12 | frost-caster | 7 | 83% | 100% | -17 pts |
| 12 | gear-first | 7 | 94% | 100% | -6 pts |
| 12 | kairos | 7 | 70% | 86% | -15 pts |
| 12 | no-spend | 7 | 86% | 71% | +15 pts |
| 12 | ranged | 7 | 72% | 43% | +30 pts |
| 12 | survivor | 7 | 78% | 100% | -22 pts |
| 12 | tank | 7 | 91% | 86% | +6 pts |
| 12 | walls-first | 7 | 93% | 86% | +8 pts |
| 14 | balanced | 7 | 91% | 86% | +5 pts |
| 14 | destruction | 7 | 98% | 100% | -2 pts |
| 14 | frost-caster | 7 | 82% | 100% | -18 pts |
| 14 | gear-first | 7 | 93% | 100% | -7 pts |
| 14 | kairos | 7 | 70% | 100% | -30 pts |
| 14 | no-spend | 7 | 87% | 86% | +1 pts |
| 14 | ranged | 7 | 78% | 43% | +35 pts |
| 14 | survivor | 7 | 72% | 100% | -28 pts |
| 14 | tank | 7 | 90% | 100% | -10 pts |
| 14 | walls-first | 7 | 92% | 100% | -8 pts |
| 16 | balanced | 7 | 92% | 100% | -8 pts |
| 16 | destruction | 7 | 98% | 100% | -2 pts |
| 16 | frost-caster | 7 | 81% | 100% | -19 pts |
| 16 | gear-first | 7 | 94% | 100% | -6 pts |
| 16 | kairos | 7 | 66% | 86% | -19 pts |
| 16 | no-spend | 7 | 87% | 100% | -13 pts |
| 16 | ranged | 7 | 73% | 14% | +59 pts |
| 16 | survivor | 7 | 73% | 86% | -12 pts |
| 16 | tank | 7 | 92% | 71% | +20 pts |
| 16 | walls-first | 7 | 93% | 100% | -7 pts |
| 18 | balanced | 7 | 95% | 100% | -5 pts |
| 18 | destruction | 7 | 98% | 100% | -2 pts |
| 18 | frost-caster | 7 | 89% | 100% | -11 pts |
| 18 | gear-first | 7 | 96% | 100% | -4 pts |
| 18 | kairos | 7 | 77% | 86% | -9 pts |
| 18 | no-spend | 7 | 88% | 71% | +17 pts |
| 18 | ranged | 7 | 80% | 43% | +37 pts |
| 18 | survivor | 7 | 71% | 71% | +0 pts |
| 18 | tank | 7 | 93% | 100% | -7 pts |
| 18 | walls-first | 7 | 95% | 100% | -5 pts |
| 20 | balanced | 7 | 95% | 86% | +9 pts |
| 20 | destruction | 7 | 98% | 100% | -2 pts |
| 20 | frost-caster | 7 | 93% | 100% | -7 pts |
| 20 | gear-first | 7 | 96% | 100% | -4 pts |
| 20 | kairos | 7 | 89% | 100% | -11 pts |
| 20 | no-spend | 7 | 83% | 71% | +11 pts |
| 20 | ranged | 7 | 87% | 71% | +15 pts |
| 20 | survivor | 7 | 85% | 43% | +42 pts |
| 20 | tank | 7 | 95% | 100% | -5 pts |
| 20 | walls-first | 7 | 97% | 100% | -3 pts |
| 21 | balanced | 7 | 96% | 86% | +10 pts |
| 21 | destruction | 7 | 97% | 100% | -3 pts |
| 21 | frost-caster | 7 | 94% | 86% | +8 pts |
| 21 | gear-first | 7 | 97% | 86% | +11 pts |
| 21 | kairos | 7 | 91% | 100% | -9 pts |
| 21 | no-spend | 7 | 89% | 100% | -11 pts |
| 21 | ranged | 7 | 88% | 71% | +16 pts |
| 21 | survivor | 7 | 79% | 71% | +8 pts |
| 21 | tank | 7 | 95% | 100% | -5 pts |
| 21 | walls-first | 7 | 96% | 100% | -4 pts |
| 22 | balanced | 7 | 96% | 100% | -4 pts |
| 22 | destruction | 7 | 97% | 71% | +26 pts |
| 22 | frost-caster | 7 | 95% | 100% | -5 pts |
| 22 | gear-first | 7 | 98% | 100% | -2 pts |
| 22 | kairos | 7 | 90% | 100% | -10 pts |
| 22 | no-spend | 7 | 91% | 100% | -9 pts |
| 22 | ranged | 7 | 91% | 86% | +6 pts |
| 22 | survivor | 7 | 88% | 86% | +2 pts |
| 22 | tank | 7 | 96% | 100% | -4 pts |
| 22 | walls-first | 7 | 97% | 100% | -3 pts |
| 23 | balanced | 7 | 97% | 100% | -3 pts |
| 23 | destruction | 7 | 98% | 100% | -2 pts |
| 23 | frost-caster | 7 | 96% | 100% | -4 pts |
| 23 | gear-first | 7 | 98% | 100% | -2 pts |
| 23 | kairos | 7 | 94% | 100% | -6 pts |
| 23 | no-spend | 7 | 93% | 100% | -7 pts |
| 23 | ranged | 7 | 88% | 71% | +17 pts |
| 23 | survivor | 7 | 90% | 100% | -10 pts |
| 23 | tank | 7 | 96% | 100% | -4 pts |
| 23 | walls-first | 7 | 97% | 100% | -3 pts |
| 24 | balanced | 7 | 97% | 100% | -3 pts |
| 24 | destruction | 7 | 98% | 86% | +13 pts |
| 24 | frost-caster | 7 | 96% | 100% | -4 pts |
| 24 | gear-first | 7 | 98% | 100% | -2 pts |
| 24 | kairos | 7 | 94% | 100% | -6 pts |
| 24 | no-spend | 7 | 93% | 86% | +8 pts |
| 24 | ranged | 7 | 95% | 100% | -5 pts |
| 24 | survivor | 7 | 83% | 71% | +11 pts |
| 24 | tank | 7 | 96% | 86% | +10 pts |
| 24 | walls-first | 7 | 98% | 100% | -2 pts |
| 25 | balanced | 7 | 96% | 100% | -4 pts |
| 25 | destruction | 7 | 99% | 86% | +13 pts |
| 25 | frost-caster | 7 | 96% | 100% | -4 pts |
| 25 | gear-first | 7 | 98% | 100% | -2 pts |
| 25 | kairos | 7 | 94% | 100% | -6 pts |
| 25 | no-spend | 7 | 94% | 100% | -6 pts |
| 25 | ranged | 7 | 93% | 71% | +21 pts |
| 25 | survivor | 7 | 89% | 71% | +18 pts |
| 25 | tank | 7 | 96% | 100% | -4 pts |
| 25 | walls-first | 7 | 98% | 100% | -2 pts |

Regime shift at 12 → 14: the wall's share of losses moves 80% → 100% while the real win rate moves 86% → 91%.

| Strategy | Before | After | Δ | z |
|---|---|---|---|---|
| survivor | 100% | 78% | -22 pts | -3.0 |
| frost-caster | 100% | 98% | -2 pts | -0.7 |
| balanced | 97% | 95% | -2 pts | -0.5 |
| tank | 97% | 95% | -2 pts | -0.5 |
| kairos | 97% | 97% | 0 pts | -0.1 |
| gear-first | 97% | 98% | +1 pts | 0.4 |
| destruction | 83% | 94% | +11 pts | 1.7 |
| no-spend | 77% | 90% | +13 pts | 1.8 |
| walls-first | 94% | 100% | +6 pts | 1.9 |
| ranged | 40% | 63% | +23 pts | 2.2 |

Residuals (predicted minus real): -4 pts overall, mean absolute +6 pts per night and +9 pts per strategy.


| Strategy | Fights | Real damage/s | Model offence DPS | Real ÷ model |
|---|---|---|---|---|
| walls-first | 98 | 1347 | 1303 | 1.03 |
| gear-first | 98 | 1294 | 1351 | 0.96 |
| no-spend | 98 | 976 | 900 | 1.08 |
| balanced | 98 | 1344 | 1342 | 1.00 |
| destruction | 98 | 2774 | 2228 | 1.25 |
| ranged | 98 | 1432 | 1539 | 0.93 |
| frost-caster | 98 | 1176 | 1336 | 0.88 |
| tank | 98 | 1303 | 1419 | 0.92 |
| survivor | 98 | 838 | 837 | 1.00 |
| kairos | 98 | 1107 | 974 | 1.14 |

Real damage/s is the damage the player's weapon, spells, bombs and potions dealt, over the fight's game seconds (a fight that hits the time cap counts its capped seconds).

Content: waves@83439884 enemies@2f457973 player@8c6c0688 spells@c8b7db4a items@1886ed8d model@shipped

