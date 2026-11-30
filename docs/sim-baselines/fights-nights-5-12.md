Fights: 648. Predicted 64%, real 72%. Log loss 0.608, Brier 0.208.

| Night | Fights | Predicted | Real | Residual |
|---|---|---|---|---|
| 5 | 81 | 79% | 75% | +4 pts |
| 6 | 81 | 70% | 90% | -20 pts |
| 7 | 81 | 66% | 63% | +3 pts |
| 8 | 81 | 58% | 59% | -1 pts |
| 9 | 81 | 58% | 69% | -11 pts |
| 10 | 81 | 56% | 68% | -12 pts |
| 11 | 81 | 58% | 70% | -12 pts |
| 12 | 81 | 64% | 79% | -15 pts |

Recovered from the job log of run 46505169527 (27 strategies, nights 5–12, p10/p50/p90 saves,
150 campaigns per strategy, seed 1, 648 fixed-step fights, 1.3 h). That run's own commit was
rejected because `main` had moved twice while it was queued, so the per-strategy and
night × strategy tables are in its `fight-model-report` artifact rather than here. The workflow
now rebases its results commit before pushing, so the next report run writes the whole file.

Reading it: the model tracks the tier-2 early campaign closely (log loss 0.61, Brier 0.21, and
seven of eight nights inside 15 points). The miss has a shape — too kind on night 6 (predicted
70% where 90% won), too pessimistic on 9–12 (11–15 points) — and no level bias (64% predicted,
72% real). What did move is the difficulty itself: against the factored waves the same harness
put nights 7–12 at 93 / 93 / 94 / 94 / 83 / 78% won; the tier-2 waves win 63 / 59 / 69 / 68 /
70 / 79%. Holding the priced challenge constant made nights 7–10 about 25 points harder, because
a tier-2 body carries 1.36× the HP but 1.75× the damage, and the challenge price
(`sqrt(hp × dps)`) charges that as the same budget per body.
