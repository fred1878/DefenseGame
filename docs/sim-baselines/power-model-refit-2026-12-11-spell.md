Measured spell credit refit (11 Dec 2026). This refit sets
`DEFAULT_POWER_MODEL`; unlike the widened-grid proposal in
`power-model-refit-2026-12-11.md`, the values below are the shipped model.

Two terms are measured from the fight records instead of fitted:

- `spellUptime` = 0.028: the 980 fights recorded a median 0.028 of the
  rotation's spell DPS (train nights 0.030, held out 0.026, ranged rows 0.034,
  melee rows 0.028; pooled 0.043). The paper rotation priced its spells at
  every ready cast, about 30x the damage the fights show.
- `rangedUptime` = 0.88: the ranged saves dealt 0.88 of the model's
  single-target weapon DPS. The weapon was never the fault; the fit had driven
  this to 0 only to price those saves' low win rate.

Neither is in `FIT_GRID`. A fit free to move them trades them against the
weapon terms instead of pricing the damage the fights show.

## Fit

Fitted on 630 fights (nights >= 13); held out 350. Same 980-fight sweep, same
split and same start model as the 11 Dec widened-grid run.

| Split | Start | Fitted |
|---|---|---|
| Train | 0.413 | 0.261 |
| Held out | 0.530 | 0.437 |

| Knob | Start | Fitted | Change | At edge |
|---|---|---|---|---|
| castMovingShare | 0.25 | 0.25 | +0 |  |
| castStillShare | 0.1 | 0.1 | +0 |  |
| crowdAreaWu2 | 640000 | 20000 | -620000 |  |
| crowdControl | 0 | 0.3 | +0.3 |  |
| defenceWeight | 0 | 0.2 | +0.2 |  |
| enemyCritDamageShare | 0.1 | 0.1 | +0 |  |
| exposure | 0 | 1.5 | +1.5 |  |
| graceSec | 45 | 10 | -35 |  |
| holdLineUptime | 0.5 | 0.5 | +0 |  |
| knockbackSpeedWu | 75 | 75 | +0 |  |
| lifestealUptime | 1 | 0.5 | -0.5 |  |
| lowHpShare | 0.2 | 0.2 | +0 |  |
| meleePackAreaWu2 | 80000 | 80000 | +0 |  |
| meleeUptime | 0.5 | 1 | +0.5 | yes |
| moveSpeedAvoidance | 0.5 | 0.5 | +0 |  |
| nearWallShare | 0.5 | 0.5 | +0 |  |
| offenceWeight | 1.3 | 1.5 | +0.2 |  |
| outOfCombatShare | 0.3 | 0.3 | +0 |  |
| rangedThreat | 0 | 0.75 | +0.75 |  |
| rangedUptime | 0.88 | 0.88 | +0 |  |
| spellUptime | 0.028 | 0.028 | +0 |  |
| steepness | 1 | 1 | +0 |  |
| talentStackShare | 0.5 | 0.5 | +0 |  |
| threatScale | 1 | 1 | +0 | yes |
| wallWeight | 0.4 | 0 | -0.4 | yes |
| weaponCrowd | 0 | 0 | +0 | yes |

Train log loss 0.413 → 0.261, change -0.152 (95% CI -0.185–-0.115). Positive
change = worse; the interval is paired over the same fights.

`meleeUptime`, `threatScale`, `weaponCrowd` and `wallWeight` land on a grid
edge, so read each as a bound: the data wants to go past it.

## Ranged rows

Judged on the rows that exposed the problem, not on overall loss. "Before" is
the same split with `rangedUptime` pinned at 0.88 and `spellUptime` still
implicitly 1.

| Group | Before | After |
|---|---|---|
| Ranged mode, held out | 1.726 | 1.079 |
| Ranged best, held out | 1.211 | 0.748 |
| Ranged best, train | 0.815 | 0.678 |
| Ranged mode, train | 1.564 | 1.584 |
| Melee best, held out | 0.332 | 0.403 |
| All, held out | 0.425 | 0.440 |
| All, train | 0.271 | 0.268 |

Held out, the model now puts 74.9% on ranged-mode wins (23.1% real) and 74.1%
on ranged-best wins (45.9% real). It was 89.7% and 96% before, so the ranged
rows moved a long way toward the records and the melee rows paid for it in
held-out loss.

## Why `wallWeight` is 0

Wall losses are the common ranged loss: 26 of 39 held-out ranged-mode losses
end with the wall at 0 and the player alive. The fit still puts the wall at 0.
That is a real minimum, not an edge artifact:

- The fit starts at the old 0.4 and searches 0 to 1.6. With `spellUptime`
  applied, the loss rises as soon as the weight leaves 0, on train and held
  out, and on the ranged rows too: ranged-mode held-out loss 1.079 at 0,
  1.118 at 0.2, 1.771 at 1.6.
- The wall ratio copies the offence ratio (r = 0.88 over all fights, 0.97 on
  ranged-best rows). Inside the middle offence tercile, weak-wall fights win
  93% and strong-wall fights win 92%: the wall adds no outcome signal once
  offence is known.
- A wall term tied to clear time (the wall takes only the share of the night's
  wall damage the clear exposes: `min(1, killSec / fightSec)`) lands the same
  fit: same knobs, train 0.261, held out 0.437, wall still 0. It softens a high
  wall weight but does not earn one.
- The wall's start HP is not the missing input: wins and losses both start at
  0.95 of its maximum.

So the wall stays unpriced in this form. A product of ratios cannot express
"the wall broke before the clear"; pricing it needs a gate on the wall's
lifetime against the clear time, as a separate change.

Command:

```
node scripts/sim-fights.mjs fit tmp/fight-report/out/fights/sweep --min-night 13 --out docs/sim-baselines/power-model-refit-2026-12-11-spell.json
```

Content: waves@c8209a37 enemies@aacc8f31 player@8c6c0688 spells@68f8741b items@d95736ac model@shipped

`public/data/waves.json` moved after this run (the spawn refresh, PR #750), so
`npm run check:sim-stamp` names this file until a fight sweep is re-dispatched
on the new waves. The fit above was measured on the 980-fight artifact from
before that change.
