Superseded: `power-model-refit-2026-12-11-spell.md` replaces this fit, because
it pins the measured `rangedUptime` and applies the measured `spellUptime`.
This file is kept as the record of what the widened grid alone did.

Widened grid refit (11 Dec 2026). `graceSec` gained 0 and 5. `rangedUptime`
gained 0.05 and 0.1. Nothing else changed, and `DEFAULT_POWER_MODEL` is still
the shipped model: this file is a proposal, not a new default.

The old grid scored train 0.273 and held out 0.433 on the same 980 fights.
With the wider grid the fit reaches train 0.269 and held out 0.416. It lands on
the two new edges (`graceSec` 0, `rangedUptime` 0.05), so each is a lower bound,
not an interior estimate.
Fitted on 630 fights (nights >= 13); held out 350.

| Knob | Start | Fitted | Change | At edge |
|---|---|---|---|---|
| castMovingShare | 0.25 | 0.25 | +0 |  |
| castStillShare | 0.1 | 0.1 | +0 |  |
| crowdAreaWu2 | 640000 | 640000 | +0 | yes |
| crowdControl | 0 | 1 | +1 | yes |
| defenceWeight | 0 | 0 | +0 | yes |
| enemyCritDamageShare | 0.1 | 0.1 | +0 |  |
| exposure | 0 | 0 | +0 | yes |
| graceSec | 45 | 0 | -45 | yes |
| holdLineUptime | 0.5 | 0.5 | +0 |  |
| knockbackSpeedWu | 75 | 75 | +0 |  |
| lifestealUptime | 1 | 1 | +0 | yes |
| lowHpShare | 0.2 | 0.2 | +0 |  |
| meleePackAreaWu2 | 80000 | 80000 | +0 |  |
| meleeUptime | 0.5 | 1 | +0.5 | yes |
| moveSpeedAvoidance | 0.5 | 0.5 | +0 |  |
| nearWallShare | 0.5 | 0.5 | +0 |  |
| offenceWeight | 1.3 | 1.1 | -0.2 |  |
| outOfCombatShare | 0.3 | 0.3 | +0 |  |
| rangedThreat | 0 | 2 | +2 | yes |
| rangedUptime | 0.15 | 0.05 | -0.1 | yes |
| steepness | 1 | 1 | +0 |  |
| talentStackShare | 0.5 | 0.5 | +0 |  |
| threatScale | 1 | 0.35 | -0.65 |  |
| wallWeight | 0.4 | 0.1 | -0.3 |  |
| weaponCrowd | 0 | 0.5 | +0.5 |  |

Train log loss 0.312 → 0.269, change -0.043 (95% CI -0.061–-0.025). Positive change = worse; the interval is paired over the same fights.

Content: waves@c8209a37 enemies@aacc8f31 player@8c6c0688 spells@68f8741b items@d95736ac model@shipped
